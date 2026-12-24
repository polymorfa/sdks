using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Polymorfa.Sdk;

if (args.Contains("--business-account-modes-only")) { await BusinessAccountModeTests.RunAsync(); return 0; }
if (args.Contains("--connection-call-history-only")) { await ProjectPairingTests.ConnectionCallHistoryAsync(); return 0; }

if (args.Contains("--cloud-order-quantity-only")) { await CloudOrderQuantityTests.RunAsync(); return 0; }

if (args.Contains("--simultaneous-calls-only")) { await CallsTests.RunAsync(); return 0; }

if (args.Contains("--bansafe-only")) { await BanSafeTests.RunAsync(); Console.WriteLine("PASS BanSafe routes and Ban Credit waiver claims"); return 0; }

if (args.Contains("--official-round2-only")) { await OfficialRound2Tests.RunAsync(); return 0; }

await ConnectionContractsTests.RunAsync();
if (args.Contains("--connection-contracts-only")) return 0;
if (args.Contains("--connection-wire-only")) { await UsageTests.RunAsync(); await OnboardingTests.RunAsync(); await ConnectionTests.RunAsync(); return 0; }

OpaqueCredentialTests.Run();
await OpaqueCredentialTests.WireAsync();
if (args.Contains("--credential-opaque-only")) { Console.WriteLine("PASS opaque credential shapes"); return 0; }

if (args.Contains("--unledgered-retry-only")) { await UnledgeredRetryTests.RunAsync(); return 0; }
if (args.Contains("--stream-repairs-only")) { await StreamRepairTests.RunAsync(); return 0; }
if (args.Contains("--consumer-media-only")) { await ConsumerRepairTests.MediaAsync(); return 0; }
if (args.Contains("--consumer-calls-only")) { await ConsumerRepairTests.CallsAsync(); return 0; }
if (args.Contains("--consumer-cursor-only")) { await ConsumerRepairTests.CursorAsync(); return 0; }
if (args.Contains("--consumer-usage-only")) { await ConsumerRepairTests.UsageAsync(); return 0; }
if (args.Contains("--consumer-signal-connection-only")) { await ConsumerRepairTests.SignalConnectionAsync(); return 0; }
if (args.Contains("--consumer-signal-truncation-only")) { await ConsumerRepairTests.SignalTruncationAsync(); return 0; }
if (args.Contains("--consumer-signal-ack-only")) { await ConsumerRepairTests.SignalAckAsync(); return 0; }
if (args.Contains("--consumer-signal-deadline-only")) { await ConsumerRepairTests.SignalDeadlineAsync(); return 0; }
if (args.Contains("--signal-webhook-keys-only")) { SignalTests.WebhookKeys(); return 0; }
if (args.Contains("--signal-client-secrets-only")) { SignalTests.ClientSecrets(); return 0; }
if (args.Contains("--d1-secret-only")) { await StorageD1Tests.SecretBoundaryAsync(); return 0; }

if (args.Contains("--descriptor-storage-only")) { await DescriptorStorageTests.RunAsync(); return 0; }

if (args.Contains("--strict-history-only")) { await StrictHistoryTests.RunAsync(); return 0; }

if (args.Contains("--history41-only")) { DirectHistory41Tests.Run(); return 0; }

if (args.Contains("--url41-only")) { await TrackedUrl41Tests.RunAsync(); return 0; }

if (args.Contains("--adoption41-only")) { await CampaignExistingTests.RunAsync(); await TrackedUrl41Tests.RunAsync(); await Configuration41Tests.RunAsync(); await Analytics41Tests.RunAsync(); await NineSeams41Tests.RunAsync(); await NineBoundary41Tests.RunAsync(); DirectHistory41Tests.Run(); await Media41Tests.RunAsync(); Console.WriteLine($"PASS adoption41 total {CampaignExistingTests.Checks} assertions"); return 0; }

if (args.Contains("--campaign-existing-only")) { await CampaignExistingTests.RunAsync(); return 0; }
if (args.Contains("--segments-drip-only")) { await CampaignSegmentsDripTests.RunAsync(); return 0; }

