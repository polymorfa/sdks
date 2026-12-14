using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Polymorfa.Sdk;

namespace DocExamples;

/// <summary>Writes the program for one case from the types of the published package.</summary>
internal sealed class Programs(Case request)
{
    private Case item = request;
    private const string ProjectId = "projectId";
    private readonly Values values = new();
    private readonly List<string> before = [];
    private readonly HashSet<string> usings = [];
    private readonly HashSet<string> used = [];
    private string client = "";
    private Type clientType = typeof(MessagingClient);
    private int indent = 4;

    public static string Render(Case item) => new Programs(item).Write();

    // The call

    private string Write()
    {
        var segments = item.SdkMethod.Split('.');
        var method = Models.Method(item);
        clientType = typeof(Credential).Assembly.GetType("Polymorfa.Sdk." + segments[0], true)!;
        // A request for one project goes through the project's client when the team method takes no project.
        if (clientType == typeof(TeamClient) && HasProject() && !TakesProject(method))
        {
            segments[0] = nameof(ProjectClient);
            item = item with { Sdk = new() { ["dotnet"] = string.Join('.', segments) } };
            clientType = typeof(ProjectClient);
            method = Models.Method(item);
        }
        // A request for the whole team goes through the team's client, which has the same resources.
        if (clientType == typeof(ProjectClient) && !HasProject() && !item.PathParams.ContainsKey(ProjectId) && typeof(TeamClient).GetProperty(segments[1]) is { } resource && resource.PropertyType == typeof(ProjectClient).GetProperty(segments[1])?.PropertyType)
        {
            segments[0] = nameof(TeamClient);
            item = item with { Sdk = new() { ["dotnet"] = string.Join('.', segments) } };
            clientType = typeof(TeamClient);
        }
        // Offsets and cursors are separate lists.
        if (item.Query.Keys.Select(field => Irregular.Siblings.GetValueOrDefault((field, segments[^1]))).FirstOrDefault(name => name is not null) is { } sibling)
        {
            segments[^1] = sibling;
            item = item with { Sdk = new() { ["dotnet"] = string.Join('.', segments) } };
            method = Models.Method(item);
        }
        client = segments[0] switch { nameof(MessagingClient) => "messaging", nameof(TeamClient) => "team", nameof(ProjectClient) => "project", _ => "client" };
        used.Add(client);
        var target = $"{client}.{string.Join(".", segments[1..])}";

        var body = new StringBuilder();
        Statements(body, method, target);

        if (values.UsesJson || body.ToString().Contains("JsonValueKind")) usings.Add("System.Text.Json");
        usings.Add("Polymorfa.Sdk");
        var output = new StringBuilder();
        foreach (var name in usings.OrderBy(name => name.StartsWith("System", StringComparison.Ordinal) ? 0 : 1).ThenBy(name => name, StringComparer.Ordinal)) output.Append($"using {name};\n");
        output.Append('\n');
        if (clientType == typeof(SystemClient)) output.Append($"using var {client} = new SystemClient(new ClientOptions {{ Region = MessagingRegions.Eu }});\n\n");
        else
        {
            output.Append($"using var {client} = new {clientType.Name}(\n    Credential.{(clientType == typeof(BridgeClient) ? "ProjectToken" : "TeamApiKey")}(\"{{{{POLYMORFA_API_KEY}}}}\"),\n");
            if (clientType == typeof(ProjectClient)) output.Append($"    {Literals.String(ProjectOfClient()).Flat},\n");
            output.Append("    new ClientOptions { Region = MessagingRegions.Eu });\n\n");
        }
        foreach (var statement in before) output.Append(statement).Append("\n\n");
        output.Append("try\n{\n").Append(body.ToString().TrimEnd()).Append("\n}\n");
        output.Append("catch (PolymorfaException error) when (error.Status is not null)\n{\n");
        output.Append("    Console.Error.WriteLine($\"HTTP {error.Status} {error.Code}: {error.Message}\");\n");
        output.Append("    Console.Error.WriteLine($\"Request ID: {error.RequestId}\");\n}\n");
        return output.ToString();
    }

