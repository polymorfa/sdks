import { PolymorfaConfigurationError } from "../errors.js";
import type {
  EncryptedWhatsAppMediaInfo,
  WhatsAppUploadMediaType,
} from "./encrypt.js";
import type { WhatsAppUploadLocation } from "./upload.js";
import { contractFields } from "../campaign-contract-validation.js";

export type StickerType = "static" | "animated" | "lottie";

interface MediaDescriptorBase {
  readonly directPath: string;
  /** Base64 key that decrypts the file. Never log it. */
  readonly mediaKey: string;
  readonly fileSha256: string;
  readonly fileEncSha256: string;
  readonly fileLength: number;
  readonly url: string;
  /** Unix seconds. */
  readonly mediaKeyTimestamp?: number;
}

/** Pixels, 1 to 65536. Set both or neither. */
interface MediaDescriptorSize {
  readonly width?: number;
  readonly height?: number;
}

interface MediaDescriptorThumbnail {
  /** Base64 JPEG of at most 16 KiB. Linked Devices connections only. */
  readonly thumbnail?: string;
}

/**
 * Media you encrypted and uploaded yourself. Binary fields are standard
 * base64. Sending a descriptor gives Polymorfa the `mediaKey` that decrypts
 * the file.
 */
export interface ImageMediaDescriptor
  extends MediaDescriptorBase, MediaDescriptorSize, MediaDescriptorThumbnail {
  readonly mimeType: string;
}

export interface VideoMediaDescriptor
  extends MediaDescriptorBase, MediaDescriptorSize, MediaDescriptorThumbnail {
  readonly mimeType: string;
  /** Duration in whole seconds. */
  readonly seconds?: number;
}

export interface FileMediaDescriptor
  extends MediaDescriptorBase, MediaDescriptorThumbnail {
  readonly mimeType: string;
}

export interface VoiceMediaDescriptor extends MediaDescriptorBase {
  readonly mimeType: string;
  /** Duration in whole seconds. */
  readonly seconds?: number;
  /** Voice-note waveform, base64 of 64 to 192 bytes. */
  readonly waveform?: string;
}

export type StickerMediaDescriptor = MediaDescriptorBase &
  MediaDescriptorSize &
  (
    | {
        readonly mimeType: "image/webp";
        readonly stickerType?: "static" | "animated";
      }
    | { readonly mimeType: "application/was"; readonly stickerType: "lottie" }
  );

export interface StickerPackMediaDescriptor extends MediaDescriptorBase {
  readonly mimeType: "application/zip";
}

export interface StickerPackThumbnailDescriptor
  extends MediaDescriptorBase, MediaDescriptorSize {
  readonly mimeType: "image/png";
}

interface DescriptorByMediaType {
  readonly image: ImageMediaDescriptor;
  readonly video: VideoMediaDescriptor;
  readonly audio: VoiceMediaDescriptor;
  readonly ptt: VoiceMediaDescriptor;
  readonly document: FileMediaDescriptor;
  readonly sticker: StickerMediaDescriptor;
}

/** The send descriptor for one upload media type. */
export type WhatsAppMediaSendDescriptor<
  MediaType extends WhatsAppUploadMediaType = WhatsAppUploadMediaType,
> = DescriptorByMediaType[MediaType];

export interface WhatsAppMediaSendMetadata {
  /** Overrides the mimetype recorded at encryption time. */
  readonly mimetype?: string;
  /** JPEG preview for an image, video or document. */
  readonly thumbnail?: Uint8Array;
  readonly width?: number;
  readonly height?: number;
  readonly seconds?: number;
  readonly waveform?: Uint8Array;
  readonly mediaKeyTimestamp?: number;
  /** Stickers only. Required as `lottie` when the MIME type is `application/was`. */
  readonly stickerType?: StickerType;
}

const STICKER_SOURCES = ["url", "base64", "descriptor"];
const STICKER_TYPES: Readonly<Record<string, readonly StickerType[]>> = {
  "image/webp": ["static", "animated"],
  "application/was": ["lottie"],
};

function invalidSticker(field: string): never {
  throw new PolymorfaConfigurationError(`Invalid ${field}.`, field);
}

