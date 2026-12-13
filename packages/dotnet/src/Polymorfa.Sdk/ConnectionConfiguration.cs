using System.Text.Json;
using System.Text.Json.Serialization;

namespace Polymorfa.Sdk;

[JsonConverter(typeof(ApiStringConverter<HistorySyncDelivery>))]
public readonly record struct HistorySyncDelivery(string Value) : IApiString
{
    public static HistorySyncDelivery Archive => new("archive");
    public static HistorySyncDelivery Descriptor => new("descriptor");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<HistorySyncDeliveryOverride>))]
public readonly record struct HistorySyncDeliveryOverride(string Value) : IApiString
{
    public static HistorySyncDeliveryOverride Descriptor => new("descriptor");
    public override string ToString() => Value;
}
[JsonConverter(typeof(ApiStringConverter<ConfigurationSource>))]
public readonly record struct ConfigurationSource(string Value) : IApiString
{
    public static ConfigurationSource Platform => new("platform");
    public static ConfigurationSource Team => new("team");
    public static ConfigurationSource Project => new("project");
    public static ConfigurationSource Connection => new("connection");
    public override string ToString() => Value;
}
public sealed record HistorySyncPolicy(string Mode, bool RequestFull, HistorySyncDelivery? Delivery = null);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record HistorySyncOverride(string? Mode = null, bool? RequestFull = null, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] PatchValue<HistorySyncDeliveryOverride?> Delivery = default);
public sealed record HmsConfiguration(bool Enabled, string? Region = null, string? Policy = null, int? RetentionDays = null, string? PolicyVersion = null, bool? LegalHold = null);
public sealed record ObservationConfiguration(string PresenceMode, string TypingMode, string LabelMode, string QuickReplyMode);
public sealed record ObservationOverride(string? PresenceMode = null, string? TypingMode = null, string? LabelMode = null, string? QuickReplyMode = null);
public sealed record ConnectionConfigurationOverrides(ObservationOverride? Observation = null, HistorySyncOverride? HistorySync = null, HmsConfiguration? Hms = null);
public sealed record ConnectionConfigurationPatch(ConnectionConfigurationOverrides? Set = null, IReadOnlyList<string>? Reset = null);
public sealed record EffectiveConnectionConfiguration(ObservationConfiguration Observation, HistorySyncPolicy HistorySync, HmsConfiguration Hms);
public sealed record ConfigurationSources(
    [property: JsonPropertyName("historySync.mode")] string HistorySyncMode,
    [property: JsonPropertyName("historySync.requestFull")] string HistorySyncRequestFull,
    string Hms,
    [property: JsonPropertyName("observation.presenceMode")] string PresenceMode,
    [property: JsonPropertyName("observation.typingMode")] string TypingMode,
    [property: JsonPropertyName("observation.labelMode")] string LabelMode,
    [property: JsonPropertyName("observation.quickReplyMode")] string QuickReplyMode,
    [property: JsonPropertyName("historySync.delivery")] ConfigurationSource? HistorySyncDelivery = null);
public sealed record ConfigurationRevisions(long Team, long Project, long Connection);
public sealed record ConfigurationApplication(long DesiredGeneration, long AppliedGeneration, string Status);
public sealed record ConnectionConfigurationView(EffectiveConnectionConfiguration Effective, ConnectionConfigurationOverrides Overrides, ConfigurationSources Sources, HistorySyncPolicy RequestedHistory, ConfigurationRevisions Revisions, string? HistoryConsent = null, ConfigurationApplication? Application = null);
public sealed record UpdateConnectionRequest(ConnectionConfigurationPatch Configuration, long Revision);

public sealed class ConfigurationResource : Resource
{
    private readonly string? projectId;
    internal ConfigurationResource(HttpTransport http, string? projectId) : base(http) => this.projectId = projectId;
    public async Task<ApiResponse<ConnectionConfigurationView>> RetrieveAsync(RequestOptions? options = null)
    {
        var response = await ExistingContractCodec.Request<DataEnvelope<ConnectionConfigurationView>>(Http, HttpMethod.Get, "/platform/connection-configuration", options: options, query: Query(projectId is null ? null : new { projectId }));
        return new(response.Data.Data, response.Metadata);
    }
    public async Task<ApiResponse<ConnectionConfigurationView>> UpdateAsync(UpdateConfigurationRequest body, RequestOptions? options = null)
    {
        var captured = ConfigurationContract.Capture(new { body.Configuration, body.Revision, projectId }, body.Configuration, out var intent);
        var response = await ExistingContractCodec.Request<DataEnvelope<ConnectionConfigurationView>>(Http, HttpMethod.Put, "/platform/connection-configuration", captured, ExistingContractCodec.Options(options, intent));
        return new(response.Data.Data, response.Metadata);
    }
}
public sealed record UpdateConfigurationRequest(ConnectionConfigurationPatch Configuration, long Revision);

