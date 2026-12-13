import type { HttpTransport } from "../transport/http.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import type { StickerType } from "../media/send-descriptor.js";
import { unwrapResponse, type DataEnvelope } from "../platform/response.js";

export type StickerCollection = "recent" | "favorite";

interface StickerDescriptorBase {
  readonly directPath: string;
  readonly mediaKey: string;
  readonly fileSha256: string;
  readonly fileEncSha256: string;
  readonly fileLength?: number;
  readonly width?: number;
  readonly height?: number;
}
/** WhatsApp media reference for a sticker file. */
export type StickerDescriptor = StickerDescriptorBase &
  (
    | {
        readonly mimeType: "image/webp";
        readonly stickerType?: "static" | "animated";
      }
    | { readonly mimeType: "application/was"; readonly stickerType: "lottie" }
  );

export interface StoredSticker {
  /** Base64 SHA-256 of the sticker file. Identifies it in every other call. */
  readonly fileSha256: string;
  readonly favorite: boolean;
  readonly lastStickerSentTs?: number;
  /** Media reference, when the file can still be downloaded. */
  readonly media?: string;
  readonly descriptor?: StickerDescriptor;
  readonly stickerType?: StickerType;
  readonly emojis?: readonly string[];
  readonly accessibilityLabel?: string;
}

export interface ListStickersParams {
  /** Defaults to `recent`. */
  readonly collection?: StickerCollection;
  /** 1 to 100. Defaults to 50. */
  readonly limit?: number;
  /** `nextCursor` from the previous page. */
  readonly cursor?: string;
}
export interface StickerPage {
  readonly success: true;
  readonly data: readonly StoredSticker[];
  readonly nextCursor: string | null;
}

export type SetStickerFavoriteRequest =
  | { readonly fileSha256: string; readonly favorite: false }
  | {
      readonly fileSha256: string;
      readonly favorite: true;
      readonly descriptor: StickerDescriptor;
    };
export interface RemoveRecentStickerRequest {
  readonly fileSha256: string;
  /** The value returned with the sticker. */
  readonly lastStickerSentTs: number;
}
export interface StickerChange {
  readonly status: "applied";
}
/** WhatsApp accepted the request. Results arrive later as events. */
export interface StickerRequest {
  readonly status: "requested";
  readonly requestId: string;
}

/** Recent and favorite stickers of a linked-device Connection. */
export class StickersResource {
  constructor(private readonly transport: HttpTransport) {}

  /** Lists stored stickers. Needs HMS, `messages:read` and `media:read`. */
  list(
    connection: string,
    params: ListStickersParams = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<StickerPage>> {
    return this.transport.request({
      method: "GET",
      path: path(connection),
      query: { ...params },
      ...options,
    });
  }

  /** Adds or removes a favorite. Adding one needs its media descriptor. */
  setFavorite(
    connection: string,
    input: SetStickerFavoriteRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<StickerChange>> {
    return this.#send("PUT", `${path(connection)}/favorite`, input, options);
  }

  removeRecent(
    connection: string,
    input: RemoveRecentStickerRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<StickerChange>> {
    return this.#send(
      "POST",
      `${path(connection)}/recents/remove`,
      input,
      options,
    );
  }

  /**
   * Asks the phone to upload up to 100 stickers again. Per-sticker results
   * arrive as `sticker.update` events.
   */
  requestReupload(
    connection: string,
    input: { readonly fileSha256s: readonly string[] },
    options: RequestOptions = {},
  ): Promise<ApiResponse<StickerRequest>> {
    return this.#send("POST", `${path(connection)}/reuploads`, input, options);
  }

  /** Asks the phone for its recent stickers. They arrive with `history.sync`. */
  requestRecents(
    connection: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<StickerRequest>> {
    return this.#send(
      "POST",
      `${path(connection)}/recents/bootstrap`,
      undefined,
      options,
    );
  }

  #send<T>(
    method: "POST" | "PUT",
    target: string,
    body: unknown,
    options: RequestOptions,
  ): Promise<ApiResponse<T>> {
    return this.transport
      .request<DataEnvelope<T>>({
        method,
        path: target,
        ...(body === undefined ? {} : { body }),
        ...options,
      })
      .then(unwrapResponse);
  }
}

function path(connection: string): string {
  return `/messaging/${encodeURIComponent(connection)}/stickers`;
}
