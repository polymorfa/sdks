/** Exact observed provider references; at least one provider is known. */
export type BrowserWhatsAppMessageIds =
  | { readonly linked_devices: string; readonly official_api?: string }
  | { readonly linked_devices?: string; readonly official_api: string };

import type { BrowserRequest, BrowserResponse } from "../transport.js";

export interface BrowserActionOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly maxNetworkRetries?: number;
  readonly idempotencyKey?: string;
  readonly headers?: Readonly<Record<string, string>>;
}

export interface BrowserSuccessEnvelope<T> {
  readonly success: true;
  readonly data: T;
}

export type BrowserActionResponse<T> = BrowserResponse<T>;

export type BrowserMessageKind =
  | "text"
  | "image"
  | "file"
  | "voice"
  | "video"
  | "sticker"
  | "sticker_pack"
  | "poll"
  | "location"
  | "contact"
  | "request_phone_number"
  | "product"
  | "product_list"
  | "order"
  | "list"
  | "buttons"
  | "address_message"
  | "flow"
  | "call_permission_request";

export interface BrowserQuotedMessage {
  readonly id: string;
  readonly type?: string;
  readonly text?: string;
}

export interface BrowserConversationIdentity {
  readonly id: string;
  readonly phoneNumber?: string;
  readonly bsuid?: string;
  readonly username?: string;
}
export type BrowserConversationReference =
  Partial<BrowserConversationIdentity> &
    (
      | { readonly id: string }
      | { readonly phoneNumber: string }
      | { readonly bsuid: string }
    );
export type BrowserMessageMedia<
  Kind extends "image" | "video" | "file" | "voice" = "image",
> = (
  | { readonly url: string; readonly base64?: never }
  | { readonly url?: never; readonly base64: string }
) & {
  readonly mimeType?: string;
  readonly caption?: string;
} & (Kind extends "file"
    ? {
        readonly filename?: string;
        /** Base64 JPEG of at most 16 KiB. Linked Devices connections only. */
        readonly thumbnail?: string;
      }
    : Kind extends "voice"
      ? { readonly ptt?: boolean }
      : Kind extends "video"
        ? {
            /** Base64 JPEG of at most 16 KiB. Linked Devices connections only. */
            readonly thumbnail?: string;
          }
        : { readonly quality?: "standard" | "hd" });

/** A sticker image given as a public URL or base64 data. */
export type BrowserStickerSource =
  | { readonly url: string; readonly base64?: never }
  | { readonly url?: never; readonly base64: string };

export interface BrowserStickerDetails {
  /** At most 10 emojis that describe the sticker. */
  readonly emojis?: readonly string[];
  /** Text a screen reader announces. */
  readonly accessibilityLabel?: string;
}

export type BrowserStickerPack =
  | {
      readonly id: string;
      readonly name: string;
      readonly publisher: string;
      readonly description?: string;
      readonly caption?: string;
      readonly items: readonly (BrowserStickerSource &
        BrowserStickerDetails & { readonly fileName?: string })[];
      readonly trayIcon?: BrowserStickerSource;
    }
  | {
      /** The `forwardMedia` value of a received pack. */
      readonly forwardMedia: string;
    };

type UnionKeys<T> = T extends T ? keyof T : never;
type ExclusiveUnion<T, All = T> = T extends T
  ? T & { readonly [K in Exclude<UnionKeys<All>, keyof T>]?: never }
  : never;

export type BrowserMessageContent = ExclusiveUnion<
  | { readonly text: string }
  | { readonly image: BrowserMessageMedia }
  | { readonly video: BrowserMessageMedia<"video"> }
  | { readonly voice: BrowserMessageMedia<"voice"> }
  | { readonly file: BrowserMessageMedia<"file"> }
  | { readonly sticker: BrowserStickerSource & BrowserStickerDetails }
  | { readonly stickerPack: BrowserStickerPack }
  | {
      readonly poll: {
        readonly title: string;
        readonly options: readonly string[];
        readonly multiSelect?: boolean;
      };
    }
  | {
      readonly location: {
        readonly lat: number;
        readonly long: number;
        readonly address?: string;
      };
    }
  | { readonly contact: { readonly vcard: string } }
  | { readonly requestPhoneNumber: Readonly<Record<string, never>> }
  | {
      /** Cloud API connections only. Requires the existing send_message grant. */
      readonly callPermissionRequest: {
        /** Why you want to call. The API accepts 1 to 1,024 characters. */
        readonly body: string;
      };
    }
  | { readonly template: Readonly<Record<string, unknown>> }
  | { readonly product: Readonly<Record<string, unknown>> }
  | { readonly productList: Readonly<Record<string, unknown>> }
  | { readonly order: Readonly<Record<string, unknown>> }
  | { readonly list: Readonly<Record<string, unknown>> }
  | { readonly buttons: Readonly<Record<string, unknown>> }
  | { readonly addressMessage: Readonly<Record<string, unknown>> }
  | { readonly flow: Readonly<Record<string, unknown>> }
>;

export interface BrowserSendMessageRequest {
  readonly conversation: BrowserConversationReference;
  readonly content: BrowserMessageContent;
  readonly isForwarded?: boolean;
  readonly mentions?: readonly string[];
  readonly quotedMessage?: BrowserQuotedMessage;
}

export interface BrowserMessageReceipt {
  readonly id: string;
  readonly whatsapp_ids: BrowserWhatsAppMessageIds;
  /** @deprecated Temporary singular reference for older consumers; use `whatsapp_ids`. */
  readonly whatsapp_id?: string;
  readonly conversation: BrowserConversationIdentity;
  readonly timestamp: string;
  readonly status: string;
}

