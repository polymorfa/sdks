using System.Text.Json;
using System.Text.Json.Serialization;

namespace Polymorfa.Sdk;

public sealed record TypedWebhookEvent<T>(WebhookEnvelope Envelope, T Payload) : WebhookEvent(Envelope)
{
    public override string ToString() => Payload is DirectHistorySyncPayload ? "TypedWebhookEvent(descriptor history redacted)" : $"TypedWebhookEvent {{ Envelope = {Envelope}, Payload = {Payload} }}";
}
public sealed record IdentityReference(string Id, string? PhoneNumber = null, string? Bsuid = null, string? Username = null, string? ParentBsuid = null);
public sealed record EventConversation(string Id, string? PhoneNumber = null, string? Bsuid = null, string? Username = null, IdentityReference? Sender = null, string? ParentBsuid = null);
public sealed record NativeFlowResponse(string Name, string ParamsJson, int? Version = null);
public sealed record ReplyChoice(string Kind, string Id);
public sealed record PollOption(string Name, string Hash);
/// <summary>Media details shared by linked-device message events. Every field is optional.</summary>
public abstract record MessageMediaDetails
{
    public StickerType? StickerType { get; init; }
    /// <summary><c>avatar</c> or <c>ai</c> when WhatsApp generated the sticker.</summary>
    public string? Origin { get; init; }
    public IReadOnlyList<string>? Emojis { get; init; }
    public string? AccessibilityLabel { get; init; }
    public StickerPackMetadata? StickerPack { get; init; }
    /// <summary>Width in pixels.</summary>
    public int? Width { get; init; }
    /// <summary>Height in pixels.</summary>
    public int? Height { get; init; }
    /// <summary>Audio or video duration in seconds.</summary>
    public double? Seconds { get; init; }
    /// <summary>Voice note waveform, up to 64 samples from 0 to 1.</summary>
    public IReadOnlyList<double>? Waveform { get; init; }
    public int? PageCount { get; init; }
    public MediaThumbnail? Thumbnail { get; init; }
    public LinkPreview? LinkPreview { get; init; }
    public MessageAssociation? Association { get; init; }
    /// <summary><c>hd</c> on the HD half of a pair, <c>standard</c> on the message it replaces.</summary>
    public string? Quality { get; init; }
}
/// <summary>A small preview image encoded as base64.</summary>
public sealed record MediaThumbnail(string ContentType, string Data, int? Width = null, int? Height = null);
public sealed record LinkPreview(string Url, string? Title = null, string? Description = null, string? PreviewType = null, MediaThumbnail? Thumbnail = null);
/// <summary>Links a message to its album, HD pair or other parent message.</summary>
public sealed record MessageAssociation(string Type, string? ParentMessageId = null);
public sealed record LinkedDeviceMessagePayload(string Id, [property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds, EventConversation Conversation, bool FromMe, long Timestamp, string PushName, bool IsGroup, string Type, string? Text = null, string? Caption = null, string? MimeType = null, bool? Ptt = null, string? Filename = null, double? Latitude = null, double? Longitude = null, string? DisplayName = null, string? Title = null, string? Reaction = null, string? ReactionTo = null, string? RevokedId = null, string? Media = null, string? MediaUrl = null, bool? Edited = null, IReadOnlyList<PollOption>? PollOptions = null, bool? Unavailable = null, string? UnavailableReason = null, NativeFlowResponse? NativeFlowResponse = null, ReplyChoice? ReplyChoice = null, string? ParentMessageId = null, [property: JsonPropertyName("whatsapp_id")] string? WhatsAppId = null) : MessageMediaDetails
{
    [JsonExtensionData] public Dictionary<string, JsonElement>? AdditionalFields { get; init; }
}
public sealed record CloudMessageReferral([property: JsonPropertyName("source_type")] string? SourceType = null, [property: JsonPropertyName("source_id")] string? SourceId = null, [property: JsonPropertyName("source_url")] string? SourceUrl = null, [property: JsonPropertyName("ctwa_clid")] string? ClickId = null)
{
    [JsonExtensionData] public Dictionary<string, JsonElement>? AdditionalFields { get; init; }
}
public sealed record CloudMessagePayload(string Id, [property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds, EventConversation Conversation, string Timestamp, string Type, string? SenderName = null, NativeFlowResponse? NativeFlowResponse = null, ReplyChoice? ReplyChoice = null, string? ParentMessageId = null, IReadOnlyDictionary<string, JsonElement>? Interactive = null, CloudMessageReferral? Referral = null, [property: JsonPropertyName("whatsapp_id")] string? WhatsAppId = null, CloudOrder? Order = null)
{
    [JsonExtensionData] public Dictionary<string, JsonElement>? AdditionalFields { get; init; }
}
public sealed record MessageSentPayload(string Id, [property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds, EventConversation Conversation, string Type, long Timestamp, [property: JsonPropertyName("whatsapp_id")] string? WhatsAppId = null) : MessageMediaDetails;
public sealed record MetaPricingReport(bool? Billable = null, [property: JsonPropertyName("pricing_model")] string? PricingModel = null, string? Category = null, string? Type = null);
public sealed record AcknowledgedMessage(string Id, [property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds, [property: JsonPropertyName("whatsapp_id")] string? WhatsAppId = null);
public sealed record MessageAckPayload(IReadOnlyList<AcknowledgedMessage> Messages, EventConversation Conversation, string Type, long Timestamp, IdentityReference? From = null, IdentityReference? Sender = null, MetaPricingReport? Pricing = null);
public sealed record MessageDeletePayload(IdentityReference From, IdentityReference Sender, string Id, [property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds, EventConversation Conversation, bool FromMe, [property: JsonPropertyName("whatsapp_id")] string? WhatsAppId = null);
public sealed record PollVotePayload(EventConversation Conversation, string PollMessageId, IdentityReference Voter, IReadOnlyList<string> SelectedHashes, long Timestamp);
public sealed record RuntimeConnectionStatusPayload(string Status, string? StatusReason = null, int? BanCode = null, string? BanReason = null, long? BanExpiresAt = null, string? Detail = null);
public sealed record CloudAccountStatusPayload(string Source, string Kind, IReadOnlyDictionary<string, JsonElement> Value, string? WabaId = null);
public sealed record ConnectionRestrictionUpdatedPayload(string Type, bool Active, string? EnforcementType, string? ExpiresAt, string ObservedAt);
public sealed record ConnectionConnectedPayload(string PhoneNumber, string PushName, string PhonePlatform, string AccountType, string? Id = null, string? BusinessName = null);
public sealed record ConnectionLoggedOutPayload(string Reason, int Code);
public sealed record ConnectionPhoneOfflinePayload(int DaysSinceLastSeen, int DaysRemaining, string LastSeen, string Action);
public sealed record OfficialGroupError(int Code, string? Title = null);
public sealed record GroupUpdatePayload(string Id, string? NewSubject = null, string? NewDescription = null, string? Action = null, string? RequestId = null, string? InviteLink = null, bool? JoinApprovalRequired = null, bool? PictureChanged = null, IReadOnlyList<string>? FailedChanges = null, IReadOnlyList<OfficialGroupError>? Errors = null);
public sealed record FailedGroupParticipant(IdentityReference Participant, IReadOnlyList<OfficialGroupError>? Errors = null);
public sealed record GroupJoinRequest(string JoinRequestId, IdentityReference User, string State);
public sealed record GroupParticipantPayload(string Id, IReadOnlyList<IdentityReference>? Joined = null, IReadOnlyList<IdentityReference>? Left = null, IReadOnlyList<IdentityReference>? Promoted = null, IReadOnlyList<IdentityReference>? Demoted = null, string? Reason = null, string? InitiatedBy = null, string? RequestId = null, IReadOnlyList<FailedGroupParticipant>? FailedParticipants = null, IReadOnlyList<OfficialGroupError>? Errors = null, GroupJoinRequest? JoinRequest = null);
public sealed record PresenceUpdatePayload(long ObservedAt, IdentityReference? From = null, IdentityReference? Sender = null, string? State = null, string? Media = null, bool? Unavailable = null, long? LastSeen = null);
public sealed record ContactOptPayload(string Phone, string Source, string Keyword, string Connection, string? ProjectId = null);
/// <summary>A person set, changed or removed their username.</summary>
/// <param name="Id">The contact key. Another person can take a username.</param>
/// <param name="Username">Null when the person removed it.</param>
public sealed record ContactUsernameUpdatedPayload(string Id, string? Username, string? Bsuid = null, string? PhoneNumber = null);
/// <summary>The Connection's own username changed. It never contains the key.</summary>
/// <param name="Revoked">Whether WhatsApp took the username away.</param>
public sealed record ProfileUsernameUpdatedPayload(string? Username, string? State, bool HasKey, bool Revoked);
public sealed record ContactUpdatePayload(string Id, string? PhoneNumber = null, string? Bsuid = null, string? FullName = null, string? FirstName = null, string? PushName = null, string? OldPushName = null, string? BusinessName = null, string? OldBusinessName = null, string? PictureId = null, bool? PictureRemoved = null, string? Username = null, string? ParentBsuid = null, ContactIdentityChange? IdentityChange = null);
public sealed record ChatArchivePayload(IdentityReference From, bool? Archive = null, bool? Pinned = null);
public sealed record ChatMutePayload(IdentityReference From, bool Muted, long? MuteEndTimestamp = null);
public sealed record ChatReadPayload(IdentityReference From, bool Read);
public sealed record ChatClearPayload(IdentityReference From);
public sealed record ChatDeletePayload(IdentityReference From);
public sealed record WebhookCallCapabilities(bool Video, bool Invite);
public sealed record CallReceivedPayload(IdentityReference From, string CallId, bool HasVideo, string? ConnectionMethod = null, WebhookCallCapabilities? Capabilities = null);
public sealed record CallMissedPayload(IdentityReference From, string CallId, string Reason);
public sealed record CallAcceptedPayload(IdentityReference From, string CallId, string? AnsweredBy = null, bool? Exclusive = null, string? ConnectionMethod = null, WebhookCallCapabilities? Capabilities = null);
public sealed record CallRejectedPayload(IdentityReference From, string CallId);
public sealed record CallEndedPayload(IdentityReference? From, string CallId, double DurationSeconds, string Reason, string Direction, bool HadVideo, string? ConnectionMethod = null);
public sealed record CallTelemetryPayload(string CallId, double SetupMs, double RingMs, double DurationSeconds, string TerminateReason, string Codec, double JitterMs, long PacketsLost, double RttMs, double RecvKbps, double SendKbps);
public sealed record CallParticipantPayload(string CallId, CallParticipant Participant);
public sealed record CallParticipantLeftPayload(string CallId, string ParticipantId, string? Reason = null);
public sealed record CallConnection(string Id, string Participant, string Transport);
public sealed record CallConnectionJoinedPayload(string CallId, CallConnection Connection);
public sealed record CallConnectionLeftPayload(string CallId, string ConnectionId, string Participant, string Reason);
/// <summary>SourceTimestamp is the ISO 8601 time WhatsApp reported. The event timestamp is when Polymorfa sent the event.</summary>
public sealed record NewsletterUpdatePayload(string Id, string Action, bool? Muted = null, string? SourceTimestamp = null, IReadOnlyList<NewsletterMessageObservation>? Messages = null, NewsletterMilestone? Milestone = null);
public sealed record NewsletterMessageReference(string Id, [property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds);
public sealed record NewsletterViewCount(long Count, string? Type = null);
/// <summary>Counts WhatsApp reported for one channel post. Position is the post's place in the channel, not a message ID.</summary>
public sealed record NewsletterMessageObservation(long Position, NewsletterMessageReference? Message = null, string? Timestamp = null, IReadOnlyList<NewsletterViewCount>? ViewCounts = null, long? Forwards = null, IReadOnlyDictionary<string, long>? ReactionCounts = null);
/// <summary>Position is absent for channel milestones such as follower counts.</summary>
public sealed record NewsletterMilestone(string Type, long Value, long? Position = null, string? ReactionCode = null);
/// <summary>A change to a saved sticker. Times are Unix milliseconds.</summary>
public sealed record StickerUpdatePayload(string Kind, long Timestamp, string? FileSha256 = null, bool? Favorite = null, long? LastStickerSentTs = null, bool? FromFullSync = null, string? RequestId = null, string? Status = null, string? Media = null, StickerDescriptor? Descriptor = null, StickerType? StickerType = null, IReadOnlyList<string>? Emojis = null, string? AccessibilityLabel = null);
public sealed record BlocklistChange(string Action, string Id, string? PhoneNumber = null, string? Bsuid = null, string? Username = null);
public sealed record BlocklistUpdatePayload(string Action, IReadOnlyList<BlocklistChange> Changes);
public sealed record LabelsUpdatePayload(string Action, string? LabelId = null, IdentityReference? From = null, string? Label = null, string? Name = null, int? Color = null, int? OrderIndex = null, bool? Deleted = null, bool? Labeled = null, long? ObservedAt = null, string? MessageId = null, bool? Starred = null);
public sealed record CloudHistorySyncPayload(string Kind, IReadOnlyDictionary<string, JsonElement> Value);
public sealed record HistorySyncMessage(string Id, [property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds, IdentityReference Conversation, bool? FromMe = null, [property: JsonPropertyName("whatsapp_id")] string? WhatsAppId = null);
public sealed record WhatsAppHistoryPayload(string Encoding, string Data);
public sealed record LinkedHistorySyncPayload([property: JsonPropertyName("whatsapp_ids")] WhatsAppMessageIds WhatsAppIds, IReadOnlyList<HistorySyncMessage> Messages, string Mode, string SyncType, long FileLength, long ConversationCount, long MessageCount, long PushNameCount, long StatusMessageCount, WhatsAppHistoryPayload Whatsapp, int? ChunkOrder = null, int? Progress = null, [property: JsonPropertyName("original_whatsapp_ids")] WhatsAppMessageIds? OriginalWhatsAppIds = null, [property: JsonPropertyName("whatsapp_id")] string? WhatsAppId = null, [property: JsonPropertyName("original_whatsapp_id")] string? OriginalWhatsAppId = null);
public sealed record ContactsSyncPayload(string Kind, IReadOnlyDictionary<string, JsonElement> Value);
public sealed record MessageEchoPayload(string Source, IReadOnlyDictionary<string, JsonElement> Value);
public sealed record CommandResultPayload(string RequestId, string Command, bool Success, IReadOnlyDictionary<string, JsonElement>? Data = null, string? Error = null);
public sealed record BusinessQuickReplyUpdatePayload(string Id, string Shortcut, string Message, IReadOnlyList<string> Keywords, int Count, bool Deleted, IReadOnlyList<string> AssociatedLabelIds, long ObservedAt, bool FromFullSync);
public record CustomerEventPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind);
public sealed record CustomerUpdatedPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind, IReadOnlyList<string> Fields) : CustomerEventPayload(EventId, OccurredAt, TeamId, ProjectId, CustomerId, ActorKind);
public sealed record CustomerEnabledPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind, int MigratedConnectionCount) : CustomerEventPayload(EventId, OccurredAt, TeamId, ProjectId, CustomerId, ActorKind);
public sealed record CustomerArchivingPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind, int BlockingConnectionCount, int RevokedPairingLinkCount) : CustomerEventPayload(EventId, OccurredAt, TeamId, ProjectId, CustomerId, ActorKind);
public sealed record CustomerPairingLinkPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind, string PairingLinkId) : CustomerEventPayload(EventId, OccurredAt, TeamId, ProjectId, CustomerId, ActorKind);
public sealed record CustomerPairingLinkConnectedPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind, string PairingLinkId, string ConnectionId) : CustomerEventPayload(EventId, OccurredAt, TeamId, ProjectId, CustomerId, ActorKind);
public sealed record CustomerPairingLinkFailedPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind, string PairingLinkId, string ErrorCode) : CustomerEventPayload(EventId, OccurredAt, TeamId, ProjectId, CustomerId, ActorKind);
public sealed record CustomerPairingLinkRevokedPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind, string PairingLinkId, string? Reason = null) : CustomerEventPayload(EventId, OccurredAt, TeamId, ProjectId, CustomerId, ActorKind);
public sealed record CustomerConnectionAttachedPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind, string ConnectionId, string? PairingLinkId = null) : CustomerEventPayload(EventId, OccurredAt, TeamId, ProjectId, CustomerId, ActorKind);
public sealed record CustomerConnectionTransferredPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind, string ConnectionId, string SourceCustomerId) : CustomerEventPayload(EventId, OccurredAt, TeamId, ProjectId, CustomerId, ActorKind);
public sealed record CustomerConnectionDisconnectedPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string CustomerId, string ActorKind, string ConnectionId, string Reason) : CustomerEventPayload(EventId, OccurredAt, TeamId, ProjectId, CustomerId, ActorKind);
public sealed record BanSafeHealthThresholdPayload(string ConnectionId, string ProjectId, double Health, double Threshold, string HealthSource, string EstimatorVersion, string? ModelVersion, string EvaluatedAt, long PolicyVersion, string EpisodeId, string ActionId);
public sealed record BanSafeRequiredFinding(string FindingKey, string Title, string Severity);
public sealed record BanSafeActionPayload(string PhoneNumber, string Action, string Scope, string Rung, string? PreviousRung, string Reason, double? Health, string HealthBand, IReadOnlyList<BanSafeRequiredFinding> Requires, double? ThroughputPerMinute, string? EligibleLiftAt, string LiftRequires, string AppealUrl, string StartedAt, string Docs);
public sealed record BanSafeIncidentPayload(string Id, string PhoneNumber, string Kind, string Source, string StartedAt, string? EndsAt, double Belief, string Resolution, string? ClaimId, string? ClosedAt);
public sealed record BanSafeClaimPayload(string Id, string IncidentId, string PhoneNumber, string Status, string Verdict, string WindowStart, string WindowEnd, decimal MeasuredCents, decimal CapCents, decimal AmountCents, string Summary, string Reason, string? DecidedAt, string? PaidAt);
public sealed record CallPermissionChangedPayload(IdentityReference Conversation, string Status, string PreviousStatus, string? ExpiresAt, string Source, string ChangedAt);
public sealed record ReportedPaymentAmount(decimal Value, long Offset);
public sealed record ReportedPaymentTransaction(string? Id = null, string? ProviderTransactionId = null, string? Provider = null, string? Status = null, string? Method = null, string? ErrorCode = null);
public abstract record OrderPaymentUpdatedPayload(string ReportedBy, string ProviderEventId, string ReferenceId, ConversationReference Conversation, string Kind);
public sealed record PaymentStatusUpdatedPayload(string ReportedBy, string ProviderEventId, string ReferenceId, ConversationReference Conversation, string Status, ReportedPaymentAmount? Amount = null, string? Currency = null, ReportedPaymentTransaction? Transaction = null) : OrderPaymentUpdatedPayload(ReportedBy, ProviderEventId, ReferenceId, Conversation, "payment_status");
public sealed record PaymentMethodSelectedPayload(string ReportedBy, string ProviderEventId, string ReferenceId, ConversationReference Conversation, string MessageId, string PaymentMethod, string? LastFourDigits = null, string? CredentialId = null, long? PaymentTimestamp = null) : OrderPaymentUpdatedPayload(ReportedBy, ProviderEventId, ReferenceId, Conversation, "payment_method_selected");
public sealed record MessageFailedPayload(IdentityReference To, string Type, string Error, long Timestamp, string? Code = null, double? RetryAfter = null);
public sealed record RuntimeTemplateStatusPayload(string TemplateName, string TemplateId, string Status, string Category, string Reason, string QualityRating);
public sealed record CloudTemplateStatusPayload(string Kind, string? Event = null, string? TemplateId = null, string? TemplateName = null, string? Language = null, string? Reason = null, string? PreviousQualityScore = null, string? NewQualityScore = null, string? WabaId = null);
public sealed record CampaignLaunchedPayload(string CampaignId, string Name, int RecipientCount, bool Scheduled, long LaunchedAt);
/// <summary>PausedAt is Unix seconds. Automatic metadata uses open string values.</summary>
public sealed record CampaignPausedPayload(string CampaignId, long SentCount, long RemainingCount, long PausedAt)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Reason { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Code { get; init; }
}
public sealed record CampaignRescheduledPayload(string CampaignId, long? PreviousScheduledAt, long ScheduledAt, long RescheduledAt);
public sealed record CampaignResumedPayload(string CampaignId, long SentCount, long RemainingCount, long ResumedAt);
public sealed record CampaignCompletedPayload(string CampaignId, long SentCount, long DeliveredCount, long ReadCount, long FailedCount, long SkippedCount, long ResponseCount, long CompletedAt, long DurationMs);
public sealed record CampaignFailedPayload(string CampaignId, string Reason, long FailedAt);
public sealed record CampaignStoppedPayload(string CampaignId, long SentCount, long AbandonedCount, long StoppedAt);
public sealed record CampaignRecipientSentPayload(string CampaignId, string RecipientId, string Phone, string ConnectionKey, string ExternalMessageId, string VariantKey, int Attempt, int? MessageIndex = null);
/// <summary>DeliveredAt is the Unix time in seconds of the first delivery receipt.</summary>
public sealed record CampaignRecipientDeliveredPayload(string CampaignId, string RecipientId, string Phone, string ConnectionKey, string ExternalMessageId, long DeliveredAt);
/// <summary>ReadAt is the Unix time in seconds of the first read receipt.</summary>
public sealed record CampaignRecipientReadPayload(string CampaignId, string RecipientId, string Phone, string ConnectionKey, string ExternalMessageId, long ReadAt);
/// <summary>RepliedAt is the Unix time in seconds of the first reply. ResponseMs counts from the send to that reply.</summary>
public sealed record CampaignRecipientRepliedPayload(string CampaignId, string RecipientId, string Phone, string ConnectionKey, string? ExternalMessageId, long RepliedAt, long ResponseMs);
/// <summary>OpenedAt is the Unix time in seconds of this recipient's first open of the link.</summary>
public sealed record CampaignRecipientLinkOpenedPayload(string CampaignId, string RecipientId, string LinkKey, long OpenedAt);
public sealed record CampaignRecipientFailedPayload(string CampaignId, string RecipientId, string Phone, int Attempts, string Error, long FailedAt, int? MessageIndex = null);
/// <summary>SkippedAt is Unix milliseconds. Optional sequence positions include zero.</summary>
public sealed record CampaignRecipientSkippedPayload(string CampaignId, string RecipientId, string Phone, string Reason, long SkippedAt)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public long? MessageIndex { get; init; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? FollowUpId { get; init; }
}
public sealed record CampaignThrottledPayload(string CampaignId, string ConnectionKey, string Reason, long DeferredCount, long At);
public sealed record CampaignCapReachedPayload(string CampaignId, string ConnectionKey, string Phone, string CapType, long CapLimit, long WindowResetsAt, long At);
public sealed record CampaignColdBlockedPayload(string CampaignId, string RecipientId, string Phone, string Surface, string Reason, long At);
public sealed record VoiceAssetReadyPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string AssetId, string Name, string Source, long DurationMs, string ContentSha256, string OriginalFormat);
public sealed record VoiceAssetFailedPayload(string EventId, string OccurredAt, string TeamId, string ProjectId, string AssetId, string Name, string Source, string FailureReason);
public sealed record UsageRateCard(string Id, long Version);
public sealed record UsageRecordedPayload(string Id, string Meter, decimal Quantity, string Unit, IReadOnlyDictionary<string, JsonElement> Dimensions, string KeySource, string SourceKind, string SourceId, string? ProjectId, string? Connection, string OccurredAt, string RecordedAt, long Revision, string PricingState, UsageRateCard? RateCard, decimal? PricedCredits);
public sealed record ConnectionCapabilitiesUpdatedPayload(string Connection, string ProjectId, string Status, string? SyncedAt, string? CheckedAt, string? AccountType, IReadOnlyList<ConnectionCapability> Capabilities, IReadOnlyList<string> ChangedKeys);