    private bool HasProject() => item.Query.ContainsKey(ProjectId) || item.Body is { ValueKind: JsonValueKind.Object } body && body.TryGetProperty(ProjectId, out _);

    private static bool TakesProject(MethodInfo method) => method.GetParameters().Any(parameter => parameter.Name == ProjectId
        || IsRequestObject(parameter.ParameterType) && Values.Members(parameter.ParameterType).Any(member => member.Json == ProjectId));

    private string ProjectOfClient() =>
        item.PathParams.TryGetValue(ProjectId, out var path) ? path.GetString()!
        : item.Query.TryGetValue(ProjectId, out var query) ? query.GetString()!
        : item.Body is { ValueKind: JsonValueKind.Object } body && body.TryGetProperty(ProjectId, out var field) ? field.GetString()!
        : "{{projectId}}";

    /// <summary>Matches the case's path, query and body to the method's parameters.</summary>
    private List<(ParameterInfo Parameter, Code Value)> Bind(MethodInfo method)
    {
        var bound = clientType == typeof(ProjectClient);
        var parameters = method.GetParameters().Where(parameter => parameter.ParameterType != typeof(RequestOptions)).ToArray();
        var path = new Fields(item.PathParams.Where(entry => !(bound && entry.Key == ProjectId)));
        var query = new Fields(item.Query.Where(entry => !(bound && entry.Key == ProjectId)));
        var body = new Fields(item.Body is { ValueKind: JsonValueKind.Object } json ? json.EnumerateObject().Where(entry => !(bound && entry.Name == ProjectId)).Select(entry => KeyValuePair.Create(entry.Name, entry.Value)) : []);
        var positional = new Queue<JsonElement>(path.Where(entry => parameters.All(parameter => parameter.Name != entry.Key)).Select(entry => entry.Value));
        var result = new List<(ParameterInfo, Code)>();

        // Single values first, so a request object does not see the fields they take.
        foreach (var parameter in parameters)
        {
            var name = parameter.Name!;
            var type = parameter.ParameterType;
            if (IsUpload(type)) { result.Add((parameter, Upload(type))); continue; }
            if (type == typeof(long) && name == "encryptedLength") { result.Add((parameter, "encrypted.Length")); continue; }
            if (type == typeof(byte[]) && item.Body is null) { result.Add((parameter, "hash")); query.Remove(name); continue; }
            if (IsRequestObject(type)) continue;
            var fields = Irregular.Renames.GetValueOrDefault((item.SdkMethod, name), name);
            if (path.Remove(fields, out var value)) result.Add((parameter, values.RenderQuery(type, value)));
            else if (body.Remove(fields, out value)) result.Add((parameter, values.Render(type, value)));
            else if (query.Remove(fields, out value)) result.Add((parameter, values.RenderQuery(type, value)));
            else if (type == typeof(string) && positional.Count > 0) result.Add((parameter, values.RenderQuery(type, positional.Dequeue())));
            else if (!parameter.HasDefaultValue) throw new CannotExpress($"{item.SdkMethod} requires {name}, which the request does not have.");
        }

        foreach (var parameter in parameters.Where(parameter => IsRequestObject(parameter.ParameterType)))
        {
            var type = Nullable.GetUnderlyingType(parameter.ParameterType) ?? parameter.ParameterType;
            if (type == typeof(JsonElement))
            {
                if (item.Body is { } whole) result.Add((parameter, values.Render(type, whole)));
                continue;
            }
            var members = Values.Members(type);
            if (body.Count == 1 && body.TryGetValue(parameter.Name!, out var wrapped) && members.All(member => member.Json != parameter.Name)) { result.Add((parameter, values.Render(type, wrapped))); continue; }
            // A few actions on a campaign take their body in a type named like a query.
            var fromBody = item.Body is not null && (item.Query.Count == 0 && method.Name != "ListAsync" || !type.Name.EndsWith("Parameters", StringComparison.Ordinal)) && !type.Name.EndsWith("Scope", StringComparison.Ordinal);
            var source = new Fields(fromBody ? body : query);
            if (!fromBody) Nest(source, type, members);
            foreach (var member in members)
                if (!source.ContainsKey(member.Json) && member.Parameter is { HasDefaultValue: false } && (query.TryGetValue(member.Json, out var other) || path.TryGetValue(member.Json, out other))) source[member.Json] = other;
            if (source.Count == 0 && parameter.HasDefaultValue && !fromBody) continue;
            var request = JsonSerializer.SerializeToElement(source);
            result.Add((parameter, fromBody ? values.Render(type, request) : values.RenderQuery(type, request)));
        }
        return result;
    }

