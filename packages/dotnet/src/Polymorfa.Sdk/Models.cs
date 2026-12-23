using System.Text.Json;
using System.Text.Json.Serialization;

namespace Polymorfa.Sdk;

public sealed record DataEnvelope<T>([property: JsonRequired] T Data);
public sealed record SuccessEnvelope<T>(bool Success, T Data);
public sealed record SuccessResponse(bool Success, string? Message);
/// <summary><c>Immediate</c> is true when the change already took effect.</summary>
public sealed record OperationAccepted(bool Success, string Message, bool? Immediate = null);
public sealed record StatusResult(string Status);
public sealed record Connection(string ConnectionId, string Name, string? ExternalId, string TenantId, ConnectionType Type, ConnectionMethod Method, bool TestMode, string Status, string? StatusReason, ConnectionConfigurationView? Configuration, NewChatCapping? NewChatCapping, string CreatedAt, string UpdatedAt, SignalCustodyMode? SignalMode = null, string? PhoneNumberId = null, ConnectionInspector? Inspector = null);
public sealed record ConnectionInspector(InspectorClaim Claim);
/// <summary>Whether a Polymorfa Inspector user has claimed the Connection.</summary>
public sealed record InspectorClaim(bool Claimed, string? ClaimedAt);
/// <summary>Who claimed the Connection. <c>Kind</c> is unclaimed or claimed-elsewhere; the other fields are set only when claimed.</summary>
public sealed record ConnectionClaim(string Kind, string? DisplayName = null, string? AvatarUrl = null, string? AvatarSeed = null, long? ClaimedAt = null);
public sealed record ConnectionCustomer(string Id, string? Name, bool IsDefault);
public sealed record NewChatCapping(bool? Enabled, bool Pacing, string? Status, bool Capped, long? Limit, long? Used, long? Remaining, string? CycleStartsAt, string? ResetsAt, string ObservedAt);
/// <summary><c>HomeRegion</c> is the Messaging region where the Connection runs: <c>eu</c> or <c>br</c>. It is null until the Connection is placed.</summary>
public sealed record PlatformConnection([property: JsonPropertyName("_id")] string Id, [property: JsonPropertyName("_creationTime")] long CreationTime, string ProjectId, string ConnectionId, string? Name, string? Phone, string? Platform, bool IsBusiness, bool TestMode, string? TierOverride, string Status, string? StatusReason, long MessageCount, long? LastActiveAt, long? PaidUntil, ConnectionCustomer? Customer, ConnectionClaim Claim, ConnectionInspector Inspector, string? HomeRegion = null);
public sealed record ConnectionStartResult(bool Starting, string ConnectionId);
public sealed record ConnectionStopResult(bool Stopping, string ConnectionId);
public sealed record ConnectionRemoveResult(bool Removed, string ConnectionId, bool? Deleting = null, bool? Immediate = null, string? OperationId = null);
public sealed record PairCodeRequest(string Phone);
public sealed record PairCode(string Code);
public sealed record QrCode(string? Qr, string? Event);
public sealed record WhatsAppAccount(string? Id, string? Bsuid, string? Username, string? PhoneNumber, string PushName, string? BusinessName, string? PhonePlatform, string? AccountType, string? ProfilePicUrl);

