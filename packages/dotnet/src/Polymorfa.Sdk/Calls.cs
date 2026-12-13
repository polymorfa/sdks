using System.Text.RegularExpressions;

namespace Polymorfa.Sdk;

public sealed record PlaceCallRequest(string? Connection = null, string? To = null, IReadOnlyList<string>? Participants = null, string? GroupId = null, bool? Video = null, bool? Exclusive = null, string? Participant = null);
public sealed record PlacedCall(string CallId, string Connection, bool Video);
public sealed record AcceptCallRequest(bool? Exclusive = null, bool? Video = null, string? Participant = null);
public sealed record AcceptedCall(bool Answered, string AnsweredBy, bool Exclusive);
public sealed record RejectIncomingCallRequest(string From);
public sealed record RejectCallRequest(string? Participant = null);
public sealed record LeaveCallRequest(string ConnectionId, string? Participant = null);
public sealed record AddCallParticipantRequest(string To);
/// <summary>Guest and Name are set only in call events and call sockets.</summary>
public sealed record CallParticipant(string Id, bool AudioMuted, bool Video, string State, string? PhoneNumber = null, string? Bsuid = null, string? Username = null, bool? HandRaised = null, bool? Guest = null, string? Name = null);
public sealed record CreateCallLinkRequest(string Connection, bool? Video = null);
public sealed record PreviewCallLinkRequest(string Connection, string Token, bool? Video = null);
public sealed record CreatedCallLink(string Connection, string Token, string Url, bool Video);
public sealed record PreviewedCallLink(string Connection, bool Video, ConversationReference Creator, bool ApprovalRequired, bool IsAdmin);
public sealed record WaitingRoomControl(string RequestId, string Operation, bool? Enabled = null, string? ParticipantId = null)
{
    public string Type => "waiting_room_control";
}
public sealed record WaitingRoomControlRequest(string ConnectionId, WaitingRoomControl Control, string? Participant = null);
public sealed record WaitingRoomControlResult(string Type, string RequestId, bool Ok, string? Code = null);
public sealed record CallReactionRequest(string ConnectionId, string Emoji, string? Participant = null);
public sealed record CallHandRequest(string ConnectionId, bool Raised, string? Participant = null);
public sealed record CheckCallRequest(string Connection, string To);
public sealed record CallPermissionLimit(string Period, long MaxAllowed, long Used, string? ResetsAt);
public sealed record CallPermissionAction(bool Allowed, IReadOnlyList<CallPermissionLimit> Limits);
public sealed record CallPermissionActions(CallPermissionAction? RequestPermission, CallPermissionAction? StartCall);
public record CallPermissionState(string Status, string? ExpiresAt, string? Source, string? UpdatedAt, string? CheckedAt, bool Fresh, CallPermissionActions? Actions);
public sealed record CallPermission(string Status, string? ExpiresAt, string? Source, string? UpdatedAt, string? CheckedAt, bool Fresh, CallPermissionActions? Actions, ConversationReference Conversation) : CallPermissionState(Status, ExpiresAt, Source, UpdatedAt, CheckedAt, Fresh, Actions);
public sealed record CallCheck(bool Allowed, string? Refusal, CallPermissionState? Permission);
public sealed record ConnectionCallSettings(bool CallsEnabled, bool ConferenceMode, string InboundRoute, string? SipTrunkId, bool SipClaim, bool HostCloudApiCalls, long Revision, string? UpdatedAt, bool SimultaneousCalls)
{
    /// <summary>Read-only RFC3339 exclusion end. Null is not a coverage guarantee.</summary>
    public string? SimultaneousCallsCoverageExcludedUntil { get; init; }
}
public sealed record UpdateCallSettingsRequest(bool? CallsEnabled = null, bool? ConferenceMode = null, string? InboundRoute = null, [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)] PatchValue<string> SipTrunkId = default, bool? SipClaim = null, bool? HostCloudApiCalls = null, long? ExpectedRevision = null, bool? SimultaneousCalls = null, bool? AcknowledgeRisk = null)
{
    /// <summary>Published simultaneous-call terms version to accept while turning <c>SimultaneousCalls</c> on. Read it with <c>TeamClient.FeatureTerms.ListAsync</c>.</summary>
    public string? AcceptTerms { get; init; }
    /// <summary>Language of the accepted terms: <c>en</c> (default) or <c>pt-BR</c>.</summary>
    public string? TermsLocale { get; init; }
}
public sealed record CallReportClient(string Sdk, string Version, string Platform);
public sealed record CallQuality(int? RttMs = null, int? JitterMs = null, int? PacketsLost = null, int? PacketsReceived = null, int? Reconnects = null, string? AudioCodec = null, string? VideoCodec = null, string? CandidateType = null);
public sealed record CallReportError(string Code);
public sealed record CallReportRequest(string Kind, string ConnectionId, CallReportClient Client, string? Participant = null, CallQuality? Quality = null, CallReportError? Error = null);