export interface BrowserMessageResult extends BrowserMessageReceipt {
  readonly type: string;
  readonly content: BrowserMessageContent;
  readonly mediaId?: string;
  /** ID of the high-definition original when an image was sent as an HD pair. */
  readonly hdMessageId?: string;
}

export interface BrowserSeenRequest {
  readonly conversation: BrowserConversationReference;
  readonly id: string;
}

export interface BrowserTypingRequest {
  readonly conversation: BrowserConversationReference;
  readonly state: "typing" | "recording" | "paused";
}

export interface BrowserReactionRequest {
  readonly conversation: BrowserConversationReference;
  readonly id: string;
  readonly reaction: string;
}

export interface BrowserStarRequest {
  readonly conversation: BrowserConversationReference;
  readonly id: string;
  readonly star: boolean;
}

export interface BrowserSuccessResponse {
  readonly success: boolean;
  readonly message?: string;
}

export interface BrowserPresenceData {
  readonly desired?: "available" | "unavailable";
  readonly desiredAt?: string;
  readonly lastSent?: "available" | "unavailable";
  readonly lastSentAt?: string;
  readonly authoritative: false;
}

export interface BrowserChatState {
  readonly sender: string;
  readonly state: "composing" | "paused";
  readonly media?: string;
  readonly observedAt: string;
  readonly stale: boolean;
}

export interface BrowserChatPresenceData {
  readonly policy: "off" | "events" | "cache";
  readonly status: "unknown" | "fresh" | "stale";
  readonly unknownReason?: "disabled" | "not_observed" | "suspended";
  readonly available?: boolean;
  readonly lastSeen?: string;
  readonly observedAt?: string;
  readonly subscriptionExpiresAt?: string;
  readonly stale: boolean;
  readonly typingPolicy: "off" | "events" | "cache";
  readonly typingStatus: "unknown" | "fresh" | "stale";
  readonly typingUnknownReason?: "disabled" | "not_observed" | "suspended";
  readonly chatState?: BrowserChatState;
}

export interface BrowserPresenceSubscriptionData {
  readonly status: "SUBSCRIBED";
  readonly expiresAt: string;
}

export interface BrowserContact {
  readonly bsuid?: string;
  readonly phoneNumber?: string;
  readonly name: string;
  readonly pushName: string;
  readonly businessName?: string;
  readonly profileUrl?: string;
  readonly id: string;
  readonly username?: string;
}

export interface BrowserContactCheckResult {
  readonly exists: boolean;
  readonly bsuid?: string;
  readonly phoneNumber?: string;
  readonly id?: string;
  readonly username?: string;
}

export interface BrowserProfilePicture {
  readonly url: string;
}

export interface BrowserPairingCodeRequest {
  readonly phone: string;
}

export interface BrowserPairingCode {
  readonly code: string;
}

export interface BrowserQrCode {
  readonly qr?: string;
  readonly event?: string;
}

export type BrowserRequestOptions = Pick<
  BrowserRequest,
  "signal" | "timeoutMs" | "maxNetworkRetries" | "idempotencyKey" | "headers"
>;

/** A group member. `id` is the stable Polymorfa user ID. */
export interface BrowserGroupParticipant {
  readonly id: string;
  readonly phoneNumber?: string;
  readonly bsuid?: string;
  readonly username?: string;
  readonly isAdmin: boolean;
  readonly isSuperAdmin: boolean;
}

/** A WhatsApp group as the API reports it. The API reports no settings state. */
export interface BrowserGroup {
  /** Opaque Polymorfa group ID; also the group conversation's ID. */
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly ownerId: string;
  /** Unix seconds. */
  readonly createdAt: number;
  readonly participants: readonly BrowserGroupParticipant[];
}

export interface BrowserGroupInviteInfo {
  readonly id: string;
  readonly subject: string;
  readonly creatorId: string;
  readonly createdAt: number;
  readonly size: number;
  readonly participants: readonly BrowserGroupParticipant[];
}

export interface BrowserGroupInviteCode {
  readonly code: string;
}

export interface BrowserCreateGroupRequest {
  readonly name: string;
  /** 1 to 256 stable user IDs. */
  readonly participants: readonly string[];
}

/** Who may add participants. */
export type BrowserGroupMemberAddMode = "admin_add" | "all_member_add";

/** The other party on a call: user ID, phone number or username. */
export interface BrowserCallPeer {
  readonly id?: string;
  readonly phoneNumber?: string;
  readonly username?: string;
}

/** One call on a Connection, as `GET /messaging/{connection}/calls` returns it. */
export interface BrowserCallRecord {
  readonly callId: string;
  readonly projectId: string;
  readonly connectionId: string;
  readonly direction: "inbound" | "outbound";
  readonly upstream: "linked_device" | "cloud_api";
  readonly outcome:
    "answered" | "missed" | "declined" | "failed" | "in_progress";
  readonly state: "offered" | "accepted" | "rejected" | "missed" | "ended";
  readonly hasVideo: boolean;
  /** Null when the call did not report the other party. */
  readonly peer: BrowserCallPeer | null;
  readonly startedAt: string;
  readonly connectedAt: string | null;
  readonly endedAt: string | null;
  readonly durationSeconds: number | null;
  readonly endReason: string | null;
}

export interface BrowserListCallsParams {
  readonly cursor?: string;
  /** 1 to 100; default 25. */
  readonly limit?: number;
  readonly direction?: "inbound" | "outbound";
  readonly outcome?: BrowserCallRecord["outcome"];
  readonly since?: string;
  readonly until?: string;
}

export interface BrowserCallPage {
  readonly success: true;
  readonly data: readonly BrowserCallRecord[];
  readonly nextCursor: string | null;
}
