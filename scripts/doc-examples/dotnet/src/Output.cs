using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Polymorfa.Sdk;

namespace DocExamples;

/// <summary>Reads the case's response fields through the typed model and prints them.</summary>
internal sealed class Output(Case item, Programs program, HashSet<string> used)
{
    private static readonly string[] Preferred = ["id", "_id", "name", "status", "state", "type", "phone", "connectionId", "url", "enabled", "createdAt"];
    private static readonly HashSet<string> Secrets = ["secret", "signingSecret", "token", "apiKey", "password", "auth"];

    /// <summary>An expression with its type and nullability. <c>Info</c> is null inside free-form JSON.</summary>
    private sealed record Place(string Code, Type Type, NullabilityInfo? Info, bool Nullable)
    {
        public bool IsJson => Type == typeof(JsonElement);
        public string Access => Nullable ? Code + "?." : Code + ".";
    }

    public void Write(StringBuilder output, Call call, Type result, NullabilityInfo nullability)
    {
        if (result == typeof(ResponseMetadata))
        {
            var from = output.Length;
            program.Statement(output, "", call);
            program.Gap(output, from);
            program.Line(output, $"Console.WriteLine(\"{Names.Done(item.Summary)}\");");
            return;
        }
        if (result.IsGenericType && (result.GetGenericTypeDefinition() == typeof(CursorPage<>) || result.GetGenericTypeDefinition() == typeof(IndexedEventPage<>))) { Cursor(output, call, result, nullability); return; }
        if (result == typeof(MediaDownload)) throw new CannotExpress("Unexpected streamed download.");
        var response = result.IsGenericType && result.GetGenericTypeDefinition() == typeof(ApiResponse<>);
        var root = response ? new Place("response.Data", result.GetGenericArguments()[0], nullability.GenericTypeArguments[0], nullability.GenericTypeArguments[0].ReadState == NullabilityState.Nullable) : new Place("response", result, nullability, false);
        if (root.Type == typeof(byte[])) { Download(output, call); return; }
        used.Add("response");
        var start = output.Length;
        program.Statement(output, "var response = ", call);
        program.Gap(output, start);
        if (root.Type == typeof(string) || Property(root, "csv") is not null || item.Read.Kind == "text/csv" && Property(root, "body") is not null) { Text(output, root); return; }

        var (place, parents) = Navigate(root);
        if (Values.ListElement(place.Type) is not null || place.IsJson && item.Read.Kind == "list") List(output, place, parents);
        else Object(output, place);
        // A response the contract does not describe has nothing to read.
        if (!output.ToString(start, output.Length - start).Contains("response.")) output.Replace("var response = await", "await", start, output.Length - start);
    }

    // Walking the model

    private (Place Place, List<Place> Parents) Navigate(Place root)
    {
        var place = root;
        var parents = new List<Place> { root };
        foreach (var segment in (item.Read.At ?? "").Split('.', StringSplitOptions.RemoveEmptyEntries))
        {
            // Some methods return the contents of `data` directly.
            if (Property(place, segment) is not { } next) continue;
            place = next;
            parents.Add(place);
        }
        // A page type of the package holds its entries in Items.
        if (item.Read.Kind == "list" && !place.IsJson && Values.ListElement(place.Type) is null && Property(place, "items") is { } items) { place = items; parents.Add(place); }
        return (place, parents);
    }

    private static Place? Property(Place place, string json)
    {
        if (json.Contains('.')) return json.Split('.').Aggregate((Place?)place, (current, segment) => current is null ? null : Property(current, segment));
        if (place.IsJson) return new(place.Code + $".GetProperty(\"{json}\")", typeof(JsonElement), null, false);
        foreach (var property in place.Type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            if ((property.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name ?? JsonNamingPolicy.CamelCase.ConvertName(property.Name)) != json) continue;
            var info = new NullabilityInfoContext().Create(property);
            if (place.Type.IsGenericType && place.Type.GetGenericTypeDefinition().GetProperty(property.Name)!.PropertyType is { IsGenericParameter: true } parameter && place.Info is { GenericTypeArguments.Length: > 0 } outer) info = outer.GenericTypeArguments[parameter.GenericParameterPosition];
            return new(place.Access + property.Name, property.PropertyType, info, info.ReadState == NullabilityState.Nullable || place.Nullable);
        }
        return null;
    }