public sealed class Calls
{
    private readonly HttpTransport http;
    internal Calls(HttpTransport http) => this.http = http;
    private static string Path(string id) => $"/messaging/voip/calls/{Uri.EscapeDataString(id)}";
    private static void NonEmpty(string? value, string name) { if (string.IsNullOrWhiteSpace(value)) throw new PolymorfaValidationException($"{name} is required.", "invalid_parameter"); }
    private void Participant(string? value)
    {
        if (value is null) return;
        if (http.Credential.Kind == CredentialKind.ClientToken || !Regex.IsMatch(value, "^[A-Za-z0-9._:@-]{1,128}$")) throw new PolymorfaValidationException("Invalid server participant.", "invalid_parameter");
    }
    private static void Connection(string value) { if (!Regex.IsMatch(value, "^[A-Za-z0-9_-]{8,64}$")) throw new PolymorfaValidationException("Invalid connectionId.", "invalid_parameter"); }
    private void Link(string connection, RequestOptions? options)
    {
        http.Credential.RequireServer(); NonEmpty(connection, "connection");
        if (connection.Length > 128 || options?.IdempotencyKey is not null || options?.Headers?.Keys.Any(key => key.Equals("idempotency-key", StringComparison.OrdinalIgnoreCase)) == true) throw new PolymorfaValidationException("Call links require a connection and do not support idempotency keys.", "invalid_parameter");
    }
    public Task<ApiResponse<SuccessEnvelope<CreatedCallLink>>> CreateCallLinkAsync(CreateCallLinkRequest body, RequestOptions? options = null)
    {
        Link(body.Connection, options); return http.RequestAsync<SuccessEnvelope<CreatedCallLink>>(HttpMethod.Post, "/messaging/voip/call-links", body, (options ?? new()) with { MaxNetworkRetries = 0 });
    }
    public Task<ApiResponse<SuccessEnvelope<PreviewedCallLink>>> PreviewCallLinkAsync(PreviewCallLinkRequest body, RequestOptions? options = null)
    {
        Link(body.Connection, options); if (!Regex.IsMatch(body.Token, "^[A-Za-z0-9_-]{1,256}$")) throw new PolymorfaValidationException("Invalid call-link token.", "invalid_parameter");
        return http.RequestAsync<SuccessEnvelope<PreviewedCallLink>>(HttpMethod.Post, "/messaging/voip/call-links/preview", body, (options ?? new()) with { MaxNetworkRetries = 0 });
    }
    public Task<ApiResponse<SuccessEnvelope<PlacedCall>>> PlaceAsync(PlaceCallRequest body, RequestOptions? options = null)
    {
        if (http.Credential.Kind != CredentialKind.ClientToken) NonEmpty(body.Connection, "connection");
        var count = (body.To is not null ? 1 : 0) + (body.Participants is not null ? 1 : 0) + (body.GroupId is not null ? 1 : 0);
        if (count != 1 || body.To is not null && string.IsNullOrWhiteSpace(body.To) || body.GroupId is not null && string.IsNullOrWhiteSpace(body.GroupId) || body.Participants is { } people && (people.Count is < 2 or > 31 || people.Any(string.IsNullOrWhiteSpace) || people.Distinct().Count() != people.Count)) throw new PolymorfaValidationException("Provide one valid to, participants, or groupId target.", "invalid_parameter");
        Participant(body.Participant); return http.RequestAsync<SuccessEnvelope<PlacedCall>>(HttpMethod.Post, "/messaging/voip/calls", body, options);
    }
    public Task<ApiResponse<SuccessEnvelope<AcceptedCall>>> AcceptAsync(string callId, AcceptCallRequest? body = null, RequestOptions? options = null) { body ??= new(); Participant(body.Participant); return http.RequestAsync<SuccessEnvelope<AcceptedCall>>(HttpMethod.Post, Path(callId) + "/accept", body, options); }
    /// <summary>One page of the Connection's calls, newest first, with the other party's identity. Records are served from the number's data region; client tokens need the read_calls action.</summary>
    public Task<ApiResponse<ConnectionCallsPage>> ListAsync(string connection, ListConnectionCallsParameters? parameters = null, RequestOptions? options = null) => http.RequestAsync<ConnectionCallsPage>(HttpMethod.Get, $"/messaging/{Uri.EscapeDataString(connection)}/calls", null, options, Resource.Query(parameters ?? new()));
    public Task<ApiResponse<SuccessResponse>> RejectIncomingAsync(string connection, string callId, RejectIncomingCallRequest body, RequestOptions? options = null) => http.RequestAsync<SuccessResponse>(HttpMethod.Post, $"/messaging/{Uri.EscapeDataString(connection)}/calls/{Uri.EscapeDataString(callId)}/reject", body, options);
    public Task<ApiResponse<SuccessResponse>> RejectAsync(string callId, RejectCallRequest? body = null, RequestOptions? options = null) { Participant(body?.Participant); return http.RequestAsync<SuccessResponse>(HttpMethod.Post, Path(callId) + "/reject", body?.Participant is null ? null : body, options); }
    public Task<ApiResponse<SuccessResponse>> LeaveAsync(string callId, LeaveCallRequest body, RequestOptions? options = null) { Connection(body.ConnectionId); Participant(body.Participant); return http.RequestAsync<SuccessResponse>(HttpMethod.Post, Path(callId) + "/leave", body, options); }
    public Task<ApiResponse<SuccessResponse>> EndAsync(string callId, RequestOptions? options = null) => http.RequestAsync<SuccessResponse>(HttpMethod.Delete, Path(callId), null, options);
    public Task<ApiResponse<SuccessEnvelope<CallParticipant>>> AddParticipantAsync(string callId, AddCallParticipantRequest body, RequestOptions? options = null) => http.RequestAsync<SuccessEnvelope<CallParticipant>>(HttpMethod.Post, Path(callId) + "/participants", body, options);
    public Task<ApiResponse<SuccessResponse>> RingParticipantAsync(string callId, AddCallParticipantRequest body, RequestOptions? options = null) => http.RequestAsync<SuccessResponse>(HttpMethod.Post, Path(callId) + "/participants/ring", body, options);
    public Task<ApiResponse<SuccessResponse>> SendReactionAsync(string callId, CallReactionRequest body, RequestOptions? options = null)
    {
        Participant(body.Participant); Connection(body.ConnectionId); if (!(new[] { "", "👍", "❤️", "😂", "😮", "😢", "🙏" }).Contains(body.Emoji)) throw new PolymorfaValidationException("Invalid call reaction.", "invalid_parameter");
        return http.RequestAsync<SuccessResponse>(HttpMethod.Post, Path(callId) + "/reaction", body, (options ?? new()) with { MaxNetworkRetries = 0 });
    }
    /// <summary>Reauthorizes through the API. Inspect Data.Data.Ok; unknown outcomes are never replayed.</summary>
    public Task<ApiResponse<SuccessEnvelope<WaitingRoomControlResult>>> ModerateWaitingRoomAsync(string callId, WaitingRoomControlRequest body, RequestOptions? options = null)
    {
        Participant(body.Participant); Connection(body.ConnectionId); Connection(body.Control.RequestId);
        var control = body.Control;
        var valid = control.Operation == "toggle" ? control.Enabled is not null && control.ParticipantId is null : control.Operation is "admit" or "deny" && control.Enabled is null && control.ParticipantId is not null && Regex.IsMatch(control.ParticipantId, @"^[1-9][0-9]{0,18}$", RegexOptions.CultureInvariant);
        if (!valid) throw new PolymorfaValidationException("Invalid waiting-room control.", "invalid_parameter");
        return http.RequestAsync<SuccessEnvelope<WaitingRoomControlResult>>(HttpMethod.Post, Path(callId) + "/waiting-room", body, (options ?? new()) with { MaxNetworkRetries = 0 });
    }
    public Task<ApiResponse<SuccessResponse>> SetHandRaisedAsync(string callId, CallHandRequest body, RequestOptions? options = null) { Participant(body.Participant); Connection(body.ConnectionId); return http.RequestAsync<SuccessResponse>(HttpMethod.Post, Path(callId) + "/hand", body, (options ?? new()) with { MaxNetworkRetries = 0 }); }
    public Task<ApiResponse<SuccessEnvelope<CallPermission>>> RetrieveCallPermissionAsync(string connection, string to, RequestOptions? options = null) { http.Credential.RequireServer(); NonEmpty(connection, "connection"); NonEmpty(to, "to"); return http.RequestAsync<SuccessEnvelope<CallPermission>>(HttpMethod.Get, $"/messaging/{Uri.EscapeDataString(connection)}/call-permissions/{Uri.EscapeDataString(to)}", null, options); }
    public Task<ApiResponse<SuccessEnvelope<CallCheck>>> CheckAsync(CheckCallRequest body, RequestOptions? options = null) { http.Credential.RequireServer(); NonEmpty(body.Connection, "connection"); NonEmpty(body.To, "to"); return http.RequestAsync<SuccessEnvelope<CallCheck>>(HttpMethod.Post, "/messaging/voip/calls/check", body, options); }
    public Task<ApiResponse<SuccessEnvelope<ConnectionCallSettings>>> RetrieveCallSettingsAsync(string connection, RequestOptions? options = null) { http.Credential.RequireServer(); NonEmpty(connection, "connection"); return http.RequestAsync<SuccessEnvelope<ConnectionCallSettings>>(HttpMethod.Get, $"/platform/connections/{Uri.EscapeDataString(connection)}/call-settings", null, options); }
    public Task<ApiResponse<SuccessEnvelope<ConnectionCallSettings>>> UpdateCallSettingsAsync(string connection, UpdateCallSettingsRequest body, RequestOptions? options = null)
    {
        http.Credential.RequireServer(); NonEmpty(connection, "connection");
        if (body.CallsEnabled is null && body.ConferenceMode is null && body.InboundRoute is null && !body.SipTrunkId.IsSpecified && body.SipClaim is null && body.HostCloudApiCalls is null && body.SimultaneousCalls is null || body.ExpectedRevision < 0 || body.InboundRoute is not null && body.InboundRoute is not ("clients" or "sip_trunk")) throw new PolymorfaValidationException("Invalid call settings update.", "invalid_parameter");
        if (body.AcceptTerms is { } terms && (string.IsNullOrWhiteSpace(terms) || terms.Length > 100) || body.TermsLocale is not (null or "en" or "pt-BR")) throw new PolymorfaValidationException("AcceptTerms must be a terms version of 1 to 100 characters and TermsLocale must be en or pt-BR.", "invalid_parameter");
        return http.RequestAsync<SuccessEnvelope<ConnectionCallSettings>>(HttpMethod.Put, $"/platform/connections/{Uri.EscapeDataString(connection)}/call-settings", body, options);
    }
    public Task<ApiResponse<SuccessResponse>> ReportAsync(string callId, CallReportRequest body, RequestOptions? options = null)
    {
        Participant(body.Participant); Connection(body.ConnectionId);
        if (!Regex.IsMatch(body.Client.Sdk, "^[a-z0-9@/._-]{1,32}$") || !Regex.IsMatch(body.Client.Version, "^[0-9]{1,6}\\.[0-9]{1,6}\\.[0-9]{1,6}(?:[-+][0-9A-Za-z.+-]{1,24})?$") || body.Client.Platform is not ("browser" or "node" or "other")) throw new PolymorfaValidationException("Invalid call report client.", "invalid_parameter");
        if (body.Kind == "quality" && body.Quality is { } quality && body.Error is null)
        {
            if (quality == new CallQuality() || quality.RttMs is < 0 or > 60000 || quality.JitterMs is < 0 or > 60000 || quality.PacketsLost < 0 || quality.PacketsReceived < 0 || quality.Reconnects is < 0 or > 1000 || quality.AudioCodec is not null && !Regex.IsMatch(quality.AudioCodec, "^[A-Za-z0-9/.-]{1,32}$") || quality.VideoCodec is not null && !Regex.IsMatch(quality.VideoCodec, "^[A-Za-z0-9/.-]{1,32}$") || quality.CandidateType is not null && quality.CandidateType is not ("host" or "srflx" or "prflx" or "relay")) throw new PolymorfaValidationException("Invalid call quality report.", "invalid_parameter");
        }
        else if (body.Kind != "error" || body.Quality is not null || body.Error?.Code is not ("media_permission_denied" or "device_not_found" or "device_in_use" or "ice_failed" or "negotiation_failed" or "media_timeout" or "reconnect_exhausted" or "token_refresh_failed" or "unsupported_browser" or "other")) throw new PolymorfaValidationException("Invalid call error report.", "invalid_parameter");
        return http.RequestAsync<SuccessResponse>(HttpMethod.Post, Path(callId) + "/reports", body, options);
    }
}
