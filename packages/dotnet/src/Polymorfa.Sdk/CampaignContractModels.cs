using System.Text.Json;
using System.Text.Json.Serialization;

namespace Polymorfa.Sdk;

[AttributeUsage(AttributeTargets.Property)] internal sealed class CampaignOptionalAttribute : Attribute;
[JsonConverter(typeof(ApiStringConverter<SignalCustodyMode>))]
public readonly record struct SignalCustodyMode(string Value) : IApiString
{
    public static SignalCustodyMode Standard => new("standard");
    public static SignalCustodyMode ZeroKnowledge => new("zero_knowledge");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<AudienceProfileSource>))]
public readonly record struct AudienceProfileSource(string Value) : IApiString
{
    public static AudienceProfileSource Api => new("api");
    public static AudienceProfileSource Csv => new("csv");
    public static AudienceProfileSource Form => new("form");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<StopConfirmationLocale>))]
public readonly record struct StopConfirmationLocale(string Value) : IApiString
{
    public static StopConfirmationLocale En => new("en");
    public static StopConfirmationLocale PtBr => new("pt-BR");
    public static StopConfirmationLocale Es => new("es");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<CampaignRetargetOutcome>))]
public readonly record struct CampaignRetargetOutcome(string Value) : IApiString
{
    public static CampaignRetargetOutcome Delivered => new("delivered");
    public static CampaignRetargetOutcome NotDelivered => new("not_delivered");
    public static CampaignRetargetOutcome Read => new("read");
    public static CampaignRetargetOutcome NotRead => new("not_read");
    public static CampaignRetargetOutcome Replied => new("replied");
    public static CampaignRetargetOutcome NotReplied => new("not_replied");
    public static CampaignRetargetOutcome Failed => new("failed");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<CampaignRecipientFailureReason>))]
public readonly record struct CampaignRecipientFailureReason(string Value) : IApiString
{
    public static CampaignRecipientFailureReason OptedOut => new("opted_out");
    public static CampaignRecipientFailureReason ColdHeld => new("cold_held");
    public static CampaignRecipientFailureReason CampaignCancelled => new("campaign_cancelled");
    public static CampaignRecipientFailureReason InvalidRecipient => new("invalid_recipient");
    public static CampaignRecipientFailureReason ConnectionNotConnected => new("connection_not_connected");
    public static CampaignRecipientFailureReason AckTimeout => new("ack_timeout");
    public static CampaignRecipientFailureReason BlockedBySafety => new("blocked_by_safety");
    public static CampaignRecipientFailureReason SendFailed => new("send_failed");
    public static CampaignRecipientFailureReason MissingVariable => new("missing_variable");
    public static CampaignRecipientFailureReason FrequencyCap => new("frequency_cap");
    public static CampaignRecipientFailureReason Other => new("other");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<CampaignExportStatus>))]
public readonly record struct CampaignExportStatus(string Value) : IApiString
{
    public static CampaignExportStatus Queued => new("queued");
    public static CampaignExportStatus Sending => new("sending");
    public static CampaignExportStatus Sent => new("sent");
    public static CampaignExportStatus Delivered => new("delivered");
    public static CampaignExportStatus Read => new("read");
    public static CampaignExportStatus Failed => new("failed");
    public static CampaignExportStatus Skipped => new("skipped");
    public override string ToString() => Value;
}

