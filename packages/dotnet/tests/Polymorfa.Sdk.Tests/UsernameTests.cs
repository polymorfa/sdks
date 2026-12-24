using Polymorfa.Sdk;

internal static class UsernameTests
{
    private const string Key = "AB12CD";
    private const string Ok = """{"success":true}""";
    private const string Status = """{"success":true,"data":{"status":"OK"}}""";
    private const string Receipt = """{"success":true,"data":{"id":"1","whatsapp_ids":{"linked_devices":"w"},"conversation":{"id":"42"},"timestamp":"2026-09-22T00:00:00Z","status":"sent","type":"text"}}""";
    private static readonly ConversationReference Keyed = new(Username: "example", UsernameKey: Key);

    public static async Task RunAsync()
    {
        await OwnUsernameAsync();
        await RecipientsAsync();
        await RefusalsAsync();
        await ErrorCodesAsync();
        await RedactionAsync();
        Console.WriteLine("PASS username operations, recipients, refusals, error codes and key redaction");
    }

    private static async Task OwnUsernameAsync()
    {
        const string path = "/messaging/s/profile/username";
        await Wire("GET", path, null, """{"success":true,"data":{"username":"acme","state":"ACTIVE","hasKey":true}}""", async c => ResourceTests.Equal((await c.Profile.GetUsernameAsync("s")).Data.Data, new OwnUsername("acme", "ACTIVE", true)));
        await Wire("GET", path, null, """{"success":true,"data":{"username":null,"state":null,"hasKey":false}}""", async c => ResourceTests.Equal((await c.Profile.GetUsernameAsync("s")).Data.Data, new OwnUsername(null, null, false)));
        await Wire("GET", path + "/availability?username=acme", null, """{"success":true,"data":{"available":false,"suggestions":["acme_shop"]}}""", async c => ResourceTests.Equal((await c.Profile.CheckUsernameAsync("s", "acme")).Data.Data.Suggestions[0], "acme_shop"));
        await Wire("PUT", path, """{"username":"acme"}""", Ok, async c => ResourceTests.True((await c.Profile.SetUsernameAsync("s", new("acme"))).Data.Success));
        await Wire("DELETE", path, null, Ok, async c => ResourceTests.True((await c.Profile.DeleteUsernameAsync("s")).Data.Success));
        await Wire("PUT", path + "/key", """{"key":"AB12CD"}""", Ok, async c => ResourceTests.True((await c.Profile.SetUsernameKeyAsync("s", new(Key))).Data.Success));
        await Wire("PUT", path + "/key", """{"key":"0042"}""", Ok, async c => ResourceTests.True((await c.Profile.SetUsernameKeyAsync("s", new("0042"))).Data.Success));
        await Wire("DELETE", path + "/key", null, Ok, async c => ResourceTests.True((await c.Profile.DeleteUsernameKeyAsync("s")).Data.Success));
        await Wire("GET", "/messaging/s/profile", null, """{"success":true,"data":{"name":"Acme","status":"Open","username":"acme"}}""", async c => ResourceTests.Equal((await c.Profile.GetAsync("s")).Data.Data.Username, "acme"));
    }

    private static async Task RecipientsAsync()
    {
        const string to = """{"username":"example","usernameKey":"AB12CD"}""";
        await Wire("POST", "/messaging/s/messages/send", """{"conversation":{"username":"example"},"content":{"text":"Hello"}}""", Receipt, c => c.Messages.SendAsync("s", new(new(Username: "example"), new TextContent("Hello"))));
        await Wire("POST", "/messaging/s/messages/send", $$$"""{"conversation":{{{to}}},"content":{"text":"Hello"}}""", Receipt, c => c.Messages.SendAsync("s", new(Keyed, new TextContent("Hello"))));
        await Wire("POST", "/messaging/s/messages/seen", $$$"""{"conversation":{{{to}}},"id":"1"}""", Status, c => c.Messages.MarkSeenAsync("s", new(Keyed, "1")));
        await Wire("POST", "/messaging/s/messages/typing", $$$"""{"conversation":{{{to}}},"state":"typing"}""", Status, c => c.Messages.SetTypingAsync("s", new(Keyed, "typing")));
        await Wire("POST", "/messaging/s/messages/react", $$$"""{"conversation":{{{to}}},"id":"1","reaction":"+"}""", Receipt, c => c.Messages.ReactAsync("s", new(Keyed, "1", "+")));
        await Wire("POST", "/messaging/s/messages/star", $$$"""{"conversation":{{{to}}},"id":"1","star":true}""", Status, c => c.Messages.StarAsync("s", new(Keyed, "1", true)));
        // Beside another selector the username is only information, so its length is not checked.
        await Wire("POST", "/messaging/s/messages/star", """{"conversation":{"id":"42","username":"x"},"id":"1","star":true}""", Status, c => c.Messages.StarAsync("s", new(new("42", Username: "x"), "1", true)));
        await Wire("GET", "/messaging/s/identities/resolve?username=example&usernameKey=AB12CD", null, """{"success":true,"data":{"id":"42"}}""", c => c.Identities.ResolveAsync("s", new(Username: "example", UsernameKey: Key)));
    }

