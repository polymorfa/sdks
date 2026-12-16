using System.Text.Json;

namespace Polymorfa.Sdk;

public sealed record ProjectDeletionAccepted(string CommandId, string OperationId, string Status, int ConnectionsQueued);
public sealed record CreateDataExportRequest(string? Locale = null);
public sealed record CreateDataRightsRequest(string RequestType, string Details, string? Jurisdiction = null, string? Locale = null);
/// <summary>The data Polymorfa holds for the team. <c>Categories</c> and <c>Rights</c> keep the API's open objects.</summary>
public sealed record DataInventory(string Scope, string Locale, IReadOnlyList<string> ActiveRegions, IReadOnlyList<IReadOnlyDictionary<string, JsonElement>> Categories, IReadOnlyList<IReadOnlyDictionary<string, JsonElement>> Rights);
/// <summary>One regional archive of an export. Times are ISO 8601 strings.</summary>
public sealed record DataExportPart(string Id, string JobId, string Region, string Status, long? ByteSize, string? ContentSha256, long RecordCount, IReadOnlyList<IReadOnlyDictionary<string, JsonElement>> FileManifest, long DownloadCount, string? FailureCode, string? ReadyAt, string ExpiresAt);
/// <summary>A data export and its regional parts. Times are ISO 8601 strings.</summary>
public sealed record DataExportJob(string Id, string Scope, string UserId, string? TeamId, string Status, string Locale, string FormatVersion, IReadOnlyList<string> ExpectedRegions, string? FailureCode, string CreatedAt, string? StartedAt, string? CompletedAt, string ExpiresAt, IReadOnlyList<DataExportPart> Parts);
public sealed record DataExportJobList(IReadOnlyList<DataExportJob> Items);
/// <summary>A single-use link to one export part. Pass its token to <c>DownloadPartAsync</c>.</summary>
public sealed record DataExportDownloadLink(string DownloadUrl, string ExpiresAt, string Region, long? ByteSize, string? Sha256, bool SingleUse);
public sealed record DataRightsRequestRecord(string Id, string Scope, string UserId, string? TeamId, string RequestType, string Jurisdiction, string Status, string Details, string ContactEmail, string DueAt, string? ResolutionNote, string? HandledByEmail, string? HandledAt, string CreatedAt, string UpdatedAt);
public sealed record DataRightsRequestList(IReadOnlyList<DataRightsRequestRecord> Items);

public sealed class DataRightsResource : Resource
{
    internal DataRightsResource(HttpTransport http) : base(http) { }

    public Task<ApiResponse<SuccessEnvelope<DataInventory>>> GetInventoryAsync(string? locale = null, RequestOptions? options = null)
        => Get<SuccessEnvelope<DataInventory>>("/platform/data/inventory", options, locale is null ? null : new { locale });

    public Task<ApiResponse<SuccessEnvelope<DataExportJobList>>> ListExportsAsync(RequestOptions? options = null)
        => Get<SuccessEnvelope<DataExportJobList>>("/platform/data/exports", options);

    public Task<ApiResponse<SuccessEnvelope<DataExportJob>>> CreateExportAsync(CreateDataExportRequest? body = null, RequestOptions? options = null)
        => Post<SuccessEnvelope<DataExportJob>>("/platform/data/exports", body ?? new CreateDataExportRequest(), options);

    public Task<ApiResponse<SuccessEnvelope<DataExportJob>>> GetExportAsync(string exportId, RequestOptions? options = null)
        => Get<SuccessEnvelope<DataExportJob>>("/platform/data/exports/" + E(exportId), options);

    public Task<ApiResponse<SuccessEnvelope<DataExportDownloadLink>>> IssueDownloadLinkAsync(string exportId, string partId, RequestOptions? options = null)
        => Post<SuccessEnvelope<DataExportDownloadLink>>($"/platform/data/exports/{E(exportId)}/parts/{E(partId)}/download-link", new { }, options);

    public async Task<ApiResponse<byte[]>> DownloadPartAsync(string exportId, string partId, string token, RequestOptions? options = null)
    {
        options ??= new();
        using var opened = await Http.OpenAsync(
            HttpMethod.Get,
            $"/platform/data/exports/{E(exportId)}/parts/{E(partId)}/download",
            null,
            options,
            "application/zip",
            new[] { new KeyValuePair<string, string>("token", token) }
        ).ConfigureAwait(false);
        var bytes = await Http.ReadBytesAsync(opened.Response, options, opened.Metadata).ConfigureAwait(false);
        return new(bytes, opened.Metadata);
    }

    public Task<ApiResponse<SuccessEnvelope<DataRightsRequestList>>> ListRequestsAsync(RequestOptions? options = null)
        => Get<SuccessEnvelope<DataRightsRequestList>>("/platform/data/requests", options);

    public Task<ApiResponse<SuccessEnvelope<DataRightsRequestRecord>>> CreateRequestAsync(CreateDataRightsRequest body, RequestOptions? options = null)
        => Post<SuccessEnvelope<DataRightsRequestRecord>>("/platform/data/requests", body, options);
}
