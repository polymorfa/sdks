using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using Polymorfa.Sdk;

internal static class RequiredIdempotencyTests
{
    private const string Id = "00000000-0000-4000-8000-000000000001", Project = "00000000-0000-4000-8000-000000000002";
    public static async Task RunAsync(string root)
    {
        var webhook = new CreatePlatformWebhookInput("https://example.com/webhooks", ["message.received"]);
        var calls = new Dictionary<string, Func<TeamClient, RequestOptions?, Task>>
        {
            ["POST /platform/functions/{functionId}/invocations"] = (c, o) => c.Project(Project).Functions.Invocations.CreateAsync(Id, new(new("GET", "https://example.com", new Dictionary<string, string>(), "")), o),
            ["POST /platform/bansafe/incidents"] = (c, o) => c.BanSafe.CreateIncidentAsync(JsonSerializer.Deserialize<ReportBanSafeIncidentRequest>("{\"connectionId\":\"c1\",\"projectId\":\"" + Project + "\",\"type\":\"ban\",\"description\":\"d\",\"occurredAt\":\"2026-12-01\"}", new JsonSerializerOptions(JsonSerializerDefaults.Web))!, o),
            ["POST /platform/projects/{projectId}/customers/enable"] = (c, o) => c.Customers.EnableAsync(Project, o),
            ["POST /platform/customers"] = (c, o) => c.Customers.CreateAsync(new(Project), o),
            ["POST /platform/customers/{customerId}/archive"] = (c, o) => c.Customers.ArchiveAsync(Id, new(Project), o),
            ["POST /platform/customers/{customerId}/restore"] = (c, o) => c.Customers.RestoreAsync(Id, new(Project), o),
            ["POST /platform/customers/{customerId}/pairing-links"] = (c, o) => c.Customers.CreatePairingLinkAsync(Id, new(Project), o),
            ["POST /platform/customers/{customerId}/connections/{connectionId}/transfer"] = (c, o) => c.Customers.TransferConnectionAsync(Id, "c1", new(Project, Id, true), o),
            ["POST /platform/webhooks"] = (c, o) => c.Webhooks.CreateAsync(webhook, o),
            ["PATCH /platform/webhooks/{webhookId}"] = (c, o) => c.Webhooks.UpdateAsync(Id, new(Enabled: true), o),
            ["DELETE /platform/webhooks/{webhookId}"] = (c, o) => c.Webhooks.DeleteAsync(Id, o),
            ["POST /platform/webhooks/{webhookId}/secret-rotations"] = (c, o) => c.Webhooks.RotateSecretAsync(Id, options: o),
            ["POST /platform/webhooks/{webhookId}/tests"] = (c, o) => c.Webhooks.TestAsync(Id, options: o),
            ["POST /platform/projects/{projectId}/webhooks"] = (c, o) => c.Project(Project).Webhooks.CreateAsync(webhook, o),
            ["PATCH /platform/projects/{projectId}/webhooks/{webhookId}"] = (c, o) => c.Project(Project).Webhooks.UpdateAsync(Id, new(Enabled: true), o),
            ["DELETE /platform/projects/{projectId}/webhooks/{webhookId}"] = (c, o) => c.Project(Project).Webhooks.DeleteAsync(Id, o),
            ["POST /platform/projects/{projectId}/webhooks/{webhookId}/secret-rotations"] = (c, o) => c.Project(Project).Webhooks.RotateSecretAsync(Id, options: o),
            ["POST /platform/projects/{projectId}/webhooks/{webhookId}/tests"] = (c, o) => c.Project(Project).Webhooks.TestAsync(Id, options: o),
            ["POST /platform/events/{eventId}/replays"] = (c, o) => c.Events.ReplayAsync(Id, new("w1"), o),
            ["POST /platform/projects/{projectId}/events/{eventId}/replays"] = (c, o) => c.Project(Project).Events.ReplayAsync(Id, new("w1"), o),
            ["POST /platform/webhook-deliveries/{deliveryId}/retry"] = (c, o) => c.WebhookDeliveries.RetryAsync(Id, o),
            ["POST /platform/projects/{projectId}/webhook-deliveries/{deliveryId}/retry"] = (c, o) => c.Project(Project).WebhookDeliveries.RetryAsync(Id, o),
            ["POST /platform/operations/{operationId}/cancel"] = (c, o) => c.Operations.CancelAsync(Id, o),
            ["POST /platform/projects/{projectId}/operations/{operationId}/cancel"] = (c, o) => c.Project(Project).Operations.CancelAsync(Id, o)
        };
        var expected = Required(Path.Combine(root, "contracts/openapi.messaging.json")).Concat(Required(Path.Combine(root, "contracts/openapi.platform.json"))).Order(StringComparer.Ordinal);
        ResourceTests.Equal(string.Join("\n", calls.Keys.Order(StringComparer.Ordinal)), string.Join("\n", expected));
        foreach (var (operation, call) in calls)
        {
            // A function invocation is never retried: its code may have run.
            var retried = !operation.EndsWith("/invocations", StringComparison.Ordinal); var failures = retried ? 1 : 0;
            var handler = new CaptureHandler(_ => failures-- > 0 ? CaptureHandler.Json("{}", HttpStatusCode.ServiceUnavailable) : CaptureHandler.Json("{\"data\":{}}"));
            using var client = new TeamClient(CampaignExistingTests.Key, new() { TransportHandler = handler });
            var parts = operation.Split(' ');
            await Ignore(call(client, null));
            ResourceTests.Equal(handler.Requests.Count, retried ? 2 : 1);
            foreach (var request in handler.Requests)
            {
                ResourceTests.Equal(request.Method, parts[0]); ResourceTests.True(Regex.IsMatch(request.Url.AbsolutePath, "^" + Regex.Replace(parts[1], @"\{[^}]+\}", "[^/]+") + "$"));
                ResourceTests.True(Guid.TryParse(request.Key, out _)); ResourceTests.Equal(request.Key, handler.Requests[0].Key);
            }
            handler.Requests.Clear(); await Ignore(call(client, new() { IdempotencyKey = "caller-key" })); ResourceTests.Equal(handler.Requests[0].Key, "caller-key");
        }
        Console.WriteLine($"PASS generated and caller keys for all {calls.Count} operations that require Idempotency-Key");
    }
    // The captured response is empty, so only the request matters.
    private static async Task Ignore(Task call) { try { await call; } catch (PolymorfaServerException) { } }
    private static IEnumerable<string> Required(string file)
    {
        using var spec = JsonDocument.Parse(File.ReadAllText(file)); var found = new List<string>();
        foreach (var path in spec.RootElement.GetProperty("paths").EnumerateObject())
            foreach (var operation in path.Value.EnumerateObject().Where(entry => entry.Name is "get" or "post" or "put" or "patch" or "delete"))
            {
                var parameters = new[] { path.Value, operation.Value }.SelectMany(value => value.TryGetProperty("parameters", out var list) ? list.EnumerateArray().ToArray() : []);
                if (parameters.Select(value => value.TryGetProperty("$ref", out var reference) ? spec.RootElement.GetProperty("components").GetProperty("parameters").GetProperty(reference.GetString()!.Split('/')[^1]) : value)
                    .Any(value => value.GetProperty("in").GetString() == "header" && value.GetProperty("name").GetString()!.Equals("idempotency-key", StringComparison.OrdinalIgnoreCase) && value.TryGetProperty("required", out var required) && required.GetBoolean()))
                    found.Add(operation.Name.ToUpperInvariant() + " " + path.Name);
            }
        return found;
    }
}