    private static bool IsScalar(Type type)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        return type == typeof(string) || type.IsPrimitive || type == typeof(decimal) || type == typeof(DateTimeOffset) || type.IsEnum || type.IsValueType && type.GetInterfaces().Any(entry => entry.Name == "IApiString");
    }

    private List<(string Json, Place Place)> Fields(Place place)
    {
        var wanted = (item.Read.Fields ?? []).Where(field => !Secrets.Contains(field)).Select(field => (field, Property(place, field)))
            .Where(entry => entry.Item2 is not null && (place.IsJson || IsScalar(entry.Item2.Type))).Select(entry => (entry.field, entry.Item2!)).ToList();
        if (wanted.Count > 0 || place.IsJson) return wanted;
        var all = place.Type.GetProperties(BindingFlags.Public | BindingFlags.Instance).Where(property => IsScalar(property.PropertyType))
            .Select(property => property.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name ?? JsonNamingPolicy.CamelCase.ConvertName(property.Name)).Where(name => !Secrets.Contains(name)).ToArray();
        return Preferred.Where(all.Contains).Concat(all.Where(name => !Preferred.Contains(name))).Take(3).Select(name => (name, Property(place, name)!)).ToList();
    }

    // Printing

    private void Object(StringBuilder output, Place place)
    {
        if (IsScalar(place.Type)) { program.Line(output, $"Console.WriteLine($\"{Names.Label((item.Read.At ?? "result").Split('.')[^1])}: {{{place.Code}}}\");"); return; }
        if (place.IsJson && (item.Read.Fields ?? []).Length == 0) { program.Line(output, $"Console.WriteLine(\"{Names.Done(item.Summary)}\");"); return; }
        var fields = Fields(place);
        var secret = Secrets.Select(name => place.IsJson ? null : Property(place, name)).FirstOrDefault(entry => entry is not null && IsScalar(entry.Type));
        if (fields.Count == 0)
        {
            program.Line(output, $"Console.WriteLine(\"{Names.Done(item.Summary)}\");");
            return;
        }
        if (place.Nullable)
        {
            var found = Names.Variable(Names.Noun(place.Type), used);
            program.Line(output, $"if ({place.Code} is {{ }} {found})");
            program.Line(output, "{");
            program.Nested(() => Print(output, place, fields.Select(field => (field.Json, field.Place.Code.Replace(place.Code + "?.", found + "."))).ToArray()));
            program.Line(output, "}");
            return;
        }
        var depth = place.Code.Count(character => character == '.');
        if (depth > 1 && (fields.Count > 1 || fields[0].Json.Contains('.')))
        {
            var name = Names.Variable(Names.Noun(place.Type), used);
            program.Line(output, $"var {name} = {place.Code};");
            Print(output, place, fields.Select(field => (field.Json, field.Place.Code.Replace(place.Code + ".", name + "."))).ToArray());
        }
        else Print(output, place, fields.Select(field => (field.Json, field.Place.Code)).ToArray());
        if (secret is not null && !secret.Code.EndsWith(".Auth", StringComparison.Ordinal)) program.Line(output, $"// Store {Secret(secret)} now. Keep it out of logs.");
    }

    private static string Secret(Place secret) => $"the {Names.Lower(Names.Label(secret.Code.Split('.')[^1]))} from {string.Join(".", secret.Code.Replace("?", "").Split('.'))}";

    /// <summary>Prints one field per line. Fields of the same nested object share a variable for it.</summary>
    private void Print(StringBuilder output, Place place, IReadOnlyList<(string Json, string Code)> fields)
    {
        var shared = fields.Where(field => field.Json.Contains('.')).GroupBy(field => field.Json.Split('.')[0]).Where(group => group.Count() > 1).ToDictionary(group => group.Key, _ => "");
        string Tail(string json) => Property(place, json)!.Code[Property(place, json.Split('.')[0])!.Code.Length..];
        foreach (var parent in shared.Keys.ToArray())
        {
            var (json, code) = fields.First(field => field.Json.StartsWith(parent + ".", StringComparison.Ordinal));
            shared[parent] = Names.Variable(parent, used);
            program.Line(output, $"var {shared[parent]} = {code[..^Tail(json).Length]};");
        }
        foreach (var (json, code) in fields)
        {
            var text = shared.TryGetValue(json.Split('.')[0], out var name) && json.Contains('.') ? name + Tail(json) : code;
            program.Line(output, $"Console.WriteLine({Interpolate([(Label(place, json, fields), text)])});");
        }
    }

    private static string Label(Place place, string json, IReadOnlyList<(string Json, string Code)> fields)
    {
        if (json is "id" or "_id" && Names.Noun(place.Type) is var noun and not "result" && Names.Words(noun).Count < 3) return $"{Names.Label(noun)} ID";
        var leaf = json.Split('.')[^1];
        // "Phone number" says enough on its own. "Status" needs to say whose, and so does a repeated name.
        return Names.Words(leaf).Count > 1 && fields.Count(field => field.Json.Split('.')[^1] == leaf) == 1 ? Names.Label(leaf) : Names.Path(json);
    }

    private static string Interpolate(IEnumerable<(string Label, string Code)> parts)
    {
        var text = string.Join(", ", parts.Select(part => $"{part.Label}: {{{part.Code}}}"));
        return $"$\"{text}\"";
    }

    private void List(StringBuilder output, Place place, List<Place> parents)
    {
        program.Line(output, "");
        var element = Values.ListElement(place.Type) ?? typeof(JsonElement);
        var noun = Names.Noun(element);
        if (noun == "result") noun = Singular((item.Read.At ?? "").Split('.')[^1]);
        var name = Names.Variable(noun, used);
        program.Line(output, $"foreach (var {name} in {place.Code}{(place.IsJson ? ".EnumerateArray()" : place.Nullable ? " ?? []" : "")})");
        Row(output, element, name);
        if (Next(parents) is { } next)
        {
            program.Line(output, "");
            program.Line(output, $"if ({next} is {{ }} nextCursor)");
            program.Line(output, "{");
            program.Line(output, "    Console.WriteLine($\"Next page cursor: {nextCursor}\");");
            program.Line(output, "}");
        }
    }

    private void Row(StringBuilder output, Type element, string name)
    {
        program.Line(output, "{");
        program.Nested(() =>
        {
            if (IsScalar(element)) { program.Line(output, $"Console.WriteLine({name});"); return; }
            var row = new Place(name, element, null, false);
            var fields = Fields(row);
            if (fields.Count == 0) { program.Line(output, $"Console.WriteLine({name}.GetRawText());"); return; }
            var codes = fields.Select(field => (field.Json, field.Place.Code)).ToArray();
            var parts = codes.Select((field, index) => (Label: index == 0 ? Label(row, field.Json, codes) : Names.Lower(Label(row, field.Json, codes)), field.Code)).ToArray();
            var line = $"Console.WriteLine({Interpolate(parts)});";
            if (line.Length <= Code.Width - 8) program.Line(output, line);
            else Print(output, row, codes);
        });
        program.Line(output, "}");
    }

    private static string Singular(string plural) => plural is "data" or "items" or "" ? "item" : plural.EndsWith("ies", StringComparison.Ordinal) ? plural[..^3] + "y" : plural.TrimEnd('s');

    private string? Next(List<Place> parents)
    {
        if (item.Read.Next is { } wanted)
        {
            var segments = wanted.Split('.');
            // Some methods return the contents of `data` directly.
            foreach (var path in new[] { wanted, string.Join('.', segments[1..]) })
                if (path.Length > 0 && !parents[0].IsJson && Values.ListElement(parents[0].Type) is null && Property(parents[0], path) is { } place) return place.Code;
        }
        foreach (var parent in parents.AsEnumerable().Reverse())
        {
            if (parent.IsJson || Values.ListElement(parent.Type) is not null) continue;
            if (Property(parent, "nextCursor") is { } direct) return direct.Code;
            if (Property(parent, "page") is { } page && !page.IsJson && Property(page, "nextCursor") is { } nested) return nested.Code;
        }
        return null;
    }

    private void Cursor(StringBuilder output, Call call, Type result, NullabilityInfo nullability)
    {
        used.Add("page");
        program.Statement(output, "var page = ", call);
        program.Line(output, "");
        var element = result.GetGenericArguments()[0];
        var name = Names.Variable(Names.Noun(element) is var noun and not "result" ? noun : "item", used);
        program.Line(output, $"await foreach (var {name} in page)");
        Row(output, element, name);
    }

    // Files

    private void Text(StringBuilder output, Place root)
    {
        var body = Property(root, "csv") ?? (root.Type == typeof(string) ? null : Property(root, "body")) ?? root;
        var subject = Names.Words(item.OperationId)[^1].ToLowerInvariant();
        var file = item.Read.Kind == "text/csv" ? $"{subject}.csv" : $"{subject}.txt";
        program.Line(output, $"await File.WriteAllTextAsync(\"{file}\", {body.Code});");
        program.Line(output, $"Console.WriteLine(\"Saved {file}\");");
        if (root.Type != typeof(string) && Next([root]) is { } next)
        {
            program.Line(output, "");
            program.Line(output, $"if ({next} is {{ }} nextCursor)");
            program.Line(output, "{");
            program.Line(output, "    Console.WriteLine($\"Next page cursor: {nextCursor}\");");
            program.Line(output, "}");
        }
    }

    private void Download(StringBuilder output, Call call)
    {
        if (call.Head == "await messaging.Media.DownloadAsync")
        {
            // The package's own helper streams to disk and checks the size.
            program.Statement(output, "var file = ", new Call("await messaging.Media.DownloadToFileAsync", [.. call.Arguments, new("\"media.bin\"")]));
            program.Line(output, "Console.WriteLine($\"Saved {file.BytesWritten} bytes to media.bin\");");
            return;
        }
        // A part of a data export is a ZIP archive; any other download is a message's media.
        var (name, file) = item.Read.Kind == "application/zip" ? ("part", "export-part.zip") : ("media", "media.bin");
        var start = output.Length;
        program.Statement(output, $"var {name} = ", call);
        program.Gap(output, start);
        program.Line(output, $"await File.WriteAllBytesAsync(\"{file}\", {name}.Data);");
        program.Line(output, $"Console.WriteLine($\"Saved {{{name}.Data.Length}} bytes to {file}\");");
    }
}