/** @internal Checks a sticker before it is sent. */
export function validateStickerContent(value: unknown): void {
  const sticker = contractFields(
    value,
    [...STICKER_SOURCES, "emojis", "accessibilityLabel"],
    [],
    "sticker",
  );
  if (STICKER_SOURCES.filter((key) => sticker[key] !== undefined).length !== 1)
    throw new PolymorfaConfigurationError(
      "A sticker needs exactly one of url, base64 or descriptor.",
      "sticker",
    );
  for (const [key, limit] of [
    ["url", 4096],
    ["base64", 28_000_000],
  ] as const) {
    const source = sticker[key];
    if (
      source !== undefined &&
      (typeof source !== "string" || !source || source.length > limit)
    )
      invalidSticker(`sticker.${key}`);
  }
  const { emojis, accessibilityLabel } = sticker;
  if (
    emojis !== undefined &&
    (!Array.isArray(emojis) ||
      emojis.length > 10 ||
      emojis.some((emoji) => typeof emoji !== "string" || !emoji))
  )
    invalidSticker("sticker.emojis");
  if (
    accessibilityLabel !== undefined &&
    typeof accessibilityLabel !== "string"
  )
    invalidSticker("sticker.accessibilityLabel");
  if (sticker.descriptor !== undefined)
    validateStickerDescriptor(sticker.descriptor);
}

function validateStickerDescriptor(value: unknown): void {
  const required = [
    "directPath",
    "mediaKey",
    "fileSha256",
    "fileEncSha256",
    "fileLength",
    "mimeType",
    "url",
  ];
  const d = contractFields(
    value,
    [...required, "width", "height", "mediaKeyTimestamp", "stickerType"],
    required,
    "sticker.descriptor",
  );
  const bytes = (key: string): Uint8Array => {
    const value = d[key];
    if (typeof value !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(value))
      throw new PolymorfaConfigurationError(
        "Invalid sticker cryptographic field.",
        key,
      );
    return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  };
  for (const key of ["width", "height", "mediaKeyTimestamp"])
    if (Object.hasOwn(d, key) && typeof d[key] !== "number")
      throw new PolymorfaConfigurationError("Invalid sticker metadata.", key);
  if (Object.hasOwn(d, "stickerType") && typeof d.stickerType !== "string")
    throw new PolymorfaConfigurationError(
      "Invalid sticker type.",
      "stickerType",
    );
  toWhatsAppMediaSendDescriptor(
    {
      mediaType: "sticker",
      mediaKey: bytes("mediaKey"),
      fileSha256: bytes("fileSha256"),
      fileEncSha256: bytes("fileEncSha256"),
      fileLength: d.fileLength as number,
      encryptedLength: 0,
      directPath: d.directPath as string,
      url: d.url as string,
      mimetype: d.mimeType as string,
    },
    {
      ...(Object.hasOwn(d, "width") ? { width: d.width as number } : {}),
      ...(Object.hasOwn(d, "height") ? { height: d.height as number } : {}),
      ...(Object.hasOwn(d, "mediaKeyTimestamp")
        ? { mediaKeyTimestamp: d.mediaKeyTimestamp as number }
        : {}),
      ...(Object.hasOwn(d, "stickerType")
        ? { stickerType: d.stickerType as StickerType }
        : {}),
    },
  );
}

/** Metadata each media type accepts besides the MIME type and key timestamp. */
const METADATA: Readonly<Record<WhatsAppUploadMediaType, readonly string[]>> = {
  image: ["thumbnail", "width", "height"],
  video: ["thumbnail", "width", "height", "seconds"],
  document: ["thumbnail"],
  audio: ["seconds", "waveform"],
  ptt: ["seconds", "waveform"],
  sticker: ["width", "height", "stickerType"],
};

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function nonNegativeInteger(
  value: number | undefined,
  name: string,
): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new PolymorfaConfigurationError(
      `${name} must be a non-negative integer.`,
      name,
    );
  }
  return value;
}

/**
 * Builds the send descriptor from an upload result (or any encryption result
 * plus location) and optional display metadata.
 */
export function toWhatsAppMediaSendDescriptor<
  MediaType extends WhatsAppUploadMediaType,