if (args.Contains("--campaign-types-only")) { await CampaignContractTypeTests.RunAsync(); return 0; }
if (args.Contains("--campaign-import-only")) { await CampaignContractTests.LargeImportAsync(); return 0; }
if (args.Contains("--campaign-contract-only")) { await CampaignContractTests.RunAsync(); return 0; }

if (args.Contains("--idempotency-only")) { await IdempotencyHeaderTests.RunAsync(); return 0; }

var directory = new DirectoryInfo(AppContext.BaseDirectory);
while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "contracts/fixtures/connections/behavior.json"))) directory = directory.Parent;
var root = directory?.FullName ?? throw new Exception("SDK repository root not found.");
if (args.Contains("--aspnet-example-only")) { await AspNetExampleTests.RunAsync(root); return 0; }
using var fixtures = JsonDocument.Parse(File.ReadAllText(Path.Combine(root, "contracts/fixtures/connections/behavior.json")));
// Run every group before failing, so one run reports every broken group.
// "--group Name" runs only the named groups.
var failures = new List<string>();
var only = args.Select((value, index) => (value, index)).Where(x => x.index > 0 && args[x.index - 1] == "--group").Select(x => x.value).ToHashSet();
async Task Group(string name, Func<Task> run)
{
    if (only.Count > 0 && !only.Contains(name)) return;
    try { await run(); }
    catch (Exception error) { failures.Add(name); Console.Error.WriteLine($"FAIL {name}: {error}"); }
}
var start = new ProcessStartInfo(Environment.GetEnvironmentVariable("SDK_NODE") ?? "node") { WorkingDirectory = root, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
start.ArgumentList.Add("scripts/sdk-fixture-server.mjs"); start.ArgumentList.Add("--port"); start.ArgumentList.Add("0");
using var server = Process.Start(start) ?? throw new Exception("Cannot start fixture server.");
try
{
    using var ready = JsonDocument.Parse(await server.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(10)) ?? throw new Exception("Fixture server exited."));
    var baseUrl = new Uri(ready.RootElement.GetProperty("url").GetString()!);
    var key = fixtures.RootElement.GetProperty("teamCredential").GetString()!;
    using var control = new HttpClient();
    var count = 0;
    foreach (var scenario in fixtures.RootElement.GetProperty("scenarios").EnumerateArray())
    {
        var id = scenario.GetProperty("id").GetString()!;
        var expected = scenario.GetProperty("request"); var outcome = scenario.GetProperty("outcome");
        using var client = new MessagingClient(Credential.TeamApiKey(key), new ClientOptions { BaseUrl = baseUrl });
        using var cancellation = new CancellationTokenSource();
        if (outcome.TryGetProperty("cancelAfterMs", out var cancel)) cancellation.CancelAfter(cancel.GetInt32());
        var options = new RequestOptions
        {
            Headers = new Dictionary<string, string> { ["x-polymorfa-fixture"] = id },
            IdempotencyKey = expected.GetProperty("headers").TryGetProperty("idempotency-key", out var idem) ? idem.GetString() : null,
            ApiVersion = expected.GetProperty("headers").GetProperty("polymorfa-version").GetString(),
            MaxNetworkRetries = outcome.TryGetProperty("maxNetworkRetries", out var retries) ? retries.GetInt32() : null,
            Timeout = outcome.TryGetProperty("timeoutMs", out var timeout) ? TimeSpan.FromMilliseconds(timeout.GetInt32()) : null,
            CancellationToken = cancellation.Token
        };
        PolymorfaException? failure = null;
        ResponseMetadata? metadata = null;
        try
        {
            if (id == "connections-list")
            {
                var response = await client.Connections.ListAsync(options); metadata = response.Metadata;
                Equal(response.Data.Data[0].Name, "support", id);
            }
            else if (id == "message-send")
            {
                var response = await client.Messages.SendAsync("support", new(new(PhoneNumber: "+15551234567"), new TextContent("Hello")), options); metadata = response.Metadata;
                Equal(response.Data.Data.Id, "msg_fixture", id); Equal(response.Data.Data.WhatsAppIds.LinkedDevices, "provider_fixture", id);
            }
            else
            {
                var query = new List<KeyValuePair<string, string>>();
                if (expected.TryGetProperty("query", out var queryJson))
                    foreach (var property in queryJson.EnumerateObject())
                        if (property.Value.ValueKind == JsonValueKind.Array) foreach (var value in property.Value.EnumerateArray()) query.Add(new(property.Name, value.GetString()!));
                        else query.Add(new(property.Name, property.Value.GetString()!));
                var response = await client.RawAsync<JsonElement>(new(expected.GetProperty("method").GetString()!), expected.GetProperty("path").GetString()!, expected.TryGetProperty("body", out var body) ? body : null, options, query);
                metadata = response.Metadata;
            }
        }
        catch (PolymorfaException error) { failure = error; metadata = error.Metadata; }
        var errorKind = outcome.TryGetProperty("error", out var kind) ? kind.GetString() : null;
        Equal(failure is null ? null : Kind(failure), errorKind, id);
        if (outcome.TryGetProperty("operationId", out var operationId)) Equal(metadata?.OperationId, operationId.GetString(), id);
        if (outcome.TryGetProperty("code", out var code)) Equal(failure?.Code, code.GetString(), id);
        if (outcome.TryGetProperty("requestId", out var requestId)) Equal(failure?.RequestId, requestId.GetString(), id);
        if (outcome.TryGetProperty("metadataRequestId", out var metadataId)) Equal(metadata?.RequestId, metadataId.GetString(), id);
        if (metadata is not null) Equal(metadata.Attempts, outcome.GetProperty("attempts").GetInt32(), id);
        using var state = JsonDocument.Parse(await control.GetStringAsync(new Uri(baseUrl, $"/__fixtures/{id}/state")));
        Equal(state.RootElement.GetProperty("attempts").GetInt32(), outcome.GetProperty("attempts").GetInt32(), id);
        Equal(state.RootElement.GetProperty("mismatches").GetArrayLength(), 0, id);
        Console.WriteLine($"PASS HTTP {id}"); count++;
    }
    foreach (var fixture in fixtures.RootElement.GetProperty("webhooks").EnumerateArray())
    {
        var id = fixture.GetProperty("id").GetString()!; var body = Encoding.UTF8.GetBytes(fixture.GetProperty("body").GetString()!); var signature = fixture.GetProperty("signature").GetString()!; var secret = fixture.GetProperty("secret").GetString()!;
        var valid = true;
        try
        {
            var parsed = fixture.GetProperty("protocol").GetString() == "native" ? Webhooks.ConstructEvent(body, signature, secret) : Webhooks.ConstructLocalEvent(body, signature, secret, fixture.GetProperty("nowUnixSeconds").GetInt64(), fixture.GetProperty("toleranceSeconds").GetInt64());
            if (parsed is not UnknownWebhookEvent || parsed.Envelope.Payload.GetProperty("capability").GetInt32() != 42) throw new Exception("Unknown payload was lost.");
        }
        catch (WebhookSignatureException) { valid = false; }
        Equal(valid, fixture.GetProperty("valid").GetBoolean(), id); Console.WriteLine($"PASS webhook {id}"); count++;
    }
    foreach (var fixture in fixtures.RootElement.GetProperty("configuration").EnumerateArray())
    {
        var id = fixture.GetProperty("id").GetString()!; var valid = true;
        try
        {
            var value = fixture.GetProperty("credential").GetString()!;
            var credential = fixture.GetProperty("credentialType").GetString() switch { "projectToken" => Credential.ProjectToken(value), "clientToken" => Credential.ClientToken(value), _ => Credential.TeamApiKey(value) };
            var options = new ClientOptions { BaseUrl = fixture.TryGetProperty("baseUrl", out var url) ? new(url.GetString()!) : baseUrl, MaxNetworkRetries = fixture.TryGetProperty("maxNetworkRetries", out var retries) ? retries.GetInt32() : 2, Timeout = fixture.TryGetProperty("timeoutMs", out var timeout) ? TimeSpan.FromMilliseconds(timeout.GetInt32()) : TimeSpan.FromSeconds(30) };
            using IDisposable client = fixture.GetProperty("client").GetString() == "messaging" ? new MessagingClient(credential, options) : credential.Kind == CredentialKind.ProjectToken ? new ProjectClient(credential, fixture.TryGetProperty("projectId", out var project) ? project.GetString()! : "", options) : new TeamClient(credential, options);
            if (credential.ToString().Contains(value)) throw new Exception("Credential string leaked.");
        }
        catch (PolymorfaConfigurationException) { valid = false; }
        Equal(valid, fixture.GetProperty("valid").GetBoolean(), id); Console.WriteLine($"PASS configuration {id}"); count++;
    }
    ResourceTests.True(PolymorfaErrorCodes.IsKnown("voice_unavailable"));
    ResourceTests.True(PolymorfaErrorCodes.IsKnown("idempotency_replay_unavailable"));
    ResourceTests.True(!PolymorfaErrorCodes.IsKnown("future_error"));
    await Group("WebhookTests", () => { WebhookTests.Run(); return Task.CompletedTask; });
    await Group("RoutingTests", () => RoutingTests.RunAsync(root));
    await Group("TestingTests", () => TestingTests.RunAsync());
    await Group("StickerTests", () => StickerTests.RunAsync());
    await Group("QuickLinkTests", () => QuickLinkTests.RunAsync());
    await Group("FeatureTermsTests", () => FeatureTermsTests.RunAsync());
    await Group("ProjectDeleteTests", () => ProjectDeleteTests.RunAsync());
    await Group("RequiredIdempotencyTests", () => RequiredIdempotencyTests.RunAsync(root));
    await Group("SystemTests", () => SystemTests.RunAsync());
    await Group("MediaTests", () => MediaTests.RunAsync(root));
    await Group("MediaFileTests", () => MediaFileTests.RunAsync(root));
    await Group("MediaStreamTests", () => MediaStreamTests.RunAsync(root));
    await Group("ResourceTests", () => ResourceTests.RunAsync());
    await Group("AccountTests", () => AccountTests.RunAsync());
    await Group("UsernameTests", () => UsernameTests.RunAsync());
    await Group("UsageTests", () => UsageTests.RunAsync());
    await Group("BanSafeTests", () => BanSafeTests.RunAsync());
    await Group("RawPaginationTests", () => RawPaginationTests.RunAsync());
    await Group("ConsumerRepairTests", () => ConsumerRepairTests.RunAsync());
    await Group("ConstrainedTypeTests", () => ConstrainedTypeTests.RunAsync());
    await Group("VoiceStreamingTests", () => VoiceStreamingTests.RunAsync());
    await Group("VoiceTests", () => VoiceTests.RunAsync());
    await Group("FunctionTests", () => FunctionTests.RunAsync());
    await Group("MessageContentTests", () => MessageContentTests.RunAsync());
    await Group("OfficialGroupTests", () => OfficialGroupTests.RunAsync());
    await Group("TemplateTests", () => TemplateTests.RunAsync());
    await Group("OnboardingTests", () => OnboardingTests.RunAsync());
    await Group("BusinessAccountModeTests", () => BusinessAccountModeTests.RunAsync());
    await Group("AudienceSettingsTests", () => AudienceSettingsTests.RunAsync());
    await Group("CampaignTests", () => CampaignTests.RunAsync());
    await Group("CampaignExistingTests", () => CampaignExistingTests.RunAsync());
    await Group("CampaignSegmentsDripTests", () => CampaignSegmentsDripTests.RunAsync());
    await Group("TrackedUrl41Tests", () => TrackedUrl41Tests.RunAsync());
    await Group("Configuration41Tests", () => Configuration41Tests.RunAsync());
    await Group("Analytics41Tests", () => Analytics41Tests.RunAsync());
    await Group("NineSeams41Tests", () => NineSeams41Tests.RunAsync());
    await Group("NineBoundary41Tests", () => NineBoundary41Tests.RunAsync());
    await Group("DirectHistory41Tests", () => { DirectHistory41Tests.Run(); return Task.CompletedTask; });
    await Group("Media41Tests", () => Media41Tests.RunAsync());
    Console.WriteLine($"PASS adoption41 total {CampaignExistingTests.Checks} assertions");
    await Group("IdempotencyHeaderTests", () => IdempotencyHeaderTests.RunAsync());
    await Group("CampaignContractTests", () => CampaignContractTests.RunAsync());
    await Group("CampaignContractTypeTests", () => CampaignContractTypeTests.RunAsync());
    await Group("ProjectPairingTests", () => ProjectPairingTests.RunAsync());
    await Group("CallAnalyticsTests", () => CallAnalyticsTests.RunAsync());
    await Group("GraphTests", () => GraphTests.RunAsync());
    await Group("CallsSocketTests", () => CallsSocketTests.RunAsync());
    await Group("CallsProxyTests", () => CallsProxyTests.RunAsync());
    await Group("RequestLogTests", () => RequestLogTests.RunAsync());
    await Group("AspNetExampleTests", () => AspNetExampleTests.RunAsync(root));
    await Group("CallsClientTests", () => CallsClientTests.RunAsync());
    await Group("MessagingUtilityTests", () => MessagingUtilityTests.RunAsync());
    await Group("MediaApiTests", () => MediaApiTests.RunAsync());
    await Group("BusinessTests", () => BusinessTests.RunAsync());
    await Group("ChannelCloudTests", () => ChannelCloudTests.RunAsync());
    await Group("CallsTests", () => CallsTests.RunAsync());
    await Group("BillingTests", () => BillingTests.RunAsync());
    await Group("CustomerTests", () => CustomerTests.RunAsync());
    await Group("PlatformWebhookTests", () => PlatformWebhookTests.RunAsync());
    await Group("CallConsentTests", () => CallConsentTests.RunAsync());
    await Group("ConnectionTests", () => ConnectionTests.RunAsync());
    await Group("ProjectSettingsTests", () => ProjectSettingsTests.RunAsync());
    await Group("FlowTests", () => FlowTests.RunAsync());
    await Group("SipTests", () => SipTests.RunAsync());
    await Group("EventsTests", () => EventsTests.RunAsync());
    await Group("StreamRepairTests", () => StreamRepairTests.RunAsync());
    await Group("OperationsTests", () => OperationsTests.RunAsync());
    await Group("ReviewRegressionTests", () => ReviewRegressionTests.RunAsync());
    await Group("SignalTests", () => SignalTests.RunAsync());
    await Group("MediaEncryptionTests", () => MediaEncryptionTests.RunAsync(root));
    await Group("CustomerDataTests", () => CustomerDataTests.RunAsync(root));
    await Group("StrictHistoryTests", () => StrictHistoryTests.RunAsync());
    await Group("DescriptorStorageTests", () => DescriptorStorageTests.RunAsync());
    await Group("StorageCoreTests", () => StorageCoreTests.RunAsync());
    await Group("CustomUploadTransportTests", () => CustomUploadTransportTests.RunAsync());
    Console.WriteLine($"Passed {count} shared behavior cases and media integrity tests.");
}
finally { if (!server.HasExited) server.Kill(entireProcessTree: true); await server.WaitForExitAsync(); }
static void Equal<T>(T actual, T expected, string name) { if (!EqualityComparer<T>.Default.Equals(actual, expected)) throw new Exception($"{name}: expected {expected}, received {actual}"); }
static string Kind(PolymorfaException error) => error switch
{
    PolymorfaValidationException => "validation",
    PolymorfaAuthenticationException => "authentication",
    PolymorfaAuthorizationException => "authorization",
    PolymorfaPaymentRequiredException => "payment_required",
    PolymorfaNotFoundException => "not_found",
    PolymorfaConflictException => "conflict",
    PolymorfaRateLimitException => "rate_limit",
    PolymorfaServerException => "server",
    PolymorfaTimeoutException => "timeout",
    PolymorfaConnectionException => "connection",
    PolymorfaCancelledException => "cancelled",
    _ => throw new Exception($"Unmapped error {error.GetType().Name}")
};

await Group("StorageD1Tests", () => StorageD1Tests.RunAsync());

await Group("UnledgeredRetryTests", () => UnledgeredRetryTests.RunAsync());

await Group("OfficialRound2Tests", () => OfficialRound2Tests.RunAsync());

await Group("CloudOrderQuantityTests", () => CloudOrderQuantityTests.RunAsync());

await Group("CampaignWebhookMetadataTests", () => { CampaignWebhookMetadataTests.Run(); return Task.CompletedTask; });

await Group("PasskeyTests", () => PasskeyTests.RunAsync());

if (failures.Count > 0) { Console.Error.WriteLine($"FAILED {failures.Count} groups: {string.Join(", ", failures)}"); return 1; }
return 0;
