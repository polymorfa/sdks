using System.Collections.Concurrent;
using System.Collections.Immutable;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.Loader;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Formatting;
using Microsoft.CodeAnalysis.Formatting;
using Polymorfa.Sdk;

namespace DocExamples;

/// <summary>Compiles every program, runs it against a local recording server and compares the request it sent with the case.</summary>
internal sealed class Verifier : IAsyncDisposable
{
    private const string Key = "{{POLYMORFA_API_KEY}}";
    private const string Region = "Region = MessagingRegions.Eu";
    private const string Anonymous = "anonymous";

    private readonly WebApplication server;
    private readonly Responses responses;
    private readonly ConcurrentDictionary<string, Run> runs = new();
    private readonly string files;
    private static readonly AsyncLocal<(StringWriter Out, StringWriter Error)?> Captured = new();
    private static readonly SemaphoreSlim Alone = new(1);

    /// <summary>One execution of a program, found again by the API key it sends.</summary>
    private sealed class Run(Case item, bool fail)
    {
        public Case Item { get; } = item;
        public bool Fail { get; } = fail;
        public ConcurrentQueue<Received> Requests { get; } = new();
        public string? Error { get; set; }
    }

    private sealed record Received(string Family, string Method, string Target, byte[] Body, string? ContentType, string? IdempotencyKey, string? ApiVersion);

    private Verifier(WebApplication server, Responses responses, string files) { this.server = server; this.responses = responses; this.files = files; }

    public string PlatformUrl { get; private set; } = "";
    public string MessagingUrl { get; private set; } = "";

    public static async Task<Verifier> StartAsync(string contracts, string files)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0", "http://127.0.0.1:0");
        var app = builder.Build();
        Directory.CreateDirectory(files);
        Directory.SetCurrentDirectory(files);
        await File.WriteAllBytesAsync("group.jpg", [0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);
        await File.WriteAllBytesAsync("photo.enc", Enumerable.Range(0, 42).Select(value => (byte)value).ToArray());
        var verifier = new Verifier(app, new Responses(contracts), files);
        app.Run(verifier.ServeAsync);
        await app.StartAsync();
        var urls = app.Urls.ToArray();
        (verifier.PlatformUrl, verifier.MessagingUrl) = (urls[0], urls[1]);
        Console.SetOut(new Redirect(Console.Out, writers => writers.Out));
        Console.SetError(new Redirect(Console.Error, writers => writers.Error));
        return verifier;
    }

    public async ValueTask DisposeAsync() => await server.DisposeAsync();

    // The recording server

    private async Task ServeAsync(HttpContext context)
    {
        var key = context.Request.Headers.Authorization.ToString().Replace("Bearer ", "");
        // Only the health client sends no key. Its programs run one at a time.
        if (!runs.TryGetValue(key.Length == 0 ? Anonymous : key, out var run)) { context.Response.StatusCode = 401; return; }
        using var body = new MemoryStream();
        await context.Request.Body.CopyToAsync(body);
        var headers = context.Request.Headers;
        run.Requests.Enqueue(new(
            context.Connection.LocalPort == new Uri(PlatformUrl).Port ? "platform" : "messaging", context.Request.Method, context.Features.Get<IHttpRequestFeature>()!.RawTarget, body.ToArray(), context.Request.ContentType,
            headers.TryGetValue("Idempotency-Key", out var idempotency) ? idempotency.ToString() : null, headers["Polymorfa-Version"]));
        context.Response.Headers["X-Request-Id"] = "req_0123456789";
        if (run.Fail)
        {
            context.Response.StatusCode = 422;
            await context.Response.WriteAsJsonAsync(new { success = false, error = new { code = "invalid_parameter", message = "The request was refused.", requestId = "req_0123456789" } });
            return;
        }
        if (run.Item.Read.Kind == "text/event-stream" && context.Request.Path.Value!.EndsWith("/ack", StringComparison.Ordinal))
        {
            await context.Response.WriteAsJsonAsync(new { data = new { streamId = "stream_1", acknowledgedCursor = "cursor_1", sequence = 1, replayed = false } });
            return;
        }
        (string Type, byte[] Body) response;
        try { response = responses.For(run.Item); }
        catch (Exception error) { run.Error = $"cannot build a response from the contract: {error.Message}"; context.Response.StatusCode = 501; return; }
        var (type, bytes) = response;
        context.Response.StatusCode = int.Parse(run.Item.Read.Status);
        if (bytes.Length == 0) return;
        context.Response.ContentType = type;
        await context.Response.Body.WriteAsync(bytes);
    }