    private sealed class Fields(IEnumerable<KeyValuePair<string, JsonElement>> entries) : Dictionary<string, JsonElement>(entries);

    /// <summary>Moves flat query fields into the nested record that holds them, such as the filters of a list.</summary>
    private static void Nest(Fields source, Type type, IReadOnlyList<Member> members)
    {
        if (type == typeof(EventStreamOptions) && source.Remove("ack", out var ack)) source["manualAcknowledgement"] = JsonSerializer.SerializeToElement(ack.GetString() == "manual");
        foreach (var member in members.Where(member => member.Property.PropertyType is { IsClass: true, Namespace: "Polymorfa.Sdk" }))
        {
            var nested = Values.Members(member.Property.PropertyType).Where(inner => source.ContainsKey(inner.Json) && members.All(outer => outer.Json != inner.Json)).ToDictionary(inner => inner.Json, inner => source[inner.Json]);
            foreach (var name in nested.Keys) source.Remove(name);
            if (nested.Count > 0) source[member.Json] = JsonSerializer.SerializeToElement(nested);
        }
    }

    private static bool IsUpload(Type type) => type == typeof(Stream) || type == typeof(ReadOnlyMemory<byte>);

    private Code Upload(Type type)
    {
        if (type == typeof(ReadOnlyMemory<byte>))
        {
            before.Add("var picture = await File.ReadAllBytesAsync(\"group.jpg\");");
            return "picture";
        }
        usings.Add("System.Security.Cryptography");
        before.Add("// The file must already be encrypted with its WhatsApp media key.\nusing var encrypted = File.OpenRead(\"photo.enc\");\nvar hash = await SHA256.HashDataAsync(encrypted);\nencrypted.Position = 0;");
        return "encrypted";
    }