/// <summary>
/// Who receives a message. <c>Username</c> on its own selects the person who has it now, on Linked Devices Connections.
/// Beside <c>Id</c>, <c>PhoneNumber</c> or <c>Bsuid</c> it is informational. A username can change owner: store the <c>Id</c> from the response.
/// </summary>
/// <param name="UsernameKey">Key that protects the username: 4 digits, or 6 uppercase letters and digits.</param>
public sealed record ConversationReference(string? Id = null, string? PhoneNumber = null, string? Bsuid = null, string? Username = null, string? ParentBsuid = null, string? UsernameKey = null)
{
    public override string ToString() => $"ConversationReference {{ Id = {Id}, PhoneNumber = {PhoneNumber}, Bsuid = {Bsuid}, Username = {Username}, ParentBsuid = {ParentBsuid}, UsernameKey = {(UsernameKey is null ? "" : "redacted")} }}";
}
public sealed record QuotedMessage(string Id, string? Type = null, string? Text = null);
public sealed record SendMessageRequest(ConversationReference Conversation, MessageContent Content, string? Transport = null, bool? IsForwarded = null, IReadOnlyList<string>? Mentions = null, QuotedMessage? QuotedMessage = null);
public abstract record MessageContent;
public sealed record TextContent(string Text) : MessageContent;
public sealed record ImageContent(ImageMediaContent Image) : MessageContent;
public sealed record VideoContent(VideoMediaContent Video) : MessageContent;
public sealed record FileContent(FileMediaContent File) : MessageContent;
public sealed record VoiceContent(VoiceMediaContent Voice) : MessageContent;
public sealed record PollContent(PollMessage Poll) : MessageContent;
public sealed record LocationContent(LocationMessage Location) : MessageContent;
public sealed record ContactContent(ContactMessage Contact) : MessageContent;
/// <summary>Set exactly one of <c>Url</c>, <c>Base64</c> and <c>Descriptor</c>. <c>Quality</c> is standard or hd.</summary>
public sealed record ImageMediaContent(string? Url = null, string? Base64 = null, string? MimeType = null, string? Caption = null, string? Quality = null, WhatsAppMediaSendDescriptor? Descriptor = null);
/// <summary>Set exactly one of <c>Url</c>, <c>Base64</c> and <c>Descriptor</c>. <c>Thumbnail</c> is a Base64 JPEG of at most 16 KiB.</summary>
public sealed record VideoMediaContent(string? Url = null, string? Base64 = null, string? MimeType = null, string? Caption = null, string? Thumbnail = null, WhatsAppMediaSendDescriptor? Descriptor = null);
/// <summary>Set exactly one of <c>Url</c>, <c>Base64</c> and <c>Descriptor</c>. <c>Thumbnail</c> is a Base64 JPEG of at most 16 KiB.</summary>
public sealed record FileMediaContent(string? Url = null, string? Base64 = null, string? MimeType = null, string? Caption = null, string? Filename = null, string? Thumbnail = null, WhatsAppMediaSendDescriptor? Descriptor = null);
/// <summary>Set exactly one of <c>Url</c>, <c>Base64</c> and <c>Descriptor</c>. <c>Ptt</c> false sends an audio file instead of a voice note.</summary>
public sealed record VoiceMediaContent(string? Url = null, string? Base64 = null, string? MimeType = null, string? Caption = null, bool? Ptt = null, WhatsAppMediaSendDescriptor? Descriptor = null);
public sealed record PollMessage(string Title, IReadOnlyList<string> Options, bool? MultiSelect = null);
public sealed record LocationMessage(double Lat, double Long, string? Address = null);
public sealed record ContactMessage(string Vcard);
public sealed record WhatsAppMessageIds([property: JsonPropertyName("linked_devices")] string? LinkedDevices, [property: JsonPropertyName("official_api")] string? OfficialApi);
public sealed record MessageReceipt(string Id, [property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds, ConversationReference Conversation, string Timestamp, string Status, string? Transport = null, string? RoutingReason = null, string? OperationId = null, [property: JsonPropertyName("whatsapp_id")] string? WhatsAppId = null);
public sealed record MessageResponse(string Id, [property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds, ConversationReference Conversation, string Timestamp, string Status, string Type, MessageContent Content, string? MediaId = null, string? Transport = null, string? RoutingReason = null, string? OperationId = null, [property: JsonPropertyName("whatsapp_id")] string? WhatsAppId = null)
{
    /// <summary>Id of the second message when an HD image was sent as two messages.</summary>
    public string? HdMessageId { get; init; }
}
public sealed record SeenRequest(ConversationReference Conversation, string Id);
public sealed record TypingRequest(ConversationReference Conversation, string State, string? Id = null);
public sealed record ReactRequest(ConversationReference Conversation, string Id, string Reaction, string? Transport = null);
public sealed record StarRequest(ConversationReference Conversation, string Id, bool Star);
public sealed record MessageOperation(string OperationId, string Status, string? Transport, string? RejectionCode, MessageOperationReceipt? Receipt);
public sealed record MessageOperationReceipt([property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds, string Timestamp);

public sealed record CreateQuickLinkRequest(string? Purpose = null, string? Connection = null, string? ProjectId = null, string? CustomerId = null, string? ExternalId = null, string? ConnectionGoal = null, string? AddMethod = null, QuickLinkConfiguration? Configuration = null, BillingControls? BillingControls = null, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] PatchValue<SignalCustodyMode?> SignalMode = default)
{
    /// <summary>Region for the new Connection: <c>eu</c>, <c>br</c> or <c>auto</c>. <c>auto</c> picks the closest eligible region when the phone holder opens the link. Omitted, it follows the Customer, project or team default.</summary>
    public string? Region { get; init; }
    /// <summary>What an automatic region choice is saved on: <c>connection</c> (default) or <c>customer</c>. Only with <c>auto</c>.</summary>
    public string? AutoRegionTarget { get; init; }
}
public sealed record BillingControls([property: JsonIgnore(Condition = JsonIgnoreCondition.Never)] decimal? LimitCredits, int Priority);
public sealed record TestingProfile(string? Name = null, string? Status = null);
public sealed record TestingConfiguration(TestingProfile? Profile = null, TestingAccountType? AccountType = null, string? ReplyBehavior = null, string? FailureScenario = null, string? HistoryFixtureId = null, TestingPrimaryPlatform? PrimaryPlatform = null);
/// <summary><c>Method</c> is linked_device, cloud_api or hybrid. <c>hybrid</c> needs the <c>pro</c> tier; <c>Tier</c> defaults to <c>standard</c>.</summary>
public sealed record QuickLinkTesting(string? Country = null, TestingConfiguration? Configuration = null, IReadOnlyList<string>? Editable = null, string? Method = null, string? Tier = null);
public sealed record QuickLinkConfiguration(string? ConnectionPreference = null, string? ConnectionEnforcement = null, IReadOnlyList<string>? Methods = null, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] PatchValue<string> DefaultMethod = default, string? PrefillPhone = null, bool? AllowPhoneChange = null, QuickLinkHistorySync? HistorySync = null, ObservationOverride? Observation = null, HmsConfiguration? Hms = null, QuickLinkTesting? Testing = null);
public sealed record QuickLinkHistorySync(string? Consent = null, string? Mode = null, bool? RequestFull = null, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] PatchValue<HistorySyncDeliveryOverride?> Delivery = default);
public sealed record QuickLink(string Purpose, string ConnectionGoal, string? AddMethod, string Id, string Url, string Connection, string? ExpiresAt)
{
    public string? Region { get; init; }
    public string? AutoRegionTarget { get; init; }
    /// <summary>Regions an automatic choice can select.</summary>
    public IReadOnlyList<string>? CandidateRegions { get; init; }
    public override string ToString() => $"QuickLink {{ Id = {Id}, Url = [REDACTED] }}";
}
public sealed record QuickLinkStatus(string Purpose, string ConnectionGoal, string? AddMethod, string? HybridPhase, string Id, string Status, string Connection, string? ExpiresAt, string? OpenedAt, string? ConnectedAt, string? ErrorCode);
public sealed record HybridQuickLinkAvailability(bool Allowed, string? AddMethod, IReadOnlyList<ConnectionStatus> Methods, string? ResumeQuickLinkId);
public sealed record ConnectionStatus(string Kind, string Status, bool Enabled);