    private static async Task RefusalsAsync()
    {
        using var fixture = new WireFixture();
        using var client = Client(fixture.Url);
        var refusals = new List<(string Param, Func<Task> Invoke)>
        {
            ("username", () => client.Profile.SetUsernameAsync("s", new("ab"))),
            ("username", () => client.Profile.CheckUsernameAsync("s", new string('a', 36))),
            ("username", () => client.Identities.ResolveAsync("s", new(Username: "ab"))),
            ("usernameKey", () => client.Identities.ResolveAsync("s", new(Id: "42", UsernameKey: "1234"))),
            ("conversation.usernameKey", () => client.Messages.StarAsync("s", new(new("42", UsernameKey: "1234"), "1", true))),
            ("conversation.username", () => client.Messages.SetTypingAsync("s", new(new(Username: "ab"), "typing"))),
            ("conversation", () => client.Messages.ReactAsync("s", new(new(), "1", "+"))),
            ("conversation", () => client.Messages.SendAsync("s", new(new(), new TextContent("Hello")))),
        };
        foreach (var bad in new[] { "ab12cd", "12345", "AB12C", "AB12CD\n", "٠١٢٣", "" })
        {
            refusals.Add(("key", () => client.Profile.SetUsernameKeyAsync("s", new(bad))));
            refusals.Add(("usernameKey", () => client.Identities.ResolveAsync("s", new(Username: "example", UsernameKey: bad))));
            refusals.Add(("conversation.usernameKey", () => client.Messages.MarkSeenAsync("s", new(new(Username: "example", UsernameKey: bad), "1"))));
        }
        foreach (var (param, invoke) in refusals)
        {
            var error = await Fails<PolymorfaValidationException>(invoke);
            ResourceTests.Equal(error.Param, param);
            ResourceTests.Equal(error.Code, "invalid_parameter");
            ResourceTests.True(!error.ToString().Contains("ab12cd", StringComparison.Ordinal));
        }
        ResourceTests.True(!fixture.Pending);
    }

    private static async Task ErrorCodesAsync()
    {
        await Code<PolymorfaConflictException>(409, "username_not_available");
        await Code<PolymorfaRateLimitException>(429, "username_change_limit");
        await Code<PolymorfaAuthorizationException>(403, "username_change_blocked");
        await Code<PolymorfaNotFoundException>(404, "username_not_found");
        await Code<PolymorfaValidationException>(400, "username_key_required");
        await Code<PolymorfaRateLimitException>(429, "username_key_rate_limited");
    }

    private static async Task Code<T>(int status, string code) where T : PolymorfaException
    {
        using var fixture = new WireFixture();
        var serving = fixture.ServeAsync("GET", "/messaging/s/identities/resolve?username=example&usernameKey=AB12CD", null, $$$"""{"error":{"code":"{{{code}}}","message":"Readable.","details":{"usernameKey":"AB12CD"} } }""", status);
        using var client = Client(fixture.Url);
        var error = await Fails<T>(() => client.Identities.ResolveAsync("s", new(Username: "example", UsernameKey: Key)));
        await serving;
        ResourceTests.Equal(error.Code, code);
        ResourceTests.True(PolymorfaErrorCodes.IsKnown(code));
        ResourceTests.True(!(error + error.Details!.Value.GetRawText()).Contains(Key, StringComparison.Ordinal));
    }

    private static async Task RedactionAsync()
    {
        var lookup = new ResolveIdentityParameters(Username: "example", UsernameKey: Key);
        foreach (var value in new object[] { Keyed, lookup, new SetProfileUsernameKeyRequest(Key), new SeenRequest(Keyed, "1"), new SendMessageRequest(Keyed, new TextContent("Hello")) })
            ResourceTests.True(value.ToString()!.Contains("redacted", StringComparison.Ordinal) && !value.ToString()!.Contains(Key, StringComparison.Ordinal));
        ResourceTests.True(!new ConversationReference("42").ToString().Contains("redacted", StringComparison.Ordinal));
        using var client = new MessagingClient(Credential.TeamApiKey(TeamKey), new() { BaseUrl = new("https://example.com"), MaxNetworkRetries = 0, TransportHandler = new Unreachable() });
        var error = await Fails<PolymorfaConnectionException>(() => client.Identities.ResolveAsync("s", lookup));
        ResourceTests.True(!error.ToString().Contains(Key, StringComparison.Ordinal));
    }

    private sealed class Unreachable : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) => throw new HttpRequestException($"No route to {request.RequestUri}");
    }

    private const string TeamKey = "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k";
    private static MessagingClient Client(Uri url) => new(Credential.TeamApiKey(TeamKey), new() { BaseUrl = url, MaxNetworkRetries = 0, Timeout = TimeSpan.FromSeconds(3) });
    private static Task Wire(string method, string path, string? body, string response, Func<MessagingClient, Task> invoke) => ResourceTests.Messaging(method, path, body, response, invoke);
    private static async Task<T> Fails<T>(Func<Task> invoke) where T : PolymorfaException
    {
        try { await invoke(); }
        catch (T error) { return error; }
        throw new Exception("Expected " + typeof(T).Name);
    }
}