[JsonConverter(typeof(CampaignVariableValueConverter))]
public readonly struct CampaignVariableValue
{
    internal JsonElement Value
    {
        get;
    }
    public JsonValueKind Kind => Value.ValueKind;
    public string? StringValue => Kind == JsonValueKind.String ? Value.GetString() : null;
    public double? NumberValue => Kind == JsonValueKind.Number ? Value.GetDouble() : null;
    public bool? BooleanValue => Kind is JsonValueKind.True or JsonValueKind.False ? Value.GetBoolean() : null;
    private CampaignVariableValue(JsonElement value) => Value = value;
    public static implicit operator CampaignVariableValue(string value) => value is null ? throw new PolymorfaConfigurationException("A variable string cannot be null.") : new(JsonSerializer.SerializeToElement(CampaignContractValidation.ScalarText(value)));
    public static implicit operator CampaignVariableValue(double value) => double.IsFinite(value) ? new(JsonSerializer.SerializeToElement(value)) : throw new PolymorfaConfigurationException("Variables must be finite.");
    public static implicit operator CampaignVariableValue(bool value) => new(JsonSerializer.SerializeToElement(value));
    internal static CampaignVariableValue From(JsonElement value)
    {
        if (value.ValueKind == JsonValueKind.String)
        {
            _ = value.GetString();
            return new(value.Clone());
        }
        if (value.ValueKind is JsonValueKind.True or JsonValueKind.False || value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var number) && double.IsFinite(number)) return new(value.Clone());
        throw new JsonException("Invalid variable scalar.");
    }

}
public sealed class CampaignVariableValueConverter : JsonConverter<CampaignVariableValue>
{
    public override CampaignVariableValue Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var doc = JsonDocument.ParseValue(ref reader);
        return CampaignVariableValue.From(doc.RootElement);
    }
    public override void Write(Utf8JsonWriter writer, CampaignVariableValue value, JsonSerializerOptions options)
    {
        if (value.Value.ValueKind == JsonValueKind.Undefined) throw new JsonException("Uninitialized variable.");
        value.Value.WriteTo(writer);
    }
}
[JsonConverter(typeof(AudienceProfileAttributeValueConverter))]
public readonly struct AudienceProfileAttributeValue
{
    internal JsonElement Value
    {
        get;
    }
    public JsonValueKind Kind => Value.ValueKind;
    public string? StringValue => Kind == JsonValueKind.String ? Value.GetString() : null;
    public double? NumberValue => Kind == JsonValueKind.Number ? Value.GetDouble() : null;
    public bool? BooleanValue => Kind is JsonValueKind.True or JsonValueKind.False ? Value.GetBoolean() : null;
    private AudienceProfileAttributeValue(JsonElement value) => Value = value;
    public static AudienceProfileAttributeValue Null => new(JsonSerializer.SerializeToElement<object?>(null));
    public static implicit operator AudienceProfileAttributeValue(string value) => value is null ? throw new PolymorfaConfigurationException("Use explicit Null for attributes.") : new(JsonSerializer.SerializeToElement(CampaignContractValidation.ScalarText(value)));
    public static implicit operator AudienceProfileAttributeValue(double value) => double.IsFinite(value) ? new(JsonSerializer.SerializeToElement(value)) : throw new PolymorfaConfigurationException("Attributes must be finite.");
    public static implicit operator AudienceProfileAttributeValue(bool value) => new(JsonSerializer.SerializeToElement(value));
    internal static AudienceProfileAttributeValue From(JsonElement value) => value.ValueKind == JsonValueKind.Null ? Null : new(CampaignVariableValue.From(value).Value);
}
public sealed class AudienceProfileAttributeValueConverter : JsonConverter<AudienceProfileAttributeValue>
{
    public override AudienceProfileAttributeValue Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var doc = JsonDocument.ParseValue(ref reader);
        return AudienceProfileAttributeValue.From(doc.RootElement);
    }
    public override void Write(Utf8JsonWriter writer, AudienceProfileAttributeValue value, JsonSerializerOptions options)
    {
        if (value.Value.ValueKind == JsonValueKind.Undefined) throw new JsonException("Uninitialized attribute.");
        value.Value.WriteTo(writer);
    }
}

