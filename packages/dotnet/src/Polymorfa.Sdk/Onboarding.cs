namespace Polymorfa.Sdk;

public sealed record EmbeddedSignupResult(string Code, string WabaId, string PhoneNumberId, bool? Coexistence = null, bool? HistorySync = null) { public override string ToString() => "EmbeddedSignupResult(code=redacted)"; }
public sealed record EmbeddedSignupRequest(string QuicklinkId, string? ProjectId = null, EmbeddedSignupResult? Result = null);
public sealed record EmbeddedSignupStage(string Stage);
public sealed class CloudOnboarding : Resource
{
    internal CloudOnboarding(HttpTransport http) : base(http) { }
    public Task<ApiResponse<SuccessEnvelope<EmbeddedSignupStage>>> AdvanceAsync(EmbeddedSignupRequest input, RequestOptions? options = null) { Http.Credential.RequireServer(); return Post<SuccessEnvelope<EmbeddedSignupStage>>("/messaging/cloud-api/embedded-signup", input, options); }
}
public sealed record ProjectObservationPolicy(string ProjectId, string PresenceMode, string TypingMode, string LabelMode, string? QuickReplyMode = null);
public sealed record ConnectionObservationPolicyValues(string PresenceMode, string TypingMode, string LabelMode, string? QuickReplyMode = null);
public sealed record ConnectionObservationPolicy(string ConnectionName, string ProjectId, ConnectionObservationPolicyValues Project, ConnectionObservationPolicyValues Override, ConnectionObservationPolicyValues Effective);
public sealed class ObservationPolicies : Resource
{
    internal ObservationPolicies(HttpTransport http) : base(http) { }
    public Task<ApiResponse<SuccessEnvelope<ProjectObservationPolicy>>> RetrieveForProjectAsync(string projectId, RequestOptions? options = null) => Get<SuccessEnvelope<ProjectObservationPolicy>>("/messaging/projects/" + E(projectId) + "/observation-policy", options);
    public Task<ApiResponse<SuccessEnvelope<ConnectionObservationPolicy>>> RetrieveForConnectionAsync(string connection, RequestOptions? options = null) => Get<SuccessEnvelope<ConnectionObservationPolicy>>("/messaging/" + E(connection) + "/observation-policy", options);
}
public sealed record HybridRoutingPolicyScope(string Scope, string? ProjectId = null, string? Connection = null)
{
    public static HybridRoutingPolicyScope Team() => new("team");
    public static HybridRoutingPolicyScope Project(string projectId) => new("project", projectId);
    public static HybridRoutingPolicyScope ForConnection(string projectId, string connection) => new("connection", projectId, connection);
}
public sealed record HybridRoutingPolicy(string Scope, string Revision, string? Prefer, IReadOnlyList<string> AllowedTransports);
public sealed record SetHybridRoutingPolicyRequest(string ExpectedRevision, [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.Never)] string? Prefer, IReadOnlyList<string> AllowedTransports);
public sealed record HybridLinkState(string Revision, bool Paused, IReadOnlyList<ConnectionStatus> Connections);
public sealed record SetHybridLinkPausedRequest(string ExpectedRevision, bool Paused);
public sealed record HybridLinkPaused(string Revision, bool Paused);
public sealed class HybridLink : Resource
{
    internal HybridLink(HttpTransport http) : base(http) { }
    private Task<ApiResponse<SuccessEnvelope<T>>> Request<T>(HttpMethod method, string path, object? body, object? query, RequestOptions? options) { Http.Credential.RequireServer(); return Http.RequestAsync<SuccessEnvelope<T>>(method, path, body, options, Query(query)); }
    public Task<ApiResponse<SuccessEnvelope<HybridRoutingPolicy>>> GetPolicyAsync(HybridRoutingPolicyScope scope, RequestOptions? options = null) => Request<HybridRoutingPolicy>(HttpMethod.Get, "/messaging/routing/hybrid", null, scope, options);
    public Task<ApiResponse<SuccessEnvelope<HybridRoutingPolicy>>> SetPolicyAsync(HybridRoutingPolicyScope scope, SetHybridRoutingPolicyRequest body, RequestOptions? options = null) => Request<HybridRoutingPolicy>(HttpMethod.Put, "/messaging/routing/hybrid", body, scope, options);
    public Task<ApiResponse<SuccessEnvelope<HybridLinkState>>> StateAsync(string connection, RequestOptions? options = null) => Request<HybridLinkState>(HttpMethod.Get, "/messaging/" + E(connection) + "/hybrid-link", null, null, options);
    public Task<ApiResponse<SuccessEnvelope<HybridLinkPaused>>> SetPausedAsync(string connection, SetHybridLinkPausedRequest body, RequestOptions? options = null) => Request<HybridLinkPaused>(HttpMethod.Put, "/messaging/" + E(connection) + "/hybrid-link", body, null, options);
    public static IReadOnlyDictionary<string, string> GraphTransportHeaders(string transport) => transport is "auto" or "linked_devices" or "official_api" ? new Dictionary<string, string> { ["X-Polymorfa-Transport"] = transport } : throw new PolymorfaValidationException("Invalid Graph transport.", "invalid_parameter");
}
