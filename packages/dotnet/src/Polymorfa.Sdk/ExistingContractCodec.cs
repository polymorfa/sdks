using System.Text.Json;

namespace Polymorfa.Sdk;

// Existing endpoints have distinct envelopes and optional fields. Keep their
// policy separate from the stricter campaign codec, which rejects nulls.
internal static class ExistingContractCodec
{
    internal static RequestOptions Options(RequestOptions? options, bool intent = false)
    {
        if (options?.ApiVersion is { Length: 0 }) throw new PolymorfaConfigurationException("Invalid apiVersion.");
        return (options ?? new()) with { ApiVersion = options?.ApiVersion ?? (intent ? WhatsAppMediaResource.CustomerOwnedApiVersion : null) };
    }
    internal static CampaignCapturedBody Capture(object body) => new(CampaignContractCodec.Encode(CampaignContractValidation.Capture(body)));
    internal static async Task<ApiResponse<T>> Request<T>(HttpTransport http, HttpMethod method, string path, object? body = null, RequestOptions? options = null, IReadOnlyList<KeyValuePair<string, string>>? query = null, bool nullableData = false, int status = 200)
    {
        var response = await http.RequestAsync<JsonElement>(method, path, body, Options(options), query).ConfigureAwait(false);
        return Decode<T>(response, nullableData, status);
    }
    internal static ApiResponse<T> Decode<T>(ApiResponse<JsonElement> response, bool nullableData = false, int status = 200)
    {
        try
        {
            CheckMetadata(response.Metadata, status);
            ResponseShape.Check(response.Data, typeof(T), false, nullableData);
            return new(response.Data.Deserialize<T>(HttpTransport.Json) ?? throw new JsonException(), response.Metadata);
        }
        catch (Exception error) when (error is JsonException or InvalidOperationException or KeyNotFoundException or FormatException or OverflowException)
        {
            throw new PolymorfaServerException("Invalid API response structure.", "invalid_response", response.Metadata);
        }
    }
    internal static void CheckMetadata(ResponseMetadata metadata, int status = 200)
    {
        if (metadata.Status != status || !string.Equals(metadata.Headers.GetValueOrDefault("content-type")?.Split(';')[0].Trim(), "application/json", StringComparison.OrdinalIgnoreCase)) throw new JsonException();
    }
}