public sealed record AudienceProfileProvenance([property: JsonRequired] AudienceProfileSource Source, [property: JsonRequired] string Reference);
public sealed record AudienceProfileConsentInput([property: JsonRequired] string Purpose, [property: JsonRequired] bool Allowed, [property: JsonRequired] AudienceProfileSource Source, [property: JsonRequired] string Reference, [property: JsonRequired] long AssertedAt);
public sealed record AudienceProfile([property: JsonRequired] string Id, [property: JsonRequired] string Phone, [property: JsonRequired] long Revision, [property: JsonRequired] IReadOnlyList<string> Tags, [property: JsonRequired] IReadOnlyDictionary<string, AudienceProfileAttributeValue> Attributes, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] AudienceProfileProvenance? Provenance, [property: JsonRequired] long CreatedAt, [property: JsonRequired] long UpdatedAt);
public sealed record PutAudienceProfileRequest(IReadOnlyList<string> Tags, IReadOnlyDictionary<string, AudienceProfileAttributeValue> Attributes, long? ExpectedRevision = null, AudienceProfileProvenance? Provenance = null, AudienceProfileConsentInput? Consent = null);
public sealed record AudienceConsentAssertion([property: JsonRequired] string Id, [property: JsonRequired] long ProfileRevision, [property: JsonRequired] long CreatedAt, [property: JsonRequired] string Purpose, [property: JsonRequired] bool Allowed, [property: JsonRequired] AudienceProfileSource Source, [property: JsonRequired] string Reference, [property: JsonRequired] long AssertedAt);
public sealed record AudienceProfilePageInfo([property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] string? NextCursor, [property: JsonRequired] bool HasMore);
public sealed record AudienceProfilePage<T>([property: JsonRequired] IReadOnlyList<T> Data, [property: JsonRequired] AudienceProfilePageInfo Page);
public sealed record ListAudienceProfilesParameters(string? Cursor = null, int? Limit = null)
{
    public string? Tag { get; init; }
    public string? PhonePrefix { get; init; }
}
public sealed record DeleteAudienceProfileResult([property: JsonRequired] bool Deleted, [property: JsonRequired] string Phone, [property: JsonRequired] long Revision);
public sealed record AudienceProfileImportMapping(string Phone, string Tags, string Attributes, string? ExpectedRevision = null, string? ProvenanceReference = null, string? ConsentAllowed = null, string? ConsentAssertedAt = null, string? ConsentReference = null);
public sealed record CreateAudienceProfileImportRequest(string ReplayKey, string CsvBase64, AudienceProfileImportMapping? Mapping = null);
public sealed record AudienceProfileInvalidSample([property: JsonRequired] long Row, [property: JsonRequired] string Reason);
public sealed record AudienceProfileConflictSample([property: JsonRequired] long Row, [property: JsonRequired] string Reason);
public sealed record AudienceProfileImportJob([property: JsonRequired] string Id, [property: JsonRequired] string State, [property: JsonRequired] long TotalValid, [property: JsonRequired] long InvalidCount, [property: JsonRequired] IReadOnlyList<AudienceProfileInvalidSample> InvalidSamples, [property: JsonRequired] IReadOnlyList<AudienceProfileConflictSample> ConflictSamples, [property: JsonRequired] long ProcessedValid, [property: JsonRequired] long CreatedCount, [property: JsonRequired] long UpdatedCount, [property: JsonRequired] long ConflictCount, [property: JsonRequired] long CreatedAt, [property: JsonRequired] long UpdatedAt, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] long? CompletedAt);

