import type { WhatsAppAccountType } from "./types.js";

/** Initial identity of an isolated simulated account. No real credentials or message content. */
export interface TestingConfiguration {
  profile?: { name?: string; status?: string };
  accountType?: WhatsAppAccountType;
  primaryPlatform?: TestingPrimaryPlatform;
  replyBehavior?: "off" | "echo";
  failureScenario?: "none" | "reject-send";
  historyFixtureId?: string;
}
export type TestingConfigurationField =
  | "profile.name"
  | "profile.status"
  | "accountType"
  | "primaryPlatform"
  | "replyBehavior"
  | "failureScenario"
  | "historyFixtureId";

export interface TestingHistoryMessage {
  id: string;
  senderPhone: string;
  text: string;
  timestamp: number;
  fromMe: boolean;
}

/** Fixture names accepted by `testing.triggerEvent`, in catalog order. */
export const TEST_EVENT_FIXTURES = [
  "message.received",
  "message.ack",
  "message.failed",
  "call.received",
  "call.missed",
  "call.ended",
  "connection.status",
  "connection.restriction_updated",
  "template.status",
] as const;

/** Named test-event fixtures. Each name is the event type it produces. */
export type TestEventFixture = (typeof TEST_EVENT_FIXTURES)[number];

/** Optional payload overrides. Each fixture accepts only the fields it lists. */
export interface TestEventOverrides {
  /** message.received: text body. */
  text?: string;
  /** Peer phone number in E.164 format. */
  from?: string;
  /** message.received: sender display name. */
  pushName?: string;
  /** message.received: send a media message of this type instead of text. */
  mediaType?: "image" | "video" | "audio" | "document" | "sticker";
  /** message.received: media caption (image, video, document). */
  caption?: string;
  /** message.ack: receipt type. */
  ackStatus?: "delivered" | "read" | "played" | "error";
  /** message.ack: Polymorfa message ID the receipt refers to. */
  messageId?: string;
  /** message.failed: sanitized failure class. */
  failureReason?:
    | "invalid_recipient"
    | "connection_not_connected"
    | "ack_timeout"
    | "send_failed"
    | "blocked_by_safety";
  /** call.received, call.ended: video call. */
  video?: boolean;
  /** call.ended: connected duration in seconds. */
  durationSeconds?: number;
  /** call.ended: termination reason. */
  callEndReason?:
    | "user_hangup"
    | "timeout"
    | "lost_connection"
    | "rejected"
    | "call_restricted";
  /** connection.restriction_updated: whether the restriction starts (true) or ends (false). */
  restrictionActive?: boolean;
  /** connection.status: status. */
  status?: "CONNECTING" | "CONNECTED" | "DISCONNECTED";
  /** connection.status: reason. */
  statusReason?:
    | "SCAN_QR"
    | "AUTO_RECONNECT"
    | "FAILED"
    | "MANUAL_STOP"
    | "QR_TIMEOUT"
    | "LOGGED_OUT"
    | "TEMPORARY_BAN"
    | "STREAM_ERROR";
  /** template.status: template name. */
  templateName?: string;
  /** template.status: approval result. */
  templateStatus?: "APPROVED" | "REJECTED";
  /** template.status: rejection reason (REJECTED only). */
  reason?: string;
}

export interface TriggerTestEventRequest {
  event: TestEventFixture;
  overrides?: TestEventOverrides;
  /**
   * message.received only: deliver a real simulated message from this other
   * Test connection in the same project instead of a generated event.
   */
  fromConnection?: string;
}

export interface TriggerTestEventResponse {
  event: TestEventFixture;
  connection: string;
  /** `generated`: a test event was published. `simulated`: a simulated message was sent. */
  delivery: "generated" | "simulated";
  /** Event ID for generated events. Simulated messages produce their event asynchronously. */
  eventId: string | null;
  /** Event source recorded on the event: `test` for generated events, `runtime` for simulated ones. */
  source: "test" | "runtime";
}

export interface TestEventFixtureInfo {
  name: TestEventFixture;
  description: string;
  overrides: Array<keyof TestEventOverrides>;
}

/** A Test connection's simulated phone, which acts as its main device. */
export interface TestingPhone {
  connection: string;
  /** The simulated phone number, in E.164 format. */
  phone: string;
  /** True while the simulated phone is running. */
  online: boolean;
  /** Companions linked to the phone, such as the Polymorfa runtime or a browser. */
  devices: Array<{ deviceId: number }>;
}