>(
  upload: EncryptedWhatsAppMediaInfo<MediaType> & WhatsAppUploadLocation,
  metadata: WhatsAppMediaSendMetadata = {},
): WhatsAppMediaSendDescriptor<MediaType> {
  for (const name of [
    "thumbnail",
    "width",
    "height",
    "seconds",
    "waveform",
    "stickerType",
  ] as const)
    if (
      metadata[name] !== undefined &&
      !METADATA[upload.mediaType].includes(name)
    )
      throw new PolymorfaConfigurationError(
        `${name} is not valid for ${upload.mediaType} media.`,
        name,
      );
  const mimetype = metadata.mimetype ?? upload.mimetype;
  if (
    typeof mimetype !== "string" ||
    mimetype.length === 0 ||
    mimetype.length > 255 ||
    !/^[ -~]+$/.test(mimetype)
  ) {
    throw new PolymorfaConfigurationError(
      "mimetype is required; pass it when encrypting or here.",
      "mimetype",
    );
  }
  if (
    typeof upload.directPath !== "string" ||
    upload.directPath.length > 2048 ||
    !/^\/(?!\/)[!-~]+$/.test(upload.directPath)
  ) {
    throw new PolymorfaConfigurationError(
      "The upload result has no directPath.",
      "directPath",
    );
  }
  if (
    typeof upload.url !== "string" ||
    upload.url.length > 2048 ||
    !/^https:\/\/[!-~]+$/.test(upload.url)
  ) {
    throw new PolymorfaConfigurationError(
      "The upload result has no HTTPS media URL.",
      "url",
    );
  }
  if (
    !Number.isSafeInteger(upload.fileLength) ||
    upload.fileLength < 1 ||
    upload.fileLength > 2 ** 31
  ) {
    throw new PolymorfaConfigurationError(
      "fileLength must be between 1 and 2147483648 bytes.",
      "fileLength",
    );
  }
  for (const [name, bytes] of [
    ["mediaKey", upload.mediaKey],
    ["fileSha256", upload.fileSha256],
    ["fileEncSha256", upload.fileEncSha256],
  ] as const) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== 32)
      throw new PolymorfaConfigurationError(`${name} must be 32 bytes.`, name);
  }
  const width = nonNegativeInteger(metadata.width, "width");
  const height = nonNegativeInteger(metadata.height, "height");
  const seconds = nonNegativeInteger(metadata.seconds, "seconds");
  if (
    (width === undefined) !== (height === undefined) ||
    (width !== undefined && (width < 1 || width > 65_536)) ||
    (height !== undefined && (height < 1 || height > 65_536))
  ) {
    throw new PolymorfaConfigurationError(
      "Send width and height together, between 1 and 65536 pixels.",
      "width",
    );
  }
  if (seconds !== undefined && seconds > 86_400)
    throw new PolymorfaConfigurationError(
      "seconds must not exceed 86400.",
      "seconds",
    );
  if (metadata.thumbnail !== undefined && metadata.thumbnail.length > 16 * 1024)
    throw new PolymorfaConfigurationError(
      "thumbnail must not exceed 16384 bytes.",
      "thumbnail",
    );
  if (
    metadata.waveform !== undefined &&
    (metadata.waveform.length < 64 || metadata.waveform.length > 192)
  )
    throw new PolymorfaConfigurationError(
      "waveform must contain 64 to 192 bytes.",
      "waveform",
    );
  const mediaKeyTimestamp = nonNegativeInteger(
    metadata.mediaKeyTimestamp,
    "mediaKeyTimestamp",
  );
  if (
    mediaKeyTimestamp !== undefined &&
    (mediaKeyTimestamp < 1 || mediaKeyTimestamp > 2 ** 40)
  )
    throw new PolymorfaConfigurationError(
      "mediaKeyTimestamp is outside the permitted range.",
      "mediaKeyTimestamp",
    );
  const { stickerType } = metadata;
  if (upload.mediaType === "sticker") {
    const types = Object.hasOwn(STICKER_TYPES, mimetype)
      ? STICKER_TYPES[mimetype]!
      : undefined;
    if (types === undefined)
      throw new PolymorfaConfigurationError(
        "A sticker must be image/webp or application/was.",
        "mimetype",
      );
    if (
      stickerType === undefined
        ? mimetype === "application/was"
        : !types.includes(stickerType)
    )
      throw new PolymorfaConfigurationError(
        `stickerType must be ${types.join(" or ")} for ${mimetype}.`,
        "stickerType",
      );
  }
  return Object.freeze({
    directPath: upload.directPath,
    mediaKey: base64(upload.mediaKey),
    fileSha256: base64(upload.fileSha256),
    fileEncSha256: base64(upload.fileEncSha256),
    fileLength: upload.fileLength,
    mimeType: mimetype,
    url: upload.url,
    ...(metadata.thumbnail === undefined
      ? {}
      : { thumbnail: base64(metadata.thumbnail) }),
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
    ...(seconds === undefined ? {} : { seconds }),
    ...(metadata.waveform === undefined
      ? {}
      : { waveform: base64(metadata.waveform) }),
    ...(mediaKeyTimestamp === undefined ? {} : { mediaKeyTimestamp }),
    ...(stickerType === undefined ? {} : { stickerType }),
  }) as WhatsAppMediaSendDescriptor<MediaType>;
}