    // Compiling

    private static readonly string GlobalUsings = string.Concat(new[] { "System", "System.Collections.Generic", "System.IO", "System.Linq", "System.Net.Http", "System.Threading", "System.Threading.Tasks" }.Select(name => $"global using {name};\n"));

    private static readonly ImmutableArray<MetadataReference> References =
        [.. ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!).Split(Path.PathSeparator)
            .Where(path => Path.GetFileName(path) is var name && (name.StartsWith("System.", StringComparison.Ordinal) || name is "mscorlib.dll" or "netstandard.dll" or "Polymorfa.Sdk.dll"))
            .Select(path => MetadataReference.CreateFromFile(path))];

    /// <summary>The settings of a new .NET 8 console project, with nullable analysis and every warning as an error.</summary>
    private static readonly CSharpCompilationOptions Options = new(OutputKind.ConsoleApplication, nullableContextOptions: NullableContextOptions.Enable, generalDiagnosticOption: ReportDiagnostic.Error, warningLevel: 9999, concurrentBuild: false,
        // "Unnecessary using directive" is hidden by default.
        specificDiagnosticOptions: [new("CS8019", ReportDiagnostic.Error)]);

    private static readonly CSharpParseOptions Parse = new(LanguageVersion.CSharp12, DocumentationMode.Diagnose);

    private static readonly SyntaxTree Globals = CSharpSyntaxTree.ParseText(GlobalUsings, Parse, "GlobalUsings.g.cs");

    public static byte[] Compile(string name, string code, out string[] errors)
    {
        var tree = CSharpSyntaxTree.ParseText(code, Parse, "Program.cs");
        var compilation = CSharpCompilation.Create(name, [Globals, tree], References, Options);
        using var output = new MemoryStream();
        var result = compilation.Emit(output);
        errors = [.. result.Diagnostics.Concat(compilation.GetDiagnostics()).Where(item => item.Severity == DiagnosticSeverity.Error && item.Location.SourceTree == tree || item.Location == Location.None && item.Severity == DiagnosticSeverity.Error).Select(item => item.ToString()).Distinct()];
        return output.ToArray();
    }

    /// <summary>Rules about the text itself: the standard formatter's output and the line length.</summary>
    private static IEnumerable<string> Style(string code)
    {
        using var workspace = new AdhocWorkspace();
        var root = CSharpSyntaxTree.ParseText(code, Parse).GetRoot();
        var options = workspace.Options.WithChangedOption(FormattingOptions.NewLine, LanguageNames.CSharp, "\n");
        var formatted = Formatter.Format(root, workspace, options).ToFullString();
        if (formatted != code)
        {
            var (left, right) = code.Split('\n').Zip(formatted.Split('\n')).First(pair => pair.First != pair.Second);
            yield return $"the standard formatter changes \"{left}\" to \"{right}\"";
        }
        foreach (var line in code.Split('\n'))
            if (line.Length > Code.Width && !Regex.IsMatch(line, "^\\s*[\\w:= ]*(\"[^\"]*\"|\"\"\".*\"\"\")[,;)]*$")) yield return $"line of {line.Length} characters: {line.Trim()}";
        if (Regex.Match(code, @"\{\w[\w.?]*\.(\w*Secret|\w*Token|\w*Password|ApiKey|PrivateKey|Auth)\}") is { Success: true } printed) yield return $"prints a secret: {printed.Value}";
        if (code.Contains("localhost") || code.Contains("127.0.0.1")) yield return "mentions the local server";
    }

    // Running

    public sealed record Outcome(string Id, SentRequest? Sent, string Output, string[] Problems, string? StandIn);

    public async Task<Outcome> CheckAsync(Case item, string code)
    {
        var problems = Style(code).ToList();
        // Placeholders go on the wire as they are. Where the package checks the value before it sends
        // (a UUID, a phone number), a valid stand-in takes the placeholder's place and is decoded again.
        var result = await ExecuteAsync(item, code, fail: false, standIns: false);
        var standIn = result.Rejection;
        if (standIn is not null) result = await ExecuteAsync(item, code, fail: false, standIns: true);
        if (result.Errors.Length > 0) return new(item.Id, null, result.Output, [.. problems, .. result.Errors], null);
        if (result.Failure is { } failure) problems.Add($"failed: {failure}");
        if (result.Error.Length > 0) problems.Add($"reported an error: {result.Error.Trim().Split('\n')[0]} {result.ServerError ?? Models.Mismatch(item, responses)}");
        if (item.Read.Kind == "list" && !Irregular.Objects.Contains(item.OperationId) && !code.Contains("foreach (")) problems.Add("does not loop over the list");
        if (result.Output.Trim().Length == 0) problems.Add("printed nothing");
        if (Regex.IsMatch(result.Output, @"Polymorfa\.Sdk|System\.|\{ \w+ = ")) problems.Add($"printed an object: {result.Output.Trim()}");
        SentRequest? sent = null;
        // A stream with manual acknowledgement confirms each event after the request of the case.
        if (item.Read.Kind == "text/event-stream") result = result with { Requests = result.Requests.Where((request, index) => index == 0 || !request.Target.EndsWith("/ack", StringComparison.Ordinal)).ToArray() };
        if (result.Requests.Length != 1) problems.Add($"sent {result.Requests.Length} requests");
        if (result.Requests.Length > 0) { sent = Decode(item, result.Requests[0], problems); Compare(item, sent, problems); }

        var refused = await ExecuteAsync(item, code, fail: true, standIns: standIn is not null);
        if (refused.Failure is { } thrown) problems.Add($"did not handle an API error: {thrown}");
        else if (!refused.Error.Contains("HTTP 422 invalid_parameter: The request was refused.") || !refused.Error.Contains("req_0123456789")) problems.Add($"printed an API error as: {refused.Error.Trim()}");
        return new(item.Id, sent, result.Output, [.. problems], standIn);
    }

    private sealed record Result(string[] Errors, string Output, string Error, string? Failure, string? Rejection, string? ServerError, Received[] Requests);

    private static string StandIn(string placeholder) => Irregular.StandIns.TryGetValue(placeholder, out var shaped) ? shaped : placeholder.Contains("phone", StringComparison.OrdinalIgnoreCase) ? "+447700900987"
        : new Guid(System.Security.Cryptography.MD5.HashData(Encoding.UTF8.GetBytes(placeholder))).ToString();

    private async Task<Result> ExecuteAsync(Case item, string code, bool fail, bool standIns)
    {
        var keyless = !code.Contains("Credential.");
        if (Count(code, Key) != (keyless ? 0 : 1) || Count(code, Region) != 1) return new(["the client is not built with the API key and the region"], "", "", null, null, null, []);
        var secret = keyless ? Anonymous : NewKey(code.Contains("Credential.ProjectToken(") ? "pmfa_pt_" : "pmfa_");
        var source = code.Replace(Key, secret).Replace(Region, $"{Region}, PlatformBaseUrl = new(\"{PlatformUrl}\"), MessagingBaseUrl = new(\"{MessagingUrl}\")");
        if (standIns) source = Regex.Replace(source, @"\{\{(\w+)\}\}", match => StandIn(match.Value));
        var assembly = Compile("Example", source, out var errors);
        if (errors.Length > 0) return new(errors, "", "", null, null, null, []);
        var run = new Run(item, fail);
        var usesDisk = code.Contains("File.") || code.Contains("ToFileAsync");
        if (usesDisk || keyless) await Alone.WaitAsync();
        runs[secret] = run;
        try
        {
            if (usesDisk) foreach (var file in Directory.GetFiles(files).Where(path => Path.GetFileName(path) is not ("group.jpg" or "photo.enc"))) File.Delete(file);
            var context = new AssemblyLoadContext(null, isCollectible: true);
            var writers = (Out: new StringWriter(), Error: new StringWriter());
            Exception? failure = null;
            await Task.Run(() =>
            {
                Captured.Value = writers;
                var entry = context.LoadFromStream(new MemoryStream(assembly)).EntryPoint!;
                try { entry.Invoke(null, entry.GetParameters().Length == 0 ? null : [Array.Empty<string>()]); }
                catch (TargetInvocationException error) { failure = error.InnerException; }
            }).WaitAsync(TimeSpan.FromSeconds(60));
            context.Unload();
            return new([], writers.Out.ToString(), writers.Error.ToString(), failure is null ? null : $"{failure.GetType().Name}: {failure.Message}", run.Requests.IsEmpty && failure is PolymorfaException ? failure.Message : null, run.Error, [.. run.Requests]);
        }
        catch (TimeoutException) { return new([], "", "", "did not finish in 60 seconds", null, null, [.. run.Requests]); }
        finally { runs.TryRemove(secret, out _); if (usesDisk || keyless) Alone.Release(); }
    }

    private static int Count(string text, string part) => text.Split(part).Length - 1;

    /// <summary>The prefixes of special-purpose credentials, which the package refuses as a team key.</summary>
    private static readonly string[] Reserved = ["pmfa_pt_", "pmfa_ct_", "pmfa_ls_", "pmfa_at_", "pmfa_wst_", "pmfa_sd_"];

    /// <summary>A key with the published shape: 24 random bytes and their CRC-32.</summary>
    /// <remarks>Base64url has <c>_</c>, so a random team key can start like a special-purpose one. Draw again then.</remarks>
    private static string NewKey(string prefix)
    {
        while (true)
        {
            var key = RandomKey(prefix);
            if (prefix != "pmfa_" || !Reserved.Any(reserved => key.StartsWith(reserved, StringComparison.Ordinal))) return key;
        }
    }

    private static string RandomKey(string prefix)
    {
        var raw = new byte[28];
        System.Security.Cryptography.RandomNumberGenerator.Fill(raw.AsSpan(0, 24));
        var crc = 0xffffffff;
        foreach (var value in raw.AsSpan(0, 24)) { crc ^= value; for (var bit = 0; bit < 8; bit++) crc = crc >> 1 ^ ((crc & 1) != 0 ? 0xedb88320u : 0u); }
        System.Buffers.Binary.BinaryPrimitives.WriteUInt32BigEndian(raw.AsSpan(24), crc ^ 0xffffffff);
        return prefix + Convert.ToBase64String(raw).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    // Comparing

    private SentRequest Decode(Case item, Received request, List<string> problems)
    {
        // Stand-ins become their placeholders again.
        var names = new HashSet<string>();
        foreach (Match match in Regex.Matches(JsonSerializer.Serialize(new { item.PathParams, item.Query, item.Body, item.IdempotencyKey }) + "{{projectId}}", @"\{\{\w+\}\}")) names.Add(match.Value);
        string Restore(string text) => names.Aggregate(text, (current, name) => current.Replace(StandIn(name), name));

        if (request.Family != responses.Host(item)) problems.Add($"went to the {request.Family} host");
        var parts = request.Target.Split('?', 2);
        var query = new SortedDictionary<string, JsonElement>(StringComparer.Ordinal);
        var pairs = (parts.ElementAtOrDefault(1) ?? "").Split('&', StringSplitOptions.RemoveEmptyEntries).Select(pair => pair.Split('=', 2));
        foreach (var group in pairs.GroupBy(pair => Uri.UnescapeDataString(pair[0]), pair => Restore(Uri.UnescapeDataString(pair.ElementAtOrDefault(1) ?? ""))))
        {
            // Query values are text on the wire; keep the JSON type of the case where the text matches.
            var isList = item.Query.TryGetValue(group.Key, out var expected) && expected.ValueKind == JsonValueKind.Array;
            // A list is one parameter per value, or one parameter with commas, as the contract says for each.
            query[group.Key] = isList || group.Count() > 1 ? JsonSerializer.SerializeToElement(group.Count() == 1 ? group.Single().Split(',') : group.ToArray())
                : expected.ValueKind != JsonValueKind.Undefined && expected.ToString().Equals(group.Single(), StringComparison.OrdinalIgnoreCase) ? expected : JsonSerializer.SerializeToElement(group.Single());
        }
        // The hash in the URL is of the reader's file. It must match the bytes sent; the catalog keeps the case's value.
        if (query.TryGetValue("fileEncSha256", out var hash) && item.Query.TryGetValue("fileEncSha256", out var shown))
        {
            if (hash.GetString() != Convert.ToBase64String(System.Security.Cryptography.SHA256.HashData(request.Body)).TrimEnd('=').Replace('+', '-').Replace('/', '_')) problems.Add("fileEncSha256 is not the hash of the file that was sent");
            query["fileEncSha256"] = shown;
        }
        JsonElement? body = null;
        if (request.Body.Length > 0 && request.ContentType?.StartsWith("application/json", StringComparison.Ordinal) == true)
            body = JsonDocument.Parse(Restore(Encoding.UTF8.GetString(request.Body))).RootElement;
        JsonElement? key = request.IdempotencyKey is null ? null : item.IdempotencyKey is null ? JsonSerializer.SerializeToElement(true) : JsonSerializer.SerializeToElement(Restore(request.IdempotencyKey));
        return new(request.Method, Restore(string.Join("/", parts[0].Split('/').Select(Uri.UnescapeDataString))), query, body, key);
    }

    private static void Compare(Case item, SentRequest sent, List<string> problems)
    {
        if (sent.Method != item.Method) problems.Add($"method {sent.Method}, expected {item.Method}");
        if (sent.Path != item.FilledPath) problems.Add($"path {sent.Path}, expected {item.FilledPath}");
        var query = JsonSerializer.SerializeToElement(sent.Query);
        if (!JsonValues.Equal(query, JsonSerializer.SerializeToElement(item.Query))) problems.Add($"query {query}, expected {JsonSerializer.Serialize(item.Query)}");
        // Methods with an optional body send {} when there is nothing to send. It has no field the case lacks.
        var empty = JsonSerializer.SerializeToElement(new { });
        if (!JsonValues.Equal(Hashes(sent.Body ?? empty), Hashes(item.Body ?? empty))) problems.Add($"body {sent.Body?.GetRawText() ?? "none"}, expected {(item.Body is { } expected ? JsonSerializer.Serialize(expected) : "none")}");
        var wanted = item.IdempotencyKey ?? (item.AcceptsIdempotencyKey ? "true" : null);
        if (sent.IdempotencyKey?.ToString().ToLowerInvariant() != wanted?.ToLowerInvariant()) problems.Add($"idempotency key {sent.IdempotencyKey?.ToString() ?? "none"}, expected {wanted ?? "none"}");
    }

    /// <summary>The contract accepts a file hash in either base64 alphabet, with or without padding. The package sends the URL-safe one.</summary>
    private static JsonElement Hashes(JsonElement body) => body.ValueKind != JsonValueKind.Object || !body.TryGetProperty("fileEncSha256", out _) ? body
        : JsonSerializer.SerializeToElement(body.EnumerateObject().ToDictionary(field => field.Name, field => field.Name == "fileEncSha256" ? JsonSerializer.SerializeToElement(field.Value.GetString()!.TrimEnd('=').Replace('+', '-').Replace('/', '_')) : field.Value));

    /// <summary>Sends each program's output to its own buffer while programs run in parallel.</summary>
    private sealed class Redirect(TextWriter fallback, Func<(StringWriter Out, StringWriter Error), StringWriter> pick) : TextWriter
    {
        private TextWriter Target => Captured.Value is { } writers ? pick(writers) : fallback;
        public override Encoding Encoding => Encoding.UTF8;
        public override void Write(char value) => Target.Write(value);
        public override void Write(string? value) => Target.Write(value);
        public override void WriteLine(string? value) => Target.WriteLine(value);
        public override void Flush() => Target.Flush();
    }
}