public sealed record WebhookRetryConfig(int Attempts, int DelaySeconds, string Policy);
public sealed record WebhookHeader(string Name, string Value);
public sealed record Webhook(string Id, string TenantId, string? Connection, string Url, IReadOnlyList<string> Events, WebhookRetryConfig Retries, IReadOnlyList<WebhookHeader> Headers, bool Enabled, string? Format, string CreatedAt, int? PhoneOfflineStartDay = null);
/// <summary><c>PhoneOfflineStartDay</c> is the first day without the phone on which the webhook receives <c>connection.phone_offline</c> (7 to 13, default 10). WhatsApp signs the linked device out on day 14.</summary>
public sealed record CreateWebhookRequest(string Url, string? Connection = null, IReadOnlyList<string>? Events = null, string? HmacKey = null, WebhookRetryConfig? Retries = null, IReadOnlyList<WebhookHeader>? Headers = null, string? Format = null, int? PhoneOfflineStartDay = null);
public sealed record UpdateWebhookRequest(string? Url = null, IReadOnlyList<string>? Events = null, string? HmacKey = null, WebhookRetryConfig? Retries = null, IReadOnlyList<WebhookHeader>? Headers = null, bool? Enabled = null, string? Format = null, int? PhoneOfflineStartDay = null);

public sealed record ProjectIcon(string Type, string Value, string? Color = null, string? StorageId = null);
public sealed record CreateProjectRequest(string Name, ProjectIcon? Icon = null, string? DefaultTier = null);
public sealed record ProjectDeletionAccepted(string CommandId, string OperationId, string Status, int ConnectionsQueued);
public sealed record CreatedProject(string Id, string TeamId, string Name, string Slug, ProjectIcon Icon, string DefaultTier, bool IsActive);
public sealed record ProjectWithStats([property: JsonPropertyName("_id")] string Id, [property: JsonPropertyName("_creationTime")] long CreationTime, string TeamId, string Name, string Slug, ProjectIcon Icon, string DefaultTier, bool IsActive, long ActiveConnections, long TotalConnections, long TotalMessages, long? LastActivity, string? IconUrl);

