using System.Text.Json;

namespace Polymorfa.Sdk;

/// <summary><c>Method</c> is linked_device, cloud_api or hybrid, and <c>Tier</c> standard or pro. <c>Actions</c> names the Testing calls this Connection accepts.</summary>
public sealed record TestingConnection(string Connection, string Method, string Tier, IReadOnlyList<string> Actions);
public sealed record TestingHistoryMessage(string Id, string SenderPhone, string Text, long Timestamp, bool FromMe);
public sealed record CreateTestingHistoryFixtureRequest(IReadOnlyList<TestingHistoryMessage> Messages);
public sealed record TestingHistoryFixtureCreated(string FixtureId);
/// <summary>Each fixture accepts only the fields <see cref="Testing.ListEventFixturesAsync"/> reports for it.</summary>
public sealed record TestEventOverrides(string? Text = null, string? From = null, string? PushName = null, string? MediaType = null, string? Caption = null, string? AckStatus = null, string? MessageId = null, string? FailureReason = null, bool? Video = null, int? DurationSeconds = null, string? CallEndReason = null, bool? RestrictionActive = null, string? Status = null, string? StatusReason = null, string? TemplateName = null, string? TemplateStatus = null, string? Reason = null);
/// <summary><c>FromConnection</c> sends a message.received event as a simulated message from another Test Connection in the project.</summary>
public sealed record TriggerTestEventRequest(string Event, TestEventOverrides? Overrides = null, string? FromConnection = null);
public sealed record TriggerTestEventResponse(string Event, string Connection, string Delivery, string? EventId, string Source);
public sealed record TestEventFixtureInfo(string Name, string Description, IReadOnlyList<string> Overrides);
public sealed record TestEventFixtures(IReadOnlyList<TestEventFixtureInfo> Fixtures);
public sealed record TestingPhoneDevice(int DeviceId);
public sealed record TestingPhone(string Connection, string Phone, bool Online, IReadOnlyList<TestingPhoneDevice> Devices);
public sealed record SendTestingPhoneMessageRequest(string To, string Text);
public sealed record SendTestingPhoneMessageResponse(string Connection, string To, string? MessageId);
public sealed record UnlinkTestingPhoneDeviceResponse(string Connection, int DeviceId, bool Unlinked);
public sealed record TestingAccountModeRequest(TestingAccountType AccountType, TestingPrimaryPlatform? PrimaryPlatform = null);
public sealed record TestingAccountMode(string Connection, TestingAccountType AccountType, TestingPrimaryPlatform? PrimaryPlatform, bool Changed, IReadOnlyList<int> UnlinkedDevices);
public sealed record TestingCloudErrorCode(int Code);
public sealed record TestingCloudError(int Code, string Title);
/// <summary><c>Outcome</c> is hold or fail.</summary>
public sealed record TestingCloudDeliveryOverride(string OverrideId, string To, string Outcome, string ExpiresAt, TestingCloudErrorCode? Error = null);
public sealed record TestingCloudOutboundMessage(string MessageId, string To, string Type, string Status, string HandledBy, string CreatedAt, string UpdatedAt, string? Text = null, string? OverrideId = null, TestingCloudError? Error = null);
/// <summary>A message in either direction. Inbound messages have <c>From</c>; outbound messages have <c>To</c>.</summary>
public sealed record TestingCloudMessage(string Direction, string MessageId, string Type, string Status, string HandledBy, string CreatedAt, string UpdatedAt, string? From = null, string? To = null, string? Text = null, string? OverrideId = null, TestingCloudError? Error = null);
/// <summary>The simulated Cloud API side of a Test Connection. <c>FailureCodes</c> lists the Meta errors it can return.</summary>
public sealed record TestingCloud(string Connection, string BusinessNumber, string Method, IReadOnlyList<TestingCloudDeliveryOverride> Overrides, IReadOnlyList<TestingCloudOutboundMessage> Messages, IReadOnlyList<TestingCloudError>? FailureCodes = null);
public sealed record TestingCloudPage<T>(IReadOnlyList<T> Data, string? NextCursor);
/// <summary><c>After</c> is <c>NextCursor</c> from the previous page. <c>Limit</c> is 1 to 100.</summary>
public sealed record TestingCloudPageParameters(string? After = null, int? Limit = null);
/// <summary><c>Customer</c> keeps only messages with that number, in E.164 format.</summary>
public sealed record TestingCloudMessagesParameters(string? After = null, int? Limit = null, string? Customer = null);
public sealed record TestingCloudInboundContent(string Text) { public string Type => "text"; }
public sealed record TestingCloudInboundRequest(string From, TestingCloudInboundContent Message);
public sealed record TestingCloudInbound(string MessageId, string AcceptedAt);
/// <summary><c>hold</c> keeps messages at sent; <c>fail</c> rejects them with <c>Error</c>. <c>ExpiresInSeconds</c> is 1 to 3600.</summary>
public sealed record TestingCloudDeliveryOverrideRequest(string To, string Outcome, TestingCloudErrorCode? Error = null, int? ExpiresInSeconds = null);
/// <summary><c>Status</c> is delivered, read or failed.</summary>
public sealed record TestingCloudStatusRequest(string Status, TestingCloudErrorCode? Error = null);

