namespace Polymorfa.Sdk;

public sealed record MediaDimensions(uint Width, uint Height);
public sealed record WhatsAppMediaSendMetadata
{
    public string? Mimetype { get; init; }
    public byte[]? Thumbnail { get; init; }
    public MediaDimensions? Dimensions { get; init; }
    public uint? Seconds { get; init; }
    public byte[]? Waveform { get; init; }
    public ulong? MediaKeyTimestamp { get; init; }
    /// <summary>Stickers only. Required as <see cref="StickerType.Lottie"/> when the MIME type is <c>application/was</c>.</summary>
    public StickerType? StickerType { get; init; }
    public override string ToString() => "WhatsAppMediaSendMetadata(redacted)";
}
/// <summary>Media you encrypted and uploaded yourself. Sending it gives Polymorfa the <c>MediaKey</c> that decrypts the file. Use <see cref="ToSignalDescriptor"/> to send through the Signal service instead.</summary>
public sealed record WhatsAppMediaSendDescriptor(string DirectPath, byte[] MediaKey, byte[] FileSha256, byte[] FileEncSha256, long FileLength, string MimeType, string Url)
{
    public byte[]? Thumbnail { get; init; }
    public uint? Width { get; init; }
    public uint? Height { get; init; }
    public uint? Seconds { get; init; }
    public byte[]? Waveform { get; init; }
    public ulong? MediaKeyTimestamp { get; init; }
    /// <summary>Stickers only.</summary>
    public StickerType? StickerType { get; init; }
    public override string ToString() => "WhatsAppMediaSendDescriptor(redacted)";
    public void Validate(WhatsAppUploadMediaType kind)
    {
        static PolymorfaConfigurationException Invalid(string name) => new($"Invalid media descriptor {name}.");
        if (DirectPath is null || Url is null || MediaKey is null || FileSha256 is null || FileEncSha256 is null) throw Invalid("required fields");
        if (string.IsNullOrEmpty(MimeType) || MimeType.Length > 255 || MimeType.Any(c => c < 32 || c > 126)) throw Invalid("mimetype");
        if (DirectPath.Length > 2048 || !DirectPath.StartsWith('/') || DirectPath.StartsWith("//", StringComparison.Ordinal) || DirectPath.Any(c => c < 33 || c > 126)) throw Invalid("directPath");
        if (Url.Length > 2048 || !Url.StartsWith("https://", StringComparison.Ordinal) || Url.Any(c => c < 33 || c > 126)) throw Invalid("url");
        if (FileLength is < 1 or > 2147483648 || MediaKey.Length != 32 || FileSha256.Length != 32 || FileEncSha256.Length != 32) throw Invalid("length, hashes or key");
        if (Width.HasValue != Height.HasValue || Width is 0 or > 65536 || Height is 0 or > 65536) throw Invalid("dimensions");
        if (Seconds > 86400 || MediaKeyTimestamp is 0 or > 1099511627776) throw Invalid("timing");
        var audio = kind is WhatsAppUploadMediaType.Audio or WhatsAppUploadMediaType.Ptt;
        if (Thumbnail is not null && (Thumbnail.Length > 16384 || audio || kind == WhatsAppUploadMediaType.Sticker)) throw Invalid("thumbnail");
        if (Width.HasValue && (audio || kind == WhatsAppUploadMediaType.Document)) throw Invalid("dimensions");
        if (Seconds.HasValue && !audio && kind != WhatsAppUploadMediaType.Video) throw Invalid("seconds");
        if (Waveform is not null && (Waveform.Length is < 64 or > 192 || !audio)) throw Invalid("waveform");
        if (kind != WhatsAppUploadMediaType.Sticker) { if (StickerType.HasValue) throw Invalid("stickerType"); return; }
        var lottie = Polymorfa.Sdk.StickerType.Lottie;
        if (MimeType switch { "image/webp" => StickerType == lottie, "application/was" => StickerType != lottie, _ => true }) throw Invalid("stickerType");
    }
    public SignalMediaDescriptor ToSignalDescriptor(WhatsAppUploadMediaType kind, string? caption = null, string? fileName = null)
    {
        Validate(kind); if (Thumbnail is not null || Waveform is not null || StickerType.HasValue) throw new PolymorfaConfigurationException("The Signal service does not accept thumbnail, waveform or sticker type metadata.");
        return new(kind == WhatsAppUploadMediaType.Ptt ? "audio" : WhatsAppMedia.UploadKind(kind), DirectPath, MediaKey.ToArray(), FileSha256.ToArray(), FileEncSha256.ToArray(), (ulong)FileLength, MimeType) { Url = Url, Caption = caption, FileName = fileName, Width = Width, Height = Height, Seconds = Seconds, MediaKeyTimestamp = MediaKeyTimestamp is { } timestamp ? (long)timestamp : null, Ptt = kind is WhatsAppUploadMediaType.Audio or WhatsAppUploadMediaType.Ptt ? kind == WhatsAppUploadMediaType.Ptt : null };
    }
}
/// <summary>Set exactly one of <c>Url</c>, <c>Base64</c> and <c>Descriptor</c>. Up to 10 <c>Emojis</c> describe the sticker.</summary>
public sealed record StickerMessage(string? Url = null, string? Base64 = null, WhatsAppMediaSendDescriptor? Descriptor = null, IReadOnlyList<string>? Emojis = null, string? AccessibilityLabel = null)
{
    internal void Validate()
    {
        if ((Url is null ? 0 : 1) + (Base64 is null ? 0 : 1) + (Descriptor is null ? 0 : 1) != 1) throw new PolymorfaConfigurationException("A sticker needs exactly one of Url, Base64 or Descriptor.");
        if (Url is { Length: 0 or > 4096 } || Base64 is { Length: 0 or > 28_000_000 }) throw new PolymorfaConfigurationException("Invalid sticker source.");
        if (Emojis is { } emojis && (emojis.Count > 10 || emojis.Any(string.IsNullOrEmpty))) throw new PolymorfaConfigurationException("A sticker accepts at most 10 non-empty emojis.");
        Descriptor?.Validate(WhatsAppUploadMediaType.Sticker);
    }
}
public sealed record StickerContent(StickerMessage Sticker) : MessageContent;
/// <summary>An image source. Set exactly one of <c>Url</c> and <c>Base64</c>.</summary>
public sealed record StickerSource(string? Url = null, string? Base64 = null);
/// <summary>One sticker. Give a source for a pack Polymorfa builds, or <c>FileName</c> and <c>StickerType</c> for a pack you uploaded.</summary>
public sealed record StickerPackItem(string? Url = null, string? Base64 = null, string? FileName = null, StickerType? StickerType = null, IReadOnlyList<string>? Emojis = null, string? AccessibilityLabel = null);
/// <summary>A sticker pack. Create one with <see cref="Build"/>, <see cref="FromUpload"/> or <see cref="Forward"/>.</summary>
public sealed record StickerPackMessage(string? Id = null, string? Name = null, string? Publisher = null, IReadOnlyList<StickerPackItem>? Items = null, string? Description = null, string? Caption = null, StickerSource? TrayIcon = null, WhatsAppMediaSendDescriptor? Descriptor = null, string? TrayIconFileName = null, WhatsAppMediaSendDescriptor? ThumbnailDescriptor = null, string? ForwardMedia = null)
{
    /// <summary>Polymorfa downloads the stickers and builds the pack.</summary>
    public static StickerPackMessage Build(string id, string name, string publisher, IReadOnlyList<StickerPackItem> items, StickerSource? trayIcon = null, string? description = null, string? caption = null) => new(id, name, publisher, items, description, caption, trayIcon);
    /// <summary>Sends a pack archive (<c>application/zip</c>) you already encrypted and uploaded.</summary>
    public static StickerPackMessage FromUpload(string id, string name, string publisher, IReadOnlyList<StickerPackItem> items, WhatsAppMediaSendDescriptor descriptor, string? trayIconFileName = null, WhatsAppMediaSendDescriptor? thumbnailDescriptor = null, string? description = null, string? caption = null) => new(id, name, publisher, items, description, caption, Descriptor: descriptor, TrayIconFileName: trayIconFileName, ThumbnailDescriptor: thumbnailDescriptor);
    /// <summary>Forwards a pack using the media descriptor of a received sticker pack message.</summary>
    public static StickerPackMessage Forward(string forwardMedia) => new(ForwardMedia: forwardMedia);
    public override string ToString() => "StickerPackMessage(redacted)";
}
public sealed record StickerPackContent(StickerPackMessage StickerPack) : MessageContent;
public static partial class WhatsAppMedia
{
    public static WhatsAppMediaSendDescriptor ToSendDescriptor(EncryptedWhatsAppMediaInfo info, WhatsAppUploadLocation location, WhatsAppMediaSendMetadata? metadata = null)
    {
        metadata ??= new(); var descriptor = new WhatsAppMediaSendDescriptor(location.DirectPath, info.MediaKey.ToArray(), info.FileSha256.ToArray(), info.FileEncSha256.ToArray(), info.FileLength, metadata.Mimetype ?? info.Mimetype ?? "", location.Url) { Thumbnail = metadata.Thumbnail?.ToArray(), Width = metadata.Dimensions?.Width, Height = metadata.Dimensions?.Height, Seconds = metadata.Seconds, Waveform = metadata.Waveform?.ToArray(), MediaKeyTimestamp = metadata.MediaKeyTimestamp, StickerType = metadata.StickerType }; descriptor.Validate(info.MediaType); return descriptor;
    }
}