export interface SendTestingPhoneMessageRequest {
  /** Phone number of another connected Test connection in the same project, in E.164 format. */
  to: string;
  /** Message text, 1 to 4096 characters. */
  text: string;
}

export interface SendTestingPhoneMessageResponse {
  connection: string;
  to: string;
  /** WhatsApp message ID when the phone reports one. */
  messageId: string | null;
}

export interface UnlinkTestingPhoneDeviceResponse {
  connection: string;
  deviceId: number;
  unlinked: true;
}

export type TestingPrimaryPlatform = "android" | "ios";
export type TestingAccountModeRequest =
  | { accountType: "meta_cloud"; primaryPlatform?: never }
  | {
      accountType: Exclude<WhatsAppAccountType, "meta_cloud">;
      primaryPlatform?: TestingPrimaryPlatform;
    };
export interface TestingAccountMode {
  connection: string;
  accountType: WhatsAppAccountType;
  primaryPlatform: TestingPrimaryPlatform | null;
  changed: boolean;
  unlinkedDevices: number[];
}

export type TestingMethod = "linked_device" | "cloud_api" | "hybrid";
export type TestingTier = "standard" | "pro";
export type TestingAction =
  | "phone.read"
  | "phone.send"
  | "phone.unlink"
  | "phone.account_mode"
  | "cloud.read"
  | "cloud.inbound"
  | "cloud.messages.read"
  | "cloud.outbound.read"
  | "cloud.status"
  | "cloud.override"
  | "events.trigger"
  | "history.fixture";
export interface TestingConnection {
  connection: string;
  method: TestingMethod;
  tier: TestingTier;
  /** The Testing calls this Connection accepts. */
  actions: TestingAction[];
}

/** Meta error codes a Test Connection can return. */
export type TestingCloudFailureCode =
  131026 | 131047 | 131049 | 131051 | 130472;
export type TestingCloudHandler = "linked_device" | "cloud_api";
export interface TestingCloudDeliveryOverride {
  overrideId: string;
  to: string;
  outcome: "hold" | "fail";
  error?: { code: number };
  expiresAt: string;
}
export interface TestingCloudOutboundMessage {
  messageId: string;
  to: string;
  type: string;
  text?: string;
  status: "sent" | "held" | "delivered" | "read" | "failed";
  handledBy: TestingCloudHandler;
  overrideId?: string;
  error?: { code: number; title: string };
  createdAt: string;
  updatedAt: string;
}
export interface TestingCloudInboundMessage {
  direction: "inbound";
  messageId: string;
  from: string;
  type: string;
  text?: string;
  status: "pending" | "received" | "read" | "failed";
  handledBy: TestingCloudHandler;
  createdAt: string;
  updatedAt: string;
}
export type TestingCloudMessage =
  | (TestingCloudOutboundMessage & { direction: "outbound" })
  | TestingCloudInboundMessage;
/** The simulated Cloud API side of a Test Connection. */
export interface TestingCloud {
  connection: string;
  businessNumber: string;
  method: "cloud_api" | "hybrid";
  overrides: TestingCloudDeliveryOverride[];
  messages: TestingCloudOutboundMessage[];
  failureCodes?: { code: number; title: string }[];
}
export interface TestingCloudPage<T> {
  data: T[];
  nextCursor: string | null;
}
export interface TestingCloudPageParams {
  /** `nextCursor` from the previous page. */
  after?: string;
  limit?: number;
}
export interface TestingCloudMessagesParams extends TestingCloudPageParams {
  /** Only messages with this customer, in E.164 format. */
  customer?: string;
}
export interface TestingCloudInboundRequest {
  /** The simulated customer, in E.164 format. */
  from: string;
  message: { type: "text"; text: string };
}
export interface TestingCloudInbound {
  messageId: string;
  acceptedAt: string;
}
export interface TestingCloudDeliveryOverrideRequest {
  to: string;
  /** `hold` keeps messages at `sent`. `fail` rejects them with `error`. */
  outcome: "hold" | "fail";
  error?: { code: TestingCloudFailureCode };
  /** 1 to 3600. */
  expiresInSeconds?: number;
}
export interface TestingCloudStatusRequest {
  status: "delivered" | "read" | "failed";
  error?: { code: TestingCloudFailureCode };
}
