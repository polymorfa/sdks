using System.Text.Json.Serialization;

namespace Polymorfa.Sdk;

[JsonConverter(typeof(ApiStringConverter<StickerType>))]
public readonly record struct StickerType(string Value) : IApiString
{
    public static StickerType Static => new("static");
    public static StickerType Animated => new("animated");
    public static StickerType Lottie => new("lottie");
    public override string ToString() => Value;
}
/// <summary>WhatsApp media reference for a sticker file. Hashes and the key are Base64. <c>application/was</c> files are <see cref="StickerType.Lottie"/>.</summary>
public sealed record StickerDescriptor(string DirectPath, string MediaKey, string FileSha256, string FileEncSha256, string MimeType, long? FileLength = null, int? Width = null, int? Height = null, StickerType? StickerType = null)
{
    public override string ToString() => "StickerDescriptor(redacted)";
}
/// <summary><c>FileSha256</c> identifies the sticker in every other call. <c>Descriptor</c> is set while the file can be downloaded.</summary>
public sealed record StoredSticker(string FileSha256, bool Favorite, long? LastStickerSentTs = null, string? Media = null, StickerDescriptor? Descriptor = null, StickerType? StickerType = null, IReadOnlyList<string>? Emojis = null, string? AccessibilityLabel = null);
/// <summary><c>Collection</c> is recent (default) or favorite. <c>Limit</c> is 1 to 100 and defaults to 50.</summary>
public sealed record ListStickersParameters(string? Collection = null, int? Limit = null, string? Cursor = null);
public sealed record StickerPage(bool Success, IReadOnlyList<StoredSticker> Data, string? NextCursor);
/// <summary>Adding a favorite needs the sticker's descriptor.</summary>
public sealed record SetStickerFavoriteRequest
{
    public string FileSha256 { get; }
    public bool Favorite { get; }
    public StickerDescriptor? Descriptor { get; }
    private SetStickerFavoriteRequest(string fileSha256, StickerDescriptor? descriptor) { FileSha256 = fileSha256; Favorite = descriptor is not null; Descriptor = descriptor; }
    public static SetStickerFavoriteRequest Add(string fileSha256, StickerDescriptor descriptor) => new(fileSha256, descriptor ?? throw new PolymorfaConfigurationException("Adding a favorite requires a sticker descriptor."));
    public static SetStickerFavoriteRequest Remove(string fileSha256) => new(fileSha256, null);
}
/// <summary><c>LastStickerSentTs</c> is the value returned with the sticker.</summary>
public sealed record RemoveRecentStickerRequest(string FileSha256, long LastStickerSentTs);
public sealed record RequestStickerReuploadRequest([property: JsonPropertyName("fileSha256s")] IReadOnlyList<string> FileSha256s);
public sealed record StickerChange(string Status);
/// <summary>WhatsApp accepted the request. Results arrive later as events.</summary>
public sealed record StickerRequest(string Status, string RequestId);

/// <summary>Recent and favorite stickers of a linked-device Connection.</summary>
public sealed class Stickers : Resource
{
    internal Stickers(HttpTransport http) : base(http) { }
    private static string Path(string connection) => $"/messaging/{E(connection)}/stickers";
    /// <summary>Lists stored stickers. Needs HMS and the messages:read and media:read scopes.</summary>
    public Task<ApiResponse<StickerPage>> ListAsync(string connection, ListStickersParameters? parameters = null, RequestOptions? options = null) => Get<StickerPage>(Path(connection), options, parameters);
    public Task<ApiResponse<SuccessEnvelope<StickerChange>>> SetFavoriteAsync(string connection, SetStickerFavoriteRequest body, RequestOptions? options = null) => Put<SuccessEnvelope<StickerChange>>(Path(connection) + "/favorite", body, options);
    public Task<ApiResponse<SuccessEnvelope<StickerChange>>> RemoveRecentAsync(string connection, RemoveRecentStickerRequest body, RequestOptions? options = null) => Post<SuccessEnvelope<StickerChange>>(Path(connection) + "/recents/remove", body, options);
    /// <summary>Asks the phone to upload up to 100 stickers again. Results arrive as <c>sticker.update</c> events.</summary>
    public Task<ApiResponse<SuccessEnvelope<StickerRequest>>> RequestReuploadAsync(string connection, RequestStickerReuploadRequest body, RequestOptions? options = null) => Post<SuccessEnvelope<StickerRequest>>(Path(connection) + "/reuploads", body, options);
    /// <summary>Asks the phone for its recent stickers. They arrive with <c>history.sync</c>.</summary>
    public Task<ApiResponse<SuccessEnvelope<StickerRequest>>> RequestRecentsAsync(string connection, RequestOptions? options = null) => Post<SuccessEnvelope<StickerRequest>>(Path(connection) + "/recents/bootstrap", null, options);
}
