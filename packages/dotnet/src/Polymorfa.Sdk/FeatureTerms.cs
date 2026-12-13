namespace Polymorfa.Sdk;

/// <summary><c>Kind</c> is team, project, customer or connection.</summary>
public sealed record FeatureTermsScope(string Kind, string Id);
public sealed record FeatureTermsVersion(string Version, string TextDigest, string Locale, string Terms, string Withdrawal, long SettingRevision, string PublishedAt);
public sealed record FeatureTermsAcceptance(string Id, string Action, string Version, string? AcceptedAt, string? WithdrawnAt, string Evidence);
public sealed record FeatureTermsWaiver(string Type, string Trigger, int Days);
/// <summary><c>Current</c> is null while <c>Publication</c> is pending.</summary>
public sealed record FeatureTerms(string Key, string Title, FeatureTermsScope Scope, IReadOnlyList<string> AllowedScopes, FeatureTermsWaiver Waiver, string TermsUrl, string Publication, FeatureTermsVersion? Current, bool Accepted, FeatureTermsAcceptance? Acceptance);
public sealed record FeatureTermsList(IReadOnlyList<FeatureTerms> Items);
/// <summary><c>ScopeKind</c> defaults to team and <c>Locale</c> (en or pt-BR) to en.</summary>
public sealed record ListFeatureTermsParameters(string? ScopeKind = null, string? ScopeId = null, string? Locale = null);
/// <summary>Send the version, digest and locale returned by the list.</summary>
public sealed record AcceptFeatureTermsRequest(FeatureTermsScope Scope, string Version, string TextDigest, string Locale);
public sealed record WithdrawFeatureTermsRequest(FeatureTermsScope Scope);

/// <summary>Terms that some features require before they can be turned on.</summary>
public sealed class FeatureTermsResource : Resource
{
    internal FeatureTermsResource(HttpTransport http) : base(http) { }
    private static string Path(string key) => "/platform/feature-terms/" + E(key);
    public Task<ApiResponse<SuccessEnvelope<FeatureTermsList>>> ListAsync(ListFeatureTermsParameters? parameters = null, RequestOptions? options = null) => Get<SuccessEnvelope<FeatureTermsList>>("/platform/feature-terms", options, parameters);
    /// <summary>Records acceptance. Accepting terms does not turn the feature on.</summary>
    public Task<ApiResponse<SuccessEnvelope<FeatureTermsAcceptance>>> AcceptAsync(string key, AcceptFeatureTermsRequest body, RequestOptions? options = null) => Post<SuccessEnvelope<FeatureTermsAcceptance>>(Path(key) + "/accept", body, options);
    /// <summary>Records a withdrawal. <c>Data</c> is null when nothing was accepted.</summary>
    public Task<ApiResponse<SuccessEnvelope<FeatureTermsAcceptance?>>> WithdrawAsync(string key, WithdrawFeatureTermsRequest body, RequestOptions? options = null) => Post<SuccessEnvelope<FeatureTermsAcceptance?>>(Path(key) + "/withdraw", body, options);
}
