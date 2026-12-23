using System.Text.Encodings.Web;
using System.Text.Json;
namespace Polymorfa.Sdk;

internal sealed record CampaignCapturedBody(byte[] Bytes);
internal static class CampaignContractCodec
{
    // New contract helpers capture their own compact UTF-8 bytes once. Legacy transport
    // callers retain HttpTransport.Json's established escaping policy.
    private static readonly JsonSerializerOptions WireJson = new(HttpTransport.Json) { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    internal static byte[] Encode(JsonElement value) => JsonSerializer.SerializeToUtf8Bytes(value, WireJson);
    internal static async Task<ApiResponse<T>> Request<T>(HttpTransport http, HttpMethod method, string path, object? body = null, RequestOptions? options = null, IReadOnlyList<KeyValuePair<string, string>>? query = null)
    {
        var captured = body is null ? null : new CampaignCapturedBody(Encode((JsonElement)body));
        var response = await http.RequestAsync<JsonElement>(method, path, captured, options, query).ConfigureAwait(false);
        try
        {
            if (response.Metadata.Status != 200 || response.Metadata.Headers.GetValueOrDefault("content-type")?.Split(';')[0].Trim() is not string mime || !mime.Equals("application/json", StringComparison.OrdinalIgnoreCase)) throw new JsonException();
            ResponseShape.Check(response.Data, typeof(T), false);
            return new(response.Data.Deserialize<T>(HttpTransport.Json) ?? throw new JsonException(), response.Metadata);
        }
        catch (Exception error) when (error is JsonException or InvalidOperationException)
        {
            throw new PolymorfaServerException("Invalid API response structure.", "invalid_response", response.Metadata);
        }
    }
}