/// <summary>Controls for Test Connections. Every call names the project; a real Connection returns <c>resource_not_found</c>.</summary>
public sealed class Testing : Resource
{
    internal Testing(HttpTransport http) : base(http) { }
    private static string Path(string projectId) => "/messaging/testing/projects/" + E(projectId);
    private static string Path(string projectId, string connection) => Path(projectId) + "/connections/" + E(connection);
    private static string Phone(string projectId, string connection) => Path(projectId, connection) + "/phone";
    private static string Cloud(string projectId, string connection) => Path(projectId, connection) + "/cloud";
    private static string Outbound(string projectId, string connection, string messageId) => Cloud(projectId, connection) + "/outbound/" + E(messageId);
    private async Task<ApiResponse<T>> Request<T>(HttpMethod method, string path, object? body, RequestOptions? options, object? query = null)
    {
        Http.Credential.RequireServer();
        var response = await Http.RequestAsync<JsonElement>(method, path, body, options, Query(query)).ConfigureAwait(false);
        return ExistingContractCodec.Decode<T>(response, status: response.Metadata.Status);
    }
    /// <summary>Reads a Test Connection's method, tier and the calls it accepts.</summary>
    public Task<ApiResponse<TestingConnection>> GetConnectionAsync(string projectId, string connection, RequestOptions? options = null) => Request<TestingConnection>(HttpMethod.Get, Path(projectId, connection), null, options);
    /// <summary>Reads the simulated phone: whether it is online and its companions.</summary>
    public Task<ApiResponse<TestingPhone>> GetPhoneAsync(string projectId, string connection, RequestOptions? options = null) => Request<TestingPhone>(HttpMethod.Get, Phone(projectId, connection), null, options);
    /// <summary>Sends a text message from the simulated phone to another connected Test Connection in the project.</summary>
    public Task<ApiResponse<SendTestingPhoneMessageResponse>> SendPhoneMessageAsync(string projectId, string connection, SendTestingPhoneMessageRequest body, RequestOptions? options = null) => Request<SendTestingPhoneMessageResponse>(HttpMethod.Post, Phone(projectId, connection) + "/messages", body, options);
    /// <summary>Unlinks a companion, as a person would from Linked devices. The phone itself (device 0) cannot be unlinked.</summary>
    public Task<ApiResponse<UnlinkTestingPhoneDeviceResponse>> UnlinkPhoneDeviceAsync(string projectId, string connection, int deviceId, RequestOptions? options = null)
    {
        if (deviceId is < 1 or > 99) throw new PolymorfaValidationException("deviceId must be a companion device ID from 1 to 99.", "invalid_parameter");
        return Request<UnlinkTestingPhoneDeviceResponse>(HttpMethod.Post, $"{Phone(projectId, connection)}/devices/{deviceId}/unlink", null, options);
    }
    /// <summary>Changes a Test Connection's mode. A change unlinks every companion.</summary>
    public Task<ApiResponse<TestingAccountMode>> SetAccountModeAsync(string projectId, string connection, TestingAccountModeRequest body, RequestOptions? options = null)
    {
        BusinessAccountModeValidation.Fields(body.AccountType, body.PrimaryPlatform);
        return Request<TestingAccountMode>(HttpMethod.Put, Phone(projectId, connection) + "/account-mode", body, options);
    }
    /// <summary>Reads the simulated Cloud API: recent messages and delivery overrides.</summary>
    public Task<ApiResponse<TestingCloud>> GetCloudAsync(string projectId, string connection, RequestOptions? options = null) => Request<TestingCloud>(HttpMethod.Get, Cloud(projectId, connection), null, options);
    /// <summary>Lists messages in both directions.</summary>
    public Task<ApiResponse<TestingCloudPage<TestingCloudMessage>>> ListCloudMessagesAsync(string projectId, string connection, TestingCloudMessagesParameters? parameters = null, RequestOptions? options = null) => Request<TestingCloudPage<TestingCloudMessage>>(HttpMethod.Get, Cloud(projectId, connection) + "/messages", null, options, parameters);
    /// <summary>Lists messages the Test Connection sent.</summary>
    public Task<ApiResponse<TestingCloudPage<TestingCloudOutboundMessage>>> ListCloudOutboundAsync(string projectId, string connection, TestingCloudPageParameters? parameters = null, RequestOptions? options = null) => Request<TestingCloudPage<TestingCloudOutboundMessage>>(HttpMethod.Get, Cloud(projectId, connection) + "/outbound", null, options, parameters);
    public Task<ApiResponse<TestingCloudOutboundMessage>> GetCloudOutboundAsync(string projectId, string connection, string messageId, RequestOptions? options = null) => Request<TestingCloudOutboundMessage>(HttpMethod.Get, Outbound(projectId, connection, messageId), null, options);
    /// <summary>Moves a message forward to delivered or read, or a held one to failed.</summary>
    public Task<ApiResponse<TestingCloudOutboundMessage>> SetCloudOutboundStatusAsync(string projectId, string connection, string messageId, TestingCloudStatusRequest body, RequestOptions? options = null) => Request<TestingCloudOutboundMessage>(HttpMethod.Post, Outbound(projectId, connection, messageId) + "/status", body, options);
    /// <summary>Sends a message from a simulated customer to the Test Connection.</summary>
    public Task<ApiResponse<TestingCloudInbound>> SendCloudInboundAsync(string projectId, string connection, TestingCloudInboundRequest body, RequestOptions? options = null) => Request<TestingCloudInbound>(HttpMethod.Post, Cloud(projectId, connection) + "/inbound", body, options);
    /// <summary>Holds or fails future messages to one number.</summary>
    public Task<ApiResponse<TestingCloudDeliveryOverride>> CreateCloudDeliveryOverrideAsync(string projectId, string connection, TestingCloudDeliveryOverrideRequest body, RequestOptions? options = null) => Request<TestingCloudDeliveryOverride>(HttpMethod.Post, Cloud(projectId, connection) + "/delivery-overrides", body, options);
    /// <summary>Removes an override. The API returns no body, so only the response metadata is returned.</summary>
    public async Task<ResponseMetadata> DeleteCloudDeliveryOverrideAsync(string projectId, string connection, string overrideId, RequestOptions? options = null)
    {
        Http.Credential.RequireServer();
        return (await Http.RequestAsync<object?>(HttpMethod.Delete, Cloud(projectId, connection) + "/delivery-overrides/" + E(overrideId), null, options).ConfigureAwait(false)).Metadata;
    }
    /// <summary>Fires a named, signed test event. Set <see cref="RequestOptions.IdempotencyKey"/> to make retries safe.</summary>
    public Task<ApiResponse<TriggerTestEventResponse>> TriggerEventAsync(string projectId, string connection, TriggerTestEventRequest body, RequestOptions? options = null) => Request<TriggerTestEventResponse>(HttpMethod.Post, Path(projectId, connection) + "/events", body, options);
    /// <summary>Lists test-event fixtures and the overrides each accepts.</summary>
    public Task<ApiResponse<TestEventFixtures>> ListEventFixturesAsync(string projectId, RequestOptions? options = null) => Request<TestEventFixtures>(HttpMethod.Get, Path(projectId) + "/scenarios/event-fixtures", null, options);
    /// <summary>Creates a history that a new Test Connection delivers when it pairs.</summary>
    public Task<ApiResponse<TestingHistoryFixtureCreated>> CreateHistoryFixtureAsync(string projectId, CreateTestingHistoryFixtureRequest body, RequestOptions? options = null) => Request<TestingHistoryFixtureCreated>(HttpMethod.Post, Path(projectId) + "/scenarios/history-fixtures", body, options);
}