    private static bool IsRequestObject(Type type)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        return type == typeof(JsonElement) || type.Namespace == "Polymorfa.Sdk" && type.IsClass || type.IsInterface && Values.ListElement(type) is null;
    }

    private void Statements(StringBuilder output, MethodInfo method, string target)
    {
        var arguments = Bind(method);
        var options = method.GetParameters().FirstOrDefault(parameter => parameter.ParameterType == typeof(RequestOptions));
        if (options is not null && (item.IdempotencyKey is not null || item.AcceptsIdempotencyKey))
        {
            Code key = item.IdempotencyKey is { } text ? Literals.String(text) : "Guid.NewGuid().ToString()";
            arguments.Add((options, new Creation("RequestOptions", [], [new(key, "IdempotencyKey = ")])));
        }
        var call = new Call(target, Values.Arguments(arguments, method: true));
        if (method.ReturnType == typeof(EventStream)) { Stream(output, call); return; }
        call = call with { Head = "await " + call.Head };
        call = Hoist(call, arguments);

        var returned = method.ReturnType;
        var result = returned.IsGenericType ? returned.GetGenericArguments()[0] : null;
        if (result is null) { Statement(output, "", call); Line(output, $"Console.WriteLine(\"{Names.Done(item.Summary)}\");"); return; }
        var nullability = new NullabilityInfoContext().Create(method.ReturnParameter).GenericTypeArguments[0];
        new Output(item, this, used).Write(output, call, result, nullability);
    }

    /// <summary>Gives a long request its own variable, so the call stays readable.</summary>
    private Call Hoist(Call call, IReadOnlyList<(ParameterInfo Parameter, Code Value)> arguments)
    {
        var items = call.Arguments.ToArray();
        for (var index = 0; index < items.Length; index++)
        {
            if (!IsRequestObject(arguments[index].Parameter.ParameterType) || items[index].Value.Lines(8) <= 6) continue;
            var name = arguments[index].Parameter.ParameterType.Name.EndsWith("Parameters", StringComparison.Ordinal) ? "parameters" : "request";
            used.Add(name);
            var statement = new StringBuilder();
            Statement(statement, $"var {name} = ", Split(items[index].Value), 0);
            before.Add(statement.ToString().TrimEnd());
            items[index] = items[index] with { Value = name };
        }
        return call with { Arguments = items };
    }

    /// <summary>Moves the largest nested object of a very long request into a variable of its own.</summary>
    private Code Split(Code request)
    {
        while (request is Call call && request.Lines() > 34)
        {
            var largest = call.Arguments.Select((argument, index) => (argument, index)).Where(entry => entry.argument.Value is Call or Creation && entry.argument.Value.Lines() > 12 && entry.argument.Prefix.Length > 0)
                .OrderByDescending(entry => entry.argument.Value.Lines()).Select(entry => ((Item Argument, int Index)?)entry).FirstOrDefault();
            if (largest is not { } found) break;
            var name = Names.Variable(found.Argument.Prefix.TrimEnd(':', ' '), used);
            var statement = new StringBuilder();
            Statement(statement, $"var {name} = ", Split(found.Argument.Value), 0);
            before.Add(statement.ToString().TrimEnd());
            var arguments = call.Arguments.ToArray();
            arguments[found.Index] = found.Argument with { Value = name };
            request = call with { Arguments = arguments };
        }
        return request;
    }

    private void Stream(StringBuilder output, Call call)
    {
        Statement(output, "var stream = ", call);
        Line(output, "var received = 0;");
        Line(output, "");
        Line(output, "await foreach (var item in stream)");
        Line(output, "{");
        Nested(() =>
        {
            Line(output, "Console.WriteLine($\"{item.Event.Type} {item.Event.Id}, cursor: {item.Cursor}\");");
            if (item.Query.TryGetValue("ack", out var ack) && ack.GetString() == "manual")
                Statement(output, "", new Call($"await {client}.Events.AcknowledgeStreamAsync", [new("item.StreamId"), new(new Call("new EventStreamAcknowledgement", [new("item.Cursor"), new("item.Sequence")]))]));
            Line(output, "if (++received == 3)");
            Line(output, "{");
            Line(output, "    break;");
            Line(output, "}");
        });
        Line(output, "}");
    }

    public void Statement(StringBuilder output, string prefix, Code value, int? at = null)
    {
        var column = at ?? indent;
        output.Append(' ', column).Append(prefix);
        value.Write(output, column, 1);
        output.Append(";\n");
    }

    public void Line(StringBuilder output, string text)
    {
        if (text.Length == 0 && output.Length > 1 && output[^1] == '\n' && output[^2] == '\n') return;
        output.Append(' ', text.Length == 0 ? 0 : indent).Append(text).Append('\n');
    }

    /// <summary>Leaves an empty line after a statement that takes several lines.</summary>
    public void Gap(StringBuilder output, int start)
    {
        if (output.ToString(start, output.Length - start).Count(character => character == '\n') > 1) Line(output, "");
    }

    public void Nested(Action write) { indent += 4; write(); indent -= 4; }
}