public sealed record EventRecord(string Id, string TeamId, string? ProjectId, string Type, string Source, string Environment, string CreatedAt, string PayloadAvailability, EncodedEventPayload? Payload, string? ReplayableUntil, string MetadataExpiresAt);
public sealed record EncodedEventPayload(string Encoding, string Data, string ContentType = "application/json");
public sealed record EventStreamAcknowledgement(string Cursor, long Sequence);
public sealed record EventStreamAcknowledgementReceipt(string StreamId, string AcknowledgedCursor, long Sequence, bool Replayed);
public sealed record CursorEnvelope<T>(IReadOnlyList<T> Data, CursorInfo? Page);
public sealed record CursorInfo(string? NextCursor, bool? HasMore = null);

internal sealed class MessageContentConverter : JsonConverter<MessageContent>
{
    public override MessageContent Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var document = JsonDocument.ParseValue(ref reader);
        var root = document.RootElement;
        if (root.TryGetProperty("text", out _)) return root.Deserialize<TextContent>(options)!;
        if (root.TryGetProperty("sticker", out _)) return root.Deserialize<StickerContent>(options)!;
        if (root.TryGetProperty("stickerPack", out _)) return root.Deserialize<StickerPackContent>(options)!;
        if (root.TryGetProperty("image", out _)) return root.Deserialize<ImageContent>(options)!;
        if (root.TryGetProperty("video", out _)) return root.Deserialize<VideoContent>(options)!;
        if (root.TryGetProperty("file", out _)) return root.Deserialize<FileContent>(options)!;
        if (root.TryGetProperty("voice", out _)) return root.Deserialize<VoiceContent>(options)!;
        if (root.TryGetProperty("poll", out _)) return root.Deserialize<PollContent>(options)!;
        if (root.TryGetProperty("location", out _)) return root.Deserialize<LocationContent>(options)!;
        if (root.TryGetProperty("contact", out _)) return root.Deserialize<ContactContent>(options)!;
        if (root.TryGetProperty("requestPhoneNumber", out _)) return root.Deserialize<PhoneNumberRequestContent>(options)!;
        if (root.TryGetProperty("product", out _)) return root.Deserialize<ProductContent>(options)!;
        if (root.TryGetProperty("productList", out _)) return root.Deserialize<ProductListContent>(options)!;
        if (root.TryGetProperty("order", out _)) return root.Deserialize<OrderContent>(options)!;
        if (root.TryGetProperty("list", out _)) return root.Deserialize<ListContent>(options)!;
        if (root.TryGetProperty("buttons", out _)) return root.Deserialize<ButtonsContent>(options)!;
        if (root.TryGetProperty("carousel", out _)) return root.Deserialize<CarouselContent>(options)!;
        if (root.TryGetProperty("addressMessage", out _)) return root.Deserialize<AddressContent>(options)!;
        if (root.TryGetProperty("flow", out _)) return root.Deserialize<FlowContent>(options)!;
        if (root.TryGetProperty("callPermissionRequest", out _)) return root.Deserialize<CallPermissionRequestContent>(options)!;
        if (root.TryGetProperty("orderDetails", out _)) return root.Deserialize<OrderDetailsContent>(options)!;
        if (root.TryGetProperty("orderStatus", out _)) return root.Deserialize<OrderStatusContent>(options)!;
        if (root.TryGetProperty("template", out _)) return root.Deserialize<TemplateContent>(options)!;
        return new UnknownMessageContent(root.Clone());
    }
    public override void Write(Utf8JsonWriter writer, MessageContent value, JsonSerializerOptions options) { if (value is UnknownMessageContent unknown) unknown.Value.WriteTo(writer); else JsonSerializer.Serialize(writer, value, value.GetType(), options); }
}
