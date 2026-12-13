using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Polymorfa.Sdk;

internal sealed class CaptureHandler(Func<HttpRequestMessage, HttpResponseMessage>? respond = null) : HttpMessageHandler
{
    internal readonly List<(string Method, Uri Url, string? Key, string? Body)> Requests = [];
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Requests.Add((request.Method.Method, request.RequestUri!, request.Headers.TryGetValues("Idempotency-Key", out var key) ? key.Single() : null, request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken)));
        return respond?.Invoke(request) ?? Json("{}");
    }
    internal static HttpResponseMessage Json(string body, HttpStatusCode status = HttpStatusCode.OK) => new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
}

internal static class RoutingTests
{
    private const string Key = "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k";
    public static async Task RunAsync(string root)
    {
        using var contract = JsonDocument.Parse(File.ReadAllText(Path.Combine(root, "contracts/fixtures/regional-routing.v1.json")));
        var hosts = contract.RootElement.GetProperty("hosts");
        foreach (var region in new[] { "eu", "br" })
        {
            var handler = new CaptureHandler(); using var client = Messaging(new() { Region = region, TransportHandler = handler });
            foreach (var item in contract.RootElement.GetProperty("cases").EnumerateArray())
            {
                var path = item.GetProperty("path").GetString()!; handler.Requests.Clear();
                await client.RawAsync<JsonElement>(new(item.GetProperty("method").GetString()!), path, options: new() { MaxNetworkRetries = 0 });
                var origin = item.GetProperty("service").GetString() == "platform" ? hosts.GetProperty("platform").GetString() : hosts.GetProperty("messaging").GetProperty(region).GetString();
                ResourceTests.Equal(handler.Requests.Single().Url.AbsoluteUri, origin + path);
            }
        }

        // Typed calls on every client take the same route as a raw request.
        var typed = new CaptureHandler(); var options = new ClientOptions { Region = "br", TransportHandler = typed, MaxNetworkRetries = 0 };
        using (var messaging = Messaging(options)) using (var team = new TeamClient(Credential.TeamApiKey(Key), options))
        {
            await Ignore(messaging.QuickLinks.RetrieveAsync("q1")); await Ignore(messaging.Messages.SendAsync("support", new(new(Id: "c"), new TextContent("Hi"))));
            await Ignore(messaging.Connections.AccountAsync("support")); await Ignore(team.Projects.ListAsync()); await Ignore(team.Events.ListAsync(new(Limit: 1)));
            ResourceTests.Equal(string.Join(" ", typed.Requests.Select(request => request.Url.Host)), "eu.platform.polymorfa.com br.messaging.polymorfa.com eu.platform.polymorfa.com eu.platform.polymorfa.com br.messaging.polymorfa.com");
        }

        // Overrides. One origin for everything, then one per service.
        await Origins(new() { BaseUrl = new("http://127.0.0.1:8080") }, "http://127.0.0.1:8080/", "http://127.0.0.1:8080/");
        await Origins(new() { BaseUrl = new("https://proxy.example"), PlatformBaseUrl = new("https://platform.example") }, "https://platform.example/", "https://proxy.example/");
        await Origins(new() { Region = "br", MessagingBaseUrl = new("https://messaging.example") }, "https://eu.platform.polymorfa.com/", "https://messaging.example/");
        foreach (var region in new[] { "us", "EU", "", "eu.evil.example", null })
            foreach (var overridden in new[] { false, true })
                try { using var client = Messaging(new() { Region = region!, BaseUrl = overridden ? new("https://proxy.example") : null }); throw new Exception("Unknown region accepted"); }
                catch (PolymorfaConfigurationException error) { ResourceTests.Equal(error.Message, "region must be one of: eu, br."); }
        foreach (var invalid in new[] { new ClientOptions { PlatformBaseUrl = new("http://platform.example") }, new ClientOptions { MessagingBaseUrl = new("https://user:pass@messaging.example") }, new ClientOptions { BaseUrl = new("https://proxy.example?x=1") } })
            try { using var client = Messaging(invalid); throw new Exception("Unsafe origin accepted"); } catch (PolymorfaConfigurationException) { }
        try { await CallsSocket.OpenLifecycleAsync(new CallsTokenSource(_ => throw new Exception("Token requested before the region was checked")), new() { Region = "us" }); throw new Exception("Unknown Calls region accepted"); }
        catch (PolymorfaConfigurationException error) { ResourceTests.Equal(error.Message, "region must be one of: eu, br."); }

        // A 421 is final. The SDK does not try the other region.
        var misdirected = new CaptureHandler(_ => CaptureHandler.Json("{\"error\":{\"code\":\"region_mismatch\",\"message\":\"Wrong region\"}}", HttpStatusCode.MisdirectedRequest));
        using (var client = Messaging(new() { TransportHandler = misdirected }))
            try { await client.Profile.GetAsync("support"); throw new Exception("Misdirected request succeeded"); }
            catch (PolymorfaException error) { ResourceTests.Equal(error.Status, 421); ResourceTests.Equal(misdirected.Requests.Count, 1); }

        var source = Path.Combine(root, "packages/dotnet");
        foreach (var file in Directory.EnumerateFiles(source, "*.*", SearchOption.AllDirectories).Where(file => Regex.IsMatch(file, @"\.(cs|ts|mjs|razor|html|md|csproj)$") && !Regex.IsMatch(file, @"[\\/](bin|obj|artifacts|node_modules)[\\/]") && !file.EndsWith("RoutingTests.cs", StringComparison.Ordinal)))
            if (File.ReadAllText(file).Contains("//api.polymorfa.com", StringComparison.Ordinal)) throw new Exception("Retired host in " + file);
        Console.WriteLine("PASS regional hosts for every contract route, overrides, region validation and no cross-region retry");
    }
    private static MessagingClient Messaging(ClientOptions options) => new(Credential.TeamApiKey(Key), options);
    private static async Task Origins(ClientOptions options, string platform, string messaging)
    {
        var handler = new CaptureHandler(); using var client = Messaging(options with { TransportHandler = handler });
        await client.RawAsync<JsonElement>(HttpMethod.Get, "/platform/connections"); await client.RawAsync<JsonElement>(HttpMethod.Get, "/messaging/support/chats");
        // A route this version does not know needs the service.
        await client.RawAsync<JsonElement>(HttpMethod.Get, "/platform/future-resource", service: ApiService.Platform); await client.RawAsync<JsonElement>(HttpMethod.Get, "/platform/connections", service: ApiService.Messaging);
        ResourceTests.Equal(string.Join(" ", handler.Requests.Select(request => request.Url.GetLeftPart(UriPartial.Authority) + "/")), $"{platform} {messaging} {platform} {messaging}");
    }
    // The captured response is empty, so only the request matters.
    private static async Task Ignore(Task call) { try { await call; } catch (PolymorfaServerException) { } }
}
