using System.Text.Json;

namespace Polymorfa.Sdk;

public sealed record ProjectDeletionAccepted(string CommandId, string OperationId, string Status, int ConnectionsQueued);
public sealed record CreateDataExportRequest(string? Locale = null);
public sealed record CreateDataRightsRequest(string RequestType, string Jurisdiction, string Details, string? Locale = null);

public sealed class DataRightsResource : Resource
{
    internal DataRightsResource(HttpTransport http) : base(http) { }

    public Task<ApiResponse<SuccessEnvelope<JsonElement>>> GetInventoryAsync(string? locale = null, RequestOptions? options = null)
        => Get<SuccessEnvelope<JsonElement>>("/platform/data/inventory", options, locale is null ? null : new { locale });

    public Task<ApiResponse<SuccessEnvelope<JsonElement>>> ListExportsAsync(RequestOptions? options = null)
        => Get<SuccessEnvelope<JsonElement>>("/platform/data/exports", options);

    public Task<ApiResponse<SuccessEnvelope<JsonElement>>> CreateExportAsync(CreateDataExportRequest? body = null, RequestOptions? options = null)
        => Post<SuccessEnvelope<JsonElement>>("/platform/data/exports", body ?? new CreateDataExportRequest(), options);

    public Task<ApiResponse<SuccessEnvelope<JsonElement>>> GetExportAsync(string exportId, RequestOptions? options = null)
        => Get<SuccessEnvelope<JsonElement>>("/platform/data/exports/" + E(exportId), options);

    public Task<ApiResponse<SuccessEnvelope<JsonElement>>> IssueDownloadLinkAsync(string exportId, string partId, RequestOptions? options = null)
        => Post<SuccessEnvelope<JsonElement>>($"/platform/data/exports/{E(exportId)}/parts/{E(partId)}/download-link", new { }, options);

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
        var bytes = await opened.Response.Content.ReadAsByteArrayAsync(options.CancellationToken).ConfigureAwait(false);
        return new(bytes, opened.Metadata);
    }

    public Task<ApiResponse<SuccessEnvelope<JsonElement>>> ListRequestsAsync(RequestOptions? options = null)
        => Get<SuccessEnvelope<JsonElement>>("/platform/data/requests", options);

    public Task<ApiResponse<SuccessEnvelope<JsonElement>>> CreateRequestAsync(CreateDataRightsRequest body, RequestOptions? options = null)
        => Post<SuccessEnvelope<JsonElement>>("/platform/data/requests", body, options);
}