[JsonConverter(typeof(CampaignReplyFlowSendConverter))]
public abstract record CampaignReplyFlowSend
{
    private protected CampaignReplyFlowSend() { }
    public abstract string Kind
    {
        get;
    }
}
public sealed record CampaignReplyText([property: JsonRequired] string Text) : CampaignReplyFlowSend
{
    public override string Kind => "text";
}
public sealed record CampaignReplyButton([property: JsonRequired] string Id, [property: JsonRequired] string Text);
public sealed record CampaignReplyButtons([property: JsonRequired] string Body, [property: JsonRequired] IReadOnlyList<CampaignReplyButton> Buttons, [property: CampaignOptional] string? Footer = null) : CampaignReplyFlowSend
{
    public override string Kind => "buttons";
}
public sealed record CampaignReplyRow([property: JsonRequired] string Id, [property: JsonRequired] string Title, [property: CampaignOptional] string? Description = null);
public sealed record CampaignReplyList([property: JsonRequired] string Body, [property: JsonRequired] string ButtonText, [property: JsonRequired] IReadOnlyList<CampaignReplyRow> Rows, [property: CampaignOptional] string? Footer = null) : CampaignReplyFlowSend
{
    public override string Kind => "list";
}
/// <summary>A message kind this SDK version does not model. Requests reject it.</summary>
public sealed record UnknownCampaignReplySend(JsonElement Raw) : CampaignReplyFlowSend
{
    public override string Kind => Raw.GetProperty("kind").GetString()!;
}
public sealed record CampaignReplyForm([property: JsonRequired] string FlowId, [property: JsonRequired] string Body, [property: JsonRequired] string ButtonText, [property: JsonRequired] string Screen, [property: CampaignOptional] string? Footer = null) : CampaignReplyFlowSend
{
    public override string Kind => "flow_form";
}
[JsonConverter(typeof(CampaignReplyFlowMatchConverter))]
public abstract record CampaignReplyFlowMatch
{
    private protected CampaignReplyFlowMatch() { }
    public abstract string Kind
    {
        get;
    }
}
[JsonConverter(typeof(ApiStringConverter<CampaignReplyChoiceKind>))]
public readonly record struct CampaignReplyChoiceKind(string Value) : IApiString
{
    public static CampaignReplyChoiceKind Button => new("button");
    public static CampaignReplyChoiceKind List => new("list");
    public override string ToString() => Value;
}
public sealed record CampaignReplyChoice([property: JsonRequired] CampaignReplyChoiceKind ReplyKind, [property: JsonRequired] string Id) : CampaignReplyFlowMatch
{
    public override string Kind => "choice";
}
public sealed record CampaignReplyKeyword([property: JsonRequired] string Value) : CampaignReplyFlowMatch
{
    public override string Kind => "keyword";
}
/// <summary>A match kind this SDK version does not model. Requests reject it.</summary>
public sealed record UnknownCampaignReplyMatch(JsonElement Raw) : CampaignReplyFlowMatch
{
    public override string Kind => Raw.GetProperty("kind").GetString()!;
}
public sealed record CampaignReplySubmission : CampaignReplyFlowMatch
{
    public override string Kind => "flow_submission";
}
public sealed record CampaignReplyFlowEdge([property: JsonRequired] CampaignReplyFlowMatch Match, [property: JsonRequired] string To);
public sealed record CampaignReplyFlowNode([property: JsonRequired] string Id, [property: JsonRequired] IReadOnlyList<CampaignReplyFlowEdge> Edges, [property: CampaignOptional] CampaignReplyFlowSend? Send = null);
public sealed record CampaignReplyFlowDefinition([property: JsonRequired] string EntryNodeId, [property: JsonRequired] IReadOnlyList<CampaignReplyFlowNode> Nodes);
public sealed record CreateCampaignReplyFlowRequest(string Name, CampaignReplyFlowDefinition Definition, string? FlowKey = null, long? Revision = null);
public sealed record CreatePlatformCampaignReplyFlowRequest(string ProjectId, string Name, CampaignReplyFlowDefinition Definition, string? FlowKey = null, long? Revision = null);
public sealed record CampaignReplyFlow([property: JsonRequired] string Id, [property: JsonRequired] string FlowKey, [property: JsonRequired] long Revision, [property: JsonRequired] string Name, [property: JsonRequired] CampaignReplyFlowDefinition Definition, [property: JsonRequired] long CreatedAt);
public sealed record CampaignProjectParameters(string ProjectId);
public sealed record CampaignTestSendRequest(string ConnectionId, string To, string? SampleRecipientId = null, IReadOnlyDictionary<string, CampaignVariableValue>? Variables = null);
public sealed record PlatformCampaignTestSendRequest(string ProjectId, string ConnectionId, string To, string? SampleRecipientId = null, IReadOnlyDictionary<string, CampaignVariableValue>? Variables = null);
public sealed record CampaignTestSender([property: JsonRequired] string ConnectionId, [property: JsonRequired] string Phone);
public sealed record CampaignTestSend([property: JsonRequired] string Id, [property: JsonRequired] string CampaignId, [property: JsonRequired] string Status, [property: JsonRequired] CampaignTestSender From, [property: JsonRequired] string To, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] string? MessageId, [property: JsonRequired] IReadOnlyDictionary<string, string> Variables, [property: JsonRequired] long CreatedAt);
public sealed record SetCampaignReplyFlowRequest([property: JsonIgnore(Condition = JsonIgnoreCondition.Never)] string? ReplyFlowId);
public sealed record SetPlatformCampaignReplyFlowRequest(string ProjectId, [property: JsonIgnore(Condition = JsonIgnoreCondition.Never)] string? ReplyFlowId);
public sealed record CampaignReplyFlowAssignment([property: JsonRequired] string CampaignId, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] string? ReplyFlowId);
public sealed record CampaignTrackedLinkReport([property: JsonRequired] string Key, [property: JsonRequired] string Url, [property: JsonRequired] long UniqueOpens, [property: JsonRequired] long TotalOpens);
public sealed record CampaignRecipientExportParameters(CampaignExportStatus? Status = null, CampaignRecipientFailureReason? Reason = null, string? Cursor = null, int? Limit = null);
public sealed record PlatformCampaignRecipientExportParameters(string ProjectId, CampaignExportStatus? Status = null, CampaignRecipientFailureReason? Reason = null, string? Cursor = null, int? Limit = null);
public sealed record CampaignRecipientExportPage(string Csv, string? NextCursor, string? Filename);
public sealed record CampaignApprovalRequester([property: JsonRequired] string Type, [property: JsonRequired] string Id);
public sealed record CampaignLaunchApproval([property: JsonRequired] string Id, [property: JsonRequired] string CampaignId, [property: JsonRequired] string Action, [property: JsonRequired] string Status, [property: JsonRequired] IReadOnlyList<string> Reasons, [property: JsonRequired] long RecipientCount, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] long? ScheduledAt, [property: JsonRequired] CampaignApprovalRequester RequestedBy, [property: JsonRequired] long RequestedAt, [property: JsonRequired] long ExpiresAt, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] string? DecidedBy, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] long? DecidedAt, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] string? OperationId);
public sealed record CampaignLaunchApprovalSettings([property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] long? RecipientThreshold);
public sealed record CampaignSettings([property: JsonRequired] CampaignLaunchApprovalSettings LaunchApproval);
public sealed record CreateAudienceFromCampaignRequest(string Name, string CampaignId, CampaignRetargetOutcome Outcome, string? ProjectId = null);
public sealed record AudienceFromCampaignResult([property: JsonRequired] string Id, [property: JsonRequired] string Name, [property: JsonRequired] string Source, [property: JsonRequired] long RecipientCount, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] string? FileId, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] IReadOnlyList<string>? Columns, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] IReadOnlyDictionary<string, string>? SampleRow, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] IReadOnlyDictionary<string, JsonElement>? Mapping, [property: JsonRequired] long CreatedAt, [property: JsonRequired] long UpdatedAt, [property: JsonRequired] string SourceCampaignId, [property: JsonRequired] CampaignRetargetOutcome Outcome, [property: JsonRequired] long MatchedCount, [property: JsonRequired] long OptedOutCount);
public sealed record UpdateStopConfirmationSettingsInput(string TeamId, long Revision, bool Enabled, [property: JsonIgnore(Condition = JsonIgnoreCondition.Never)] StopConfirmationLocale? Locale);
public sealed record StopConfirmationSettings([property: JsonRequired] string TeamId, [property: JsonRequired] bool Enabled, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] StopConfirmationLocale? Locale, [property: JsonRequired] long Revision, [property: JsonRequired] int TextRevision, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] string? Acknowledgement, [property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] long? UpdatedAt);
public sealed record StopConfirmationCounts([property: JsonRequired] long Queued, [property: JsonRequired] long Admitted, [property: JsonRequired] long Completed, [property: JsonRequired] long Failed, [property: JsonRequired] long Unknown);
public sealed record StopConfirmationSummary([property: JsonRequired] bool Enabled, [property: JsonRequired] StopConfirmationCounts Counts);
public sealed record SignalCustodyDefault([property: JsonRequired, JsonIgnore(Condition = JsonIgnoreCondition.Never)] SignalCustodyMode? SignalModeDefault, [property: JsonRequired] SignalCustodyMode EffectiveSignalMode, [property: JsonRequired] long Revision);
public sealed record ProjectSignalCustodyUpdate(long ExpectedRevision, SignalCustodyMode SignalModeDefault);
public sealed record CustomerSignalCustodyUpdate(long ExpectedRevision, [property: JsonIgnore(Condition = JsonIgnoreCondition.Never)] SignalCustodyMode? SignalModeDefault);