internal static class Names
{
    private static readonly string[] Compounds = ["OptOut", "QuickLink", "BanSafe", "WhatsApp"];

    public static IReadOnlyList<string> Words(string name) =>
        Regex.Matches(name, $"{string.Join("|", Compounds)}|[A-Z]+(?![a-z])|[A-Z]?[a-z0-9]+").Select(match => match.Value).ToArray();

    /// <summary>Models whose name is longer or vaguer than the word a developer uses for them.</summary>
    private static readonly Dictionary<string, string> Nouns = new()
    {
        ["AcceptedCall"] = "call", ["ConnectionCallRecord"] = "call", ["PlacedCall"] = "call", ["CreatedCallLink"] = "link",
        ["AudienceConsentAssertion"] = "consent", ["AudienceImportResult"] = "audience", ["AudienceFromCampaignResult"] = "audience", ["BanSafeIncidentReceipt"] = "incident", ["AudienceMember"] = "member", ["TeamMember"] = "member", ["AudienceProfile"] = "profile", ["AudienceSegment"] = "segment",
        ["BanSafeConnectionDetail"] = "health", ["BanSafeHealthProjection"] = "health", ["BanSafeSignalDefinition"] = "signal", ["BanSafeTelemetryDetail"] = "telemetry",
        ["BusinessQuickReply"] = "quickReply", ["BusinessQuickReplyObserved"] = "quickReply", ["DeletedBusinessQuickReply"] = "quickReply", ["BusinessProduct"] = "product", ["BusinessOrder"] = "order",
        ["CampaignOperation"] = "operation", ["PlatformCampaignOperation"] = "operation", ["ManagementOperation"] = "operation", ["MessageOperation"] = "operation", ["OperationTransition"] = "transition",
        ["CampaignRecipient"] = "recipient", ["CampaignTestSend"] = "test", ["CampaignConversion"] = "conversion", ["CampaignAnalytics"] = "analytics", ["PlatformCampaignAnalytics"] = "analytics", ["CampaignEnrollment"] = "enrollment",
        ["SignalCustodyDefault"] = "custody", ["CustomersEnablement"] = "enablement", ["ConnectionBan"] = "ban", ["ConnectionCapability"] = "capability", ["GroupCapability"] = "capability", ["CampaignTrackedLinkReport"] = "link", ["ProjectWarmupPlan"] = "warmup", ["MessageResponse"] = "message", ["FlowDraft"] = "flow", ["BusinessProfile"] = "profile", ["BusinessCollection"] = "collection", ["PrivacySettings"] = "settings", ["QuickLinkSettings"] = "settings", ["PasskeyConfirmation"] = "confirmation", ["BillingUsage"] = "usage", ["CheckContactResult"] = "contact", ["ContactUserInfo"] = "user", ["ContactDevice"] = "device", ["ConversationReference"] = "conversation", ["HistoryChat"] = "chat", ["HistoryMessage"] = "message", ["MessageReceipt"] = "message",
        ["FunctionDefinition"] = "function", ["FunctionDeployment"] = "deployment", ["FunctionDeploymentSummary"] = "deployment", ["FunctionInvocation"] = "invocation", ["FunctionSecretVersion"] = "secret",
        ["GroupInviteInfo"] = "invite", ["GroupParticipant"] = "participant", ["CallParticipant"] = "participant", ["HybridLinkPaused"] = "link", ["ResolveIdentityResult"] = "identity", ["VoiceAudioAsset"] = "audio",
        ["ProjectTemplate"] = "template", ["SubmittedProjectTemplate"] = "template", ["CloudTemplate"] = "template", ["WebhookDelivery"] = "delivery", ["CustomerConnection"] = "connection",
    };

    /// <summary>The thing a model describes: <c>PlatformCampaign</c> is a campaign.</summary>
    public static string Noun(Type type)
    {
        if (Nouns.TryGetValue(type.Name, out var known)) return known;
        var words = Words(type.Name.Split('`')[0]).ToList();
        if (words.Count > 2 && words[^2] == "With") words.RemoveRange(words.Count - 2, 2);
        if (words.Count > 1 && words[0] is "Platform" or "BanSafe" or "Messaging" or "Created" or "Submitted" or "Issued") words.RemoveAt(0);
        while (words.Count > 1 && words[^1] is "Record" or "Summary" or "Info" or "View" or "State") words.RemoveAt(words.Count - 1);
        if (words[^1] is "Result" or "Success" or "Receipt" or "Response" or "Accepted" or "Envelope" or "Page" or "Created" or "Deleted" or "Element" or "Data" or "Ok" or "Status" || type.Namespace != "Polymorfa.Sdk") return "result";
        var noun = words.Count > 2 ? words[^1] : string.Concat(words);
        return char.ToLowerInvariant(noun[0]) + noun[1..];
    }

    public static string Variable(string wanted, HashSet<string> used)
    {
        var name = char.ToLowerInvariant(wanted[0]) + wanted[1..];
        if (Microsoft.CodeAnalysis.CSharp.SyntaxFacts.GetKeywordKind(name) != Microsoft.CodeAnalysis.CSharp.SyntaxKind.None) name = "item";
        if (used.Contains(name)) name += "Details";
        used.Add(name);
        return name;
    }

    /// <summary><c>createdAt</c> is printed as "Created at", <c>operationId</c> as "Operation ID".</summary>
    public static string Label(string field)
    {
        var words = Words(char.ToUpperInvariant(field.TrimStart('_')[0]) + field.TrimStart('_')[1..]).Select(word => word.ToLowerInvariant() switch
        {
            "id" => "ID", "ids" => "IDs", "url" => "URL", "api" => "API", "qr" => "QR", "sip" => "SIP", "waba" => "WABA", "http" => "HTTP", "csv" => "CSV", "ws" => "WebSocket", "ok" => "OK", "eu" => "EU", "br" => "BR", "ms" => "(ms)", "ux" => "UX", "mps" => "(messages per second)", "whatsapp" => "WhatsApp", "bansafe" => "BanSafe", "quicklink" => "QuickLink", "optout" => "opt-out", var other => other,
        }).ToArray();
        var label = string.Join(" ", words);
        return char.ToUpperInvariant(label[0]) + label[1..];
    }

    /// <summary><c>lastMessage.type</c> is printed as "Last message type".</summary>
    public static string Path(string path)
    {
        var parts = path.Split('.');
        if (parts.Length > 1 && parts[^2] == "revisions") return Label(parts[^1]) + " revision";
        if (parts.Length > 1 && string.Equals(Words(parts[^2])[^1], parts[^1], StringComparison.OrdinalIgnoreCase)) return Label(parts[^2]);
        return parts.Length == 1 || parts[^1] == parts[^2] ? Label(parts[^1]) : parts[^2] == "counts" ? Label(parts[^1]) : $"{(parts[^2] == "totals" ? "Total" : Label(parts[^2]))} {Lower(Label(parts[^1]))}";
    }

    /// <summary>"Delete campaign" is reported as "Deleted campaign".</summary>
    public static string Done(string summary)
    {
        summary = Regex.Replace(Regex.Replace(summary.TrimEnd('.'), @"\s*(\(| or ).*$", ""), @"\burl\b", "URL");
        var verb = summary.Split(' ')[0];
        var past = verb switch
        {
            "Get" or "Read" => "Retrieved", "Set" or "Reset" => verb, "Send" => "Sent", "Stop" => "Stopped", "Leave" => "Left", "Withdraw" => "Withdrew", "Retry" => "Retried",
            _ => verb + (verb.EndsWith('e') ? "d" : "ed"),
        };
        return past + summary[verb.Length..];
    }

    public static string Lower(string label) => label.Length > 1 && char.IsUpper(label[1]) ? label : char.ToLowerInvariant(label[0]) + label[1..];
}
