import type {
  CampaignTrackedLink,
  CampaignVariableMapping,
  CampaignRecipientFailureReason,
  SignalCustodyMode,
} from "../campaign-contracts.js";
import type {
  CampaignDrip,
  CampaignDripInput,
  CampaignDripPatch,
  CampaignDripStats,
  CampaignSegmentSnapshot,
} from "./campaign-drip.js";
import type {
  FileMediaDescriptor,
  ImageMediaDescriptor,
  StickerMediaDescriptor,
  StickerPackMediaDescriptor,
  StickerPackThumbnailDescriptor,
  StickerType,
  VideoMediaDescriptor,
  VoiceMediaDescriptor,
} from "../media/send-descriptor.js";

/** Exact observed provider references; at least one provider is known. */
export type WhatsAppMessageIds =
  | { readonly linked_devices: string; readonly official_api?: string }
  | { readonly linked_devices?: string; readonly official_api: string };

export type ConnectionMethodKind = "linked_device" | "cloud_api";
export type ConnectionMethod = ConnectionMethodKind | "hybrid";
export type BartenderMode = "magic" | "passthrough" | "passthrough_plus";

export interface CloudApiCredentials {
  readonly phoneNumberId: string;
  readonly wabaId: string;
  readonly businessAccountId?: string;
  readonly appId: string;
  readonly appSecret: string;
  readonly systemUserToken: string;
  readonly webhookVerifyToken: string;
}

export type { HistorySyncPolicy } from "./connection-configuration.js";

export interface Connection {
  readonly signalMode?: SignalCustodyMode;
  readonly connectionId: string;
  readonly name: string;
  readonly externalId?: string;
  readonly tenantId: string;
  readonly type: "whatsapp";
  readonly method: ConnectionMethod;
  readonly phoneNumberId?: string;
  readonly testMode: boolean;
  readonly status: string;
  readonly statusReason?: string;
  readonly configuration?: import("./connection-configuration.js").ConnectionConfigurationView;
  /** Whether someone has claimed the Connection in Polymorfa Inspector. */
  readonly inspector?: ConnectionInspectorState;
  /**
   * WhatsApp's per-number new-chat cap. Returned by `connections.retrieve` for
   * linked-device numbers only; `null` until Polymorfa observed the number.
   */
  readonly newChatCapping?: NewChatCapping | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Whether a team member has claimed a Connection in Polymorfa Inspector. */
export interface ConnectionInspectorState {
  readonly claim: {
    readonly claimed: boolean;
    /** ISO 8601 time of the claim, or null when unclaimed. */
    readonly claimedAt: string | null;
  };
}

/** WhatsApp's new-chat cap for a linked-device number, as WhatsApp configured and reported it. */
export interface NewChatCapping {
  /** Whether WhatsApp enabled a cap for the number; `null` when it cannot be decided. */
  readonly enabled: boolean | null;
  /** Whether Polymorfa holds back new-chat sends while the number is capped. */
  readonly pacing: boolean;
  /** The status WhatsApp last reported; `null` before it reported one. */
  readonly status:
    "none" | "first_warning" | "second_warning" | "capped" | null;
  /** True while WhatsApp reports the number capped and Polymorfa paces it (`pacing`), until `resetsAt`. */
  readonly capped: boolean;
  readonly limit: number | null;
  readonly used: number | null;
  readonly remaining: number | null;
  readonly cycleStartsAt: string | null;
  readonly resetsAt: string | null;
  readonly observedAt: string;
}

export interface UpdateConnectionRequest {
  readonly configuration: import("./connection-configuration.js").ConnectionConfigurationPatch;
  readonly revision: number;
}

export interface ConnectionOperation extends Connection {
  readonly operationId?: string;
}

export interface OperationAccepted {
  readonly success: true;
  readonly message: string;
  /** True when the change took effect before the response. */
  readonly immediate?: boolean;
}

/** Where the account's primary WhatsApp client runs. `meta_cloud` means Meta hosts the number. */
export type PhonePlatform = "android" | "ios" | "meta_cloud" | "unknown";

/**
 * `whatsapp_app` and `business_app` connect as linked devices. `meta_cloud` is
 * Meta Cloud API. `meta_coexistence` is Cloud API with the WhatsApp Business
 * app still active on the phone.
 */
export type WhatsAppAccountType =
  "whatsapp_app" | "business_app" | "meta_cloud" | "meta_coexistence";

export interface WhatsAppAccount {
  readonly id?: string;
  readonly bsuid?: string;
  readonly username?: string;
  readonly phoneNumber?: string;
  readonly pushName: string;
  readonly businessName?: string;
  readonly phonePlatform?: PhonePlatform;
  readonly accountType?: WhatsAppAccountType;
  readonly profilePicUrl?: string;
}

export interface SuccessEnvelope<T> {
  readonly success: true;
  readonly data: T;
}

export interface SuccessResponse {
  readonly success: boolean;
  readonly message?: string;
}

/** The outcome that decides an A/B test (beta). */
export type CampaignWinnerCriterion = "delivery" | "read" | "reply";

/** The message one A/B variant sends, in the composed-message format. */
export interface CampaignVariantMessage {
  readonly version: 2;
  /** 1 to 4,096 characters. `{{variable}}` placeholders are filled per recipient. */
  readonly source: string;
  readonly [field: string]: unknown;
}

/** One A/B test variant (beta). */
export interface CampaignVariant {
  /** Unique in the campaign: a lowercase letter, then up to 15 of `a-z`, `0-9`, `_`, `-`. */
  readonly key: string;
  /** Name shown in results, 1 to 100 characters. */
  readonly label: string;
  /** Integer from 1 to 99: share of the test group; the weights add up to 100. */
  readonly weight: number;
  readonly blueprint: CampaignVariantMessage;
}

/** How an A/B test runs (beta). */
export interface CampaignVariantStrategy {
  readonly winnerCriterion: CampaignWinnerCriterion;
  /** 0 to 30: recipients who receive nothing (`skipped`, `experiment_holdout`). */
  readonly holdoutPercent: number;
  /** 5 to 50; defaults to 20. The rest of the audience, the reserve, waits for the winner. */
  readonly testSlicePercent?: number;
  /** Must be true: the winner is sent to the reserve automatically. */
  readonly autoPromote: true;
  /** 15 to 1,440 minutes from the start of sending until the test is decided. */
  readonly testWindowMinutes: number;
}

/**
 * The saved A/B result. An inconclusive test pauses the campaign with the
 * reserve unsent; the campaign cannot resume.
 */
export type CampaignExperimentOutcome =
  | { readonly state: "promoted"; readonly winnerKey: string }
  | {
      readonly state: "inconclusive";
      readonly reason: "insufficient_evidence";
    };

/** Test-cohort counts for one A/B variant. */
export interface CampaignExperimentVariantResult {
  readonly key: string;
  readonly label: string;
  readonly weight: number;
  readonly assigned: number;
  readonly sent: number;
  readonly delivered: number;
  readonly read: number;
  readonly replied: number;
  /** The criterion count divided by `sent`, counting every result received so far. */
  readonly outcomeRate: number;
}

/** A/B results by variant; null for a campaign that is not an A/B test. */
export interface CampaignExperimentResults {
  readonly criterion: CampaignWinnerCriterion;
  readonly outcome: CampaignExperimentOutcome | null;
  readonly holdoutCount: number;
  readonly reserveCount: number;
  readonly variants: readonly CampaignExperimentVariantResult[];
}

/** The message one weighted alternative sends, in the composed-message format. */
export interface CampaignMessageVariationBlueprint {
  readonly version: 2;
  /**
   * 1 to 4,096 characters. Every alternative must use the same `{{variable}}`
   * placeholders and inline fallbacks.
   */
  readonly source: string;
  readonly [field: string]: unknown;
}

/**
 * One weighted message alternative (beta). Each recipient receives one
 * alternative, chosen by weight, and keeps it across retries.
 */
export interface CampaignMessageVariation {
  /** Unique in the campaign: a lowercase letter, then up to 15 of `a-z`, `0-9`, `_`, `-`. */
  readonly key: string;
  /** Integer from 1 to 99; the weights of all alternatives add up to 100. */
  readonly weight: number;
  readonly blueprint: CampaignMessageVariationBlueprint;
}

/** Message a campaign follow-up sends: text, or a message template by ID. */
export type CampaignFollowUpMessage =
  | {
      readonly type: "text";
      /**
       * 1 to 16,384 characters, with the campaign's `{{variable}}`
       * placeholders. Tracked links (`{{link:key}}`) are refused.
       */
      readonly text: string;
    }
  | { readonly type: "template"; readonly templateId: string };

/**
 * One receipt-timed follow-up (beta), sent from the number that sent the first
 * message. The first delivery starts the wait and the first read, before
 * sending starts, restarts it. Replies and opt-outs cancel it, and an expired
 * wait never sends. Requires a single first message. A team that is not
 * enrolled receives `403 feature_unavailable`.
 */
export interface CampaignFollowUp {
  /** Seconds after the first delivery or read; 60 to 604,800. Defaults to 86,400. */
  readonly delaySeconds?: number;
  /**
   * Seconds after the first message was sent; 86,400 to 2,592,000 and longer
   * than the delay. Defaults to 604,800.
   */
  readonly expirySeconds?: number;
  readonly message: CampaignFollowUpMessage;
}

export type CampaignFollowUpStatus =
  | "waiting_receipt"
  | "scheduled"
  | "sending"
  | "sent"
  | "cancelled"
  | "expired"
  | "failed"
  | "outcome_unknown";

/** One recipient's follow-up. Times are Unix milliseconds. */
export interface CampaignFollowUpSummary {
  readonly id: string;
  /** The number that sent the first message and sends the follow-up. */
  readonly connectionId: string;
  readonly status: CampaignFollowUpStatus;
  /** Which receipt timed the follow-up; null before the first receipt. */
  readonly anchorKind: "delivered" | "read" | null;
  readonly firstDeliveredAt: number | null;
  readonly firstReadAt: number | null;
  readonly dueAt: number | null;
  readonly expiresAt: number;
  readonly sentAt: number | null;
  readonly deliveredAt: number | null;
  readonly readAt: number | null;
  readonly repliedAt: number | null;
  /** Stable reason code, for example `reply`, `opt_out` or `wait_expired`. */
  readonly reason: string | null;
  readonly commandId: string | null;
}

/** Follow-up outcomes, counted apart from the first message. */
export interface CampaignFollowUpReport {
  readonly total: number;
  readonly waiting: number;
  readonly scheduled: number;
  readonly sending: number;
  readonly sent: number;
  readonly delivered: number;
  readonly read: number;
  readonly replied: number;
  readonly cancelled: number;
  readonly expired: number;
  readonly failed: number;
  readonly unknown: number;
  /** Earliest scheduled send in Unix milliseconds, or null. */
  readonly nextDueAt: number | null;
}

/** Project-scoped campaign summary returned by the Messaging API. */
export interface Campaign {
  readonly drip: CampaignDrip | null;
  readonly enrollmentOpen: boolean | null;
  readonly pauseReason: string | null;
  readonly segmentId?: string | null;
  readonly segmentSnapshot?: CampaignSegmentSnapshot | null;
  readonly id: string;
  readonly name: string;
  /** New states can be added; handle an unknown value. */
  readonly status: string;
  readonly templateId: string | null;
  readonly recipientListId: string | null;
  readonly recipientCount: number;
  readonly sentCount: number;
  readonly deliveredCount: number;
  readonly readCount: number;
  readonly failedCount: number;
  readonly skippedCount: number;
  /** Epoch milliseconds, or null when the lifecycle timestamp is absent. */
  readonly scheduledAt: number | null;
  readonly launchedAt: number | null;
  readonly completedAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  /** Local hours the campaign may send in, or null when sending is unrestricted. */
  readonly sendWindow: CampaignSendWindow | null;
  readonly frequencyCap: CampaignFrequencyCap | null;
  /** A/B variants (beta), or null for a campaign that is not an A/B test. */
  readonly variants?: readonly CampaignVariant[] | null;
  readonly variantStrategy?: CampaignVariantStrategy | null;
  /** The saved A/B result, or null before a decision and for other campaigns. */
  readonly experimentOutcome: CampaignExperimentOutcome | null;
  readonly trackedLinks: readonly CampaignTrackedLink[];
  readonly variableMapping?: CampaignVariableMapping | null;
  /** Weighted message alternatives, or null when the campaign sends one message. */
  readonly messageVariations?: readonly CampaignMessageVariation[] | null;
  /**
   * Receipt-timed follow-up (beta), or null when the campaign has none.
   */
  readonly followUp: CampaignFollowUp | null;
}

export type CampaignSendWindowDay =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

/** Local `HH:MM` range; `start` is inclusive and `end` is exclusive. */
export interface CampaignSendWindowRange {
  readonly start: string;
  /** Later than `start`; `24:00` ends the range at midnight. */
  readonly end: string;
}

/**
 * When a campaign may send. Recipients outside the window stay `queued` and
 * are sent when it next opens.
 */
export interface CampaignSendWindowRequest {
  /**
   * IANA time zone the window is written in. When omitted, the team's time
   * zone is stored, or `UTC` when the team has none.
   */
  readonly timeZone?: string;
  /** One to seven distinct weekdays, in the window's time zone. */
  readonly days: readonly CampaignSendWindowDay[];
  /** One to four non-overlapping ranges; a range cannot cross midnight. */
  readonly hours: readonly CampaignSendWindowRange[];
  /** Evaluate the window in each recipient's own time zone. Defaults to false. */
  readonly recipientTimeZone?: boolean;
  /** Recipient variable holding an IANA time zone. Defaults to `timeZone`. */
  readonly timeZoneVariable?: string;
}

/** Stored send window returned on a campaign. */
export interface CampaignSendWindow {
  readonly timeZone: string;
  readonly days: readonly CampaignSendWindowDay[];
  readonly hours: readonly CampaignSendWindowRange[];
  readonly recipientTimeZone: boolean;
  readonly timeZoneVariable: string;
}

/** Rolling per-contact limits. Null means no additional limit for that window. */
export interface CampaignFrequencyCap {
  /** 1..50; cannot exceed the weekly limit when both are set. */
  readonly maxPer24Hours: number | null;
  /** 1..200. */
  readonly maxPer7Days: number | null;
}

export type { CampaignRecipientFailureReason } from "../campaign-contracts.js";

export interface CampaignAnalytics {
  readonly drip: CampaignDripStats | null;
  readonly frequencyCap: { readonly skippedRecipientCount: number };
  readonly campaignId: string;
  readonly recipientCount: number;
  readonly sentCount: number;
  readonly deliveredCount: number;
  readonly readCount: number;
  readonly failedCount: number;
  readonly skippedCount: number;
  readonly respondedCount: number;
  readonly responseRate: number;
  /** A/B results (beta); null for a campaign that is not an A/B test. */
  readonly experiment: CampaignExperimentResults | null;
  readonly averageResponseTimeMs: number | null;
  readonly minResponseTimeMs: number | null;
  readonly maxResponseTimeMs: number | null;
  /** Follow-up outcomes (beta); all zero when the campaign has no follow-up. */
  readonly followUps: CampaignFollowUpReport;
}

export interface CreateCampaignRequest {
  readonly drip?: CampaignDripInput | null;
  readonly name: string;
  readonly variableMapping?: CampaignVariableMapping;
  readonly trackedLinks?: readonly CampaignTrackedLink[] | null;
  readonly templateId?: string;
  readonly recipientListId?: string;
  readonly senderConfig?: Readonly<Record<string, unknown>>;
  /** Epoch milliseconds. */
  readonly scheduledAt?: number;
  /** When the campaign may send; null or omitted sends at any time. */
  readonly sendWindow?: CampaignSendWindowRequest | null;
  /** Beta. A stricter limit than the team cap; null removes the campaign cap. */
  readonly frequencyCap?: CampaignFrequencyCap | null;
  /**
   * Up to 1,000 recipients to queue with the draft. Invalid entries reject the
   * whole request; use `campaigns.addRecipients` for partial acceptance.
   */
  readonly recipients?: readonly CampaignRecipientInput[];
  /**
   * Two to five weighted alternatives for linked-device numbers (beta). A team
   * that is not enrolled receives `403 feature_unavailable`.
   */
  readonly messageVariations?: readonly CampaignMessageVariation[] | null;
  /**
   * Two to four A/B variants (beta) with `variantStrategy`. A team that is not
   * enrolled receives `403 feature_unavailable`.
   */
  readonly variants?: readonly CampaignVariant[] | null;
  readonly variantStrategy?: CampaignVariantStrategy | null;
  /** One receipt-timed follow-up (beta). */
  readonly followUp?: CampaignFollowUp | null;
}

export type CampaignRecipientStatus =
  "queued" | "sending" | "sent" | "delivered" | "read" | "failed" | "skipped";

export type InvalidRecipientReason =
  "missing_phone" | "invalid_phone" | "invalid_variables" | "invalid_entry";

/** One rejected entry, reported without aborting an append. */
export interface InvalidRecipientRow {
  /** 1-based position in the request, or the spreadsheet row for a file import. */
  readonly row: number;
  readonly reason: InvalidRecipientReason;
}

export type CampaignRecipientVariables = Readonly<
  Record<string, string | number | boolean>
>;

export interface CampaignRecipientInput {
  /** International format. Separators are ignored and a leading `00` reads as `+`. */
  readonly phone: string;
  /** At most 50 template variables, stored as strings of at most 1,024 characters. */
  readonly variables?: CampaignRecipientVariables;
}

/** One queued or settled recipient of a campaign. */
export interface CampaignRecipient {
  readonly id: string;
  readonly phone: string;
  readonly variables: Readonly<Record<string, unknown>>;
  readonly variantKey: string | null;
  readonly status: CampaignRecipientStatus;
  readonly attempts: number;
  /** Normalized PII-free failure code; never raw provider error text. */
  readonly failureReason: CampaignRecipientFailureReason | null;
  /** Number of accepted sequence messages; delivery timestamps below describe step 0. */
  readonly messagesSent: number;
  readonly nextMessageAt: number | null;
  /** Includes replied, link_clicked, opted_out and open-ended send failures. */
  readonly sequenceError: string | null;
  readonly lastError: string | null;
  readonly externalMessageId: string | null;
  /** Epoch milliseconds, or null while the transition has not happened. */
  readonly queuedAt: number;
  readonly sentAt: number | null;
  readonly deliveredAt: number | null;
  readonly readAt: number | null;
  readonly failedAt: number | null;
  readonly respondedAt: number | null;
  /** This recipient's follow-up (beta), or null when none was created. */
  readonly followUp: CampaignFollowUpSummary | null;
}

export interface CampaignRecipientPage {
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface ListCampaignRecipientsParams {
  readonly reason?: CampaignRecipientFailureReason;
  readonly status?: CampaignRecipientStatus;
  readonly cursor?: string;
  /** 1 to 100; the API defaults to 25. */
  readonly limit?: number;
}

export interface AddCampaignRecipientsRequest {
  readonly recipients: readonly CampaignRecipientInput[];
}

export interface AddCampaignRecipientsResult {
  readonly campaignId: string;
  readonly added: number;
  /** Recipients on the campaign after the append. */
  readonly recipientCount: number;
  /** Valid entries skipped as repeated in the request or already on the campaign. */
  readonly duplicateCount: number;
  readonly invalidCount: number;
  /** At most 20 rejected entries. */
  readonly invalidRows: readonly InvalidRecipientRow[];
}

/**
 * Stop answers with a null `operationId` when the campaign had no active
 * delivery run: it was cancelled immediately and no remaining recipient is sent.
 */
export interface CampaignStopOperation extends Campaign {
  readonly operationId: string | null;
}

export interface LaunchCampaignRequest {
  readonly skipMissingVariables?: boolean;
  /** Epoch milliseconds. */
  readonly scheduledAt?: number;
}

interface UpdateCampaignChanges {
  readonly templateId?: string | null;
  readonly variableMapping?: CampaignVariableMapping | null;
  readonly trackedLinks?: readonly CampaignTrackedLink[] | null;

  readonly drip?: CampaignDripPatch | null;
  readonly name?: string;
  readonly recipientListId?: string | null;
  readonly senderConfig?: Readonly<Record<string, unknown>>;
  /** Epoch milliseconds, or null to start at launch. */
  readonly scheduledAt?: number | null;
  /**
   * Null removes the window. Only a draft or paused campaign can change it; a
   * paused edit requires in-flight sends to have settled.
   */
  readonly sendWindow?: CampaignSendWindowRequest | null;
  /** Beta. A stricter limit than the team cap; null removes the campaign cap. */
  readonly frequencyCap?: CampaignFrequencyCap | null;
  /** Replaces the weighted alternatives; null clears them. Only an unlaunched draft. */
  readonly messageVariations?: readonly CampaignMessageVariation[] | null;
  /** Replaces the A/B variants; null with a null strategy makes a broadcast. Only an unlaunched draft. */
  readonly variants?: readonly CampaignVariant[] | null;
  readonly variantStrategy?: CampaignVariantStrategy | null;
  /** Replaces the follow-up (beta); null removes it. Only an unlaunched draft. */
  readonly followUp?: CampaignFollowUp | null;
}

/** At least one draft field must be supplied. */
export type UpdateCampaignRequest =
  | (UpdateCampaignChanges & { readonly templateId: string | null })
  | (UpdateCampaignChanges & {
      readonly variableMapping: CampaignVariableMapping | null;
    })
  | (UpdateCampaignChanges & {
      readonly trackedLinks: readonly CampaignTrackedLink[] | null;
    })
  | (UpdateCampaignChanges & { readonly drip: CampaignDripPatch | null })
  | (UpdateCampaignChanges & {
      readonly frequencyCap: CampaignFrequencyCap | null;
    })
  | (UpdateCampaignChanges & { readonly name: string })
  | (UpdateCampaignChanges & { readonly recipientListId: string | null })
  | (UpdateCampaignChanges & {
      readonly senderConfig: Readonly<Record<string, unknown>>;
    })
  | (UpdateCampaignChanges & { readonly scheduledAt: number | null })
  | (UpdateCampaignChanges & {
      readonly sendWindow: CampaignSendWindowRequest | null;
    })
  | (UpdateCampaignChanges & {
      readonly messageVariations: readonly CampaignMessageVariation[] | null;
    })
  | (UpdateCampaignChanges & {
      readonly variants: readonly CampaignVariant[] | null;
    })
  | (UpdateCampaignChanges & {
      readonly variantStrategy: CampaignVariantStrategy | null;
    })
  | (UpdateCampaignChanges & {
      readonly followUp: CampaignFollowUp | null;
    });

export interface RescheduleCampaignRequest {
  /** Epoch milliseconds, or null to start a waiting campaign now. */
  readonly scheduledAt: number | null;
}

export interface RequeueCampaignRequest {
  readonly includeSkippedError?: boolean;
}

export interface CampaignOperation extends Campaign {
  /** Durable lifecycle operation that can be read through `operations.retrieve`. */
  readonly operationId: string;
}

export interface CampaignRequeueResult {
  readonly requeued: number;
}

export type ListCampaignsResponse = SuccessEnvelope<readonly Campaign[]>;
export type GetCampaignResponse = SuccessEnvelope<Campaign>;
export type CreateCampaignResponse = SuccessEnvelope<Campaign>;
export type UpdateCampaignResponse = SuccessEnvelope<Campaign>;
export type CampaignAnalyticsResponse = SuccessEnvelope<CampaignAnalytics>;
export type CampaignOperationResponse = SuccessEnvelope<CampaignOperation>;
export type RescheduleCampaignResponse = SuccessEnvelope<CampaignOperation>;
export type CampaignRequeueResponse = SuccessEnvelope<CampaignRequeueResult>;
export type CampaignStopResponse = SuccessEnvelope<CampaignStopOperation>;
export type AddCampaignRecipientsResponse =
  SuccessEnvelope<AddCampaignRecipientsResult>;

export interface ListCampaignRecipientsResponse {
  readonly success: true;
  readonly data: readonly CampaignRecipient[];
  readonly page: CampaignRecipientPage;
}

/** The other party on a call: user ID, phone number or username, as the call reported them. */
export interface CallPeer {
  readonly id?: string;
  readonly phoneNumber?: string;
  readonly username?: string;
}

/** One call on a Connection, read from its data region. */
export interface ConnectionCallRecord {
  readonly callId: string;
  readonly projectId: string;
  /** The Connection selector. */
  readonly connectionId: string;
  readonly direction: "inbound" | "outbound";
  readonly upstream: "linked_device" | "cloud_api";
  readonly outcome:
    "answered" | "missed" | "declined" | "failed" | "in_progress";
  readonly state: "offered" | "accepted" | "rejected" | "missed" | "ended";
  readonly hasVideo: boolean;
  /** Null when the call did not report the other party. */
  readonly peer: CallPeer | null;
  readonly startedAt: string;
  readonly connectedAt: string | null;
  readonly endedAt: string | null;
  readonly durationSeconds: number | null;
  readonly endReason: string | null;
}

export interface ListConnectionCallsParams {
  /** 1 to 100; default 25. */
  readonly limit?: number;
  readonly cursor?: string;
  readonly direction?: "inbound" | "outbound";
  readonly outcome?: ConnectionCallRecord["outcome"];
  /** Calls started at or after this ISO 8601 time. */
  readonly since?: string;
  /** Calls started before this ISO 8601 time. */
  readonly until?: string;
}

export interface ListConnectionCallsResponse {
  readonly success: true;
  readonly data: readonly ConnectionCallRecord[];
  readonly nextCursor: string | null;
}

export interface RejectCallRequest {
  /** The caller's ID from the `call.received` event. */
  readonly from: string;
}

export type RejectCallResponse = SuccessResponse;

export type ResolveIdentityParams =
  | {
      /** Phone number containing digits with an optional leading plus sign. */
      readonly phoneNumber: string;
      readonly id?: never;
      readonly username?: never;
      readonly usernameKey?: never;
    }
  | {
      /** Opaque Polymorfa user ID. */
      readonly id: string;
      readonly phoneNumber?: never;
      readonly username?: never;
      readonly usernameKey?: never;
    }
  | {
      /** WhatsApp username containing 3 through 35 characters. */
      readonly username: string;
      /** Username key: 4 digits, or 6 uppercase letters and digits. */
      readonly usernameKey?: string;
      readonly phoneNumber?: never;
      readonly id?: never;
    };

export interface ResolveIdentityResult {
  readonly id?: string;
  readonly bsuid?: string;
  readonly phoneNumber?: string;
  readonly username?: string;
  readonly keyRequired?: boolean;
}

export type ResolveIdentityResponse = SuccessEnvelope<ResolveIdentityResult>;

export interface UserSecurityCode {
  /** Opaque Polymorfa user ID. */
  readonly id: string;
  readonly phoneNumber?: string;
  readonly username?: string;
  /** The 60-digit identity verification code. */
  readonly numericCode: string;
  /** Base64-encoded display QR; the private verification payload is excluded. */
  readonly qrCode: string;
}

export type GetUserSecurityCodeResponse = SuccessEnvelope<UserSecurityCode>;

export interface Contact {
  readonly bsuid?: string;
  readonly phoneNumber?: string;
  readonly name: string;
  readonly pushName: string;
  readonly businessName?: string;
  readonly profileUrl?: string;
  readonly id: string;
  readonly username?: string;
}

export interface CheckContactResult {
  readonly exists: boolean;
  readonly bsuid?: string;
  readonly phoneNumber?: string;
  readonly id?: string;
  readonly username?: string;
}

export interface ContactBlocklist {
  readonly hash: string;
  readonly contacts: readonly ConversationIdentity[];
}

export interface BusinessProfileCategory {
  readonly id: string;
  readonly name: string;
}

export interface BusinessProfileHours {
  readonly dayOfWeek: string;
  readonly mode: string;
  readonly openTime: string;
  readonly closeTime: string;
}

export type ContactEncryption = "end_to_end" | "hybrid" | "not_end_to_end";

export interface BusinessProfile extends ConversationIdentity {
  readonly encryption?: ContactEncryption;
  readonly address: string;
  readonly email: string;
  readonly description: string;
  readonly websites: readonly string[];
  readonly coverPhotoId: string;
  readonly categories: readonly BusinessProfileCategory[];
  readonly options: Readonly<Record<string, string>>;
  readonly hoursTimeZone: string;
  readonly hours: readonly BusinessProfileHours[];
}

export type BusinessProfileDay =
  | {
      readonly dayOfWeek: "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
      readonly mode: "specific_hours";
      /** Minutes after midnight, from 0 through 1439. */
      readonly openTime: number;
      /** Minutes after midnight, from 0 through 1439 and distinct from openTime. */
      readonly closeTime: number;
    }
  | {
      readonly dayOfWeek: "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
      readonly mode: "open_24h" | "appointment_only";
      readonly openTime?: never;
      readonly closeTime?: never;
    };

export interface BusinessProfileHoursUpdate {
  readonly timeZone: string;
  readonly days: readonly BusinessProfileDay[];
}

export interface BusinessProfileUpdateRequest {
  readonly address?: string;
  readonly email?: string;
  readonly description?: string;
  readonly websites?: readonly string[];
  readonly hours?: BusinessProfileHoursUpdate;
}

export type BusinessCoverPhotoRequest =
  | { readonly url: string; readonly base64?: never }
  | { readonly url?: never; readonly base64: string };

export interface BusinessProfileStatus {
  readonly status: string;
}

export interface BusinessCoverPhotoResult {
  readonly coverPhotoId: string;
}

export interface BusinessActionSuccess {
  readonly success: true;
}

export interface BusinessCatalogParams {
  /** Polymorfa business user ID. */
  readonly id: string;
  /** Opaque cursor returned as `next` by the preceding page. */
  readonly after?: string;
  /** Product limit from 1 through 100. */
  readonly limit?: number;
  /** Requested image width from 1 through 1024. */
  readonly width?: number;
  /** Requested image height from 1 through 1024. */
  readonly height?: number;
}

export interface BusinessProductParams {
  /** Polymorfa business user ID. */
  readonly id: string;
}

export interface BusinessCollectionsParams {
  /** Polymorfa business user ID. */
  readonly id: string;
  /** Opaque cursor returned as `next` by the preceding page. */
  readonly after?: string;
  /** Collection limit from 1 through 20. */
  readonly collectionLimit?: number;
  /** Product limit per collection from 1 through 100. */
  readonly itemLimit?: number;
  /** Requested image width from 1 through 1024. */
  readonly width?: number;
  /** Requested image height from 1 through 1024. */
  readonly height?: number;
}

export interface BusinessCollectionParams {
  /** Polymorfa business user ID. */
  readonly id: string;
  /** Opaque product cursor returned by the upstream collection page. */
  readonly after?: string;
  /** Product limit from 1 through 100. */
  readonly limit?: number;
  /** Requested image width from 1 through 1024. */
  readonly width?: number;
  /** Requested image height from 1 through 1024. */
  readonly height?: number;
}

export type BusinessProductImageSource =
  | {
      /** Public HTTPS URL that the API downloads. */
      readonly url: string;
      readonly base64?: never;
      readonly mediaUrl?: never;
    }
  | {
      /** Base64 image data representing at most 16 MiB after decoding. */
      readonly url?: never;
      readonly base64: string;
      readonly mediaUrl?: never;
    }
  | {
      readonly url?: never;
      readonly base64?: never;
      /** Existing HTTPS WhatsApp or Meta media URL reused without downloading. */
      readonly mediaUrl: string;
    };

export interface BusinessProductImporterAddress {
  readonly street1?: string;
  readonly street2?: string;
  readonly city?: string;
  readonly region?: string;
  readonly postalCode?: string;
  readonly countryCode?: string;
}

export interface BusinessProductCompliance {
  readonly countryCodeOrigin?: string;
  readonly importerName?: string;
  readonly importerAddress?: BusinessProductImporterAddress;
}

export interface BusinessProductMutationRequest {
  readonly name: string;
  readonly description?: string;
  readonly currency?: string;
  /** Integer amount in thousandths, represented as a decimal string. */
  readonly price?: string;
  /** Integer amount in thousandths, represented as a decimal string. */
  readonly salePrice?: string;
  readonly url?: string;
  readonly retailerId?: string;
  /** Omitted means false, including when you replace a product. */
  readonly hidden?: boolean;
  readonly images: readonly BusinessProductImageSource[];
  /** Existing HTTPS WhatsApp or Meta media URLs. */
  readonly videoUrls?: readonly string[];
  readonly complianceCategory?: string;
  readonly compliance?: BusinessProductCompliance;
  readonly width?: number;
  readonly height?: number;
}

export interface BusinessAddress {
  readonly street1?: string;
  readonly street2?: string;
  readonly city?: string;
  readonly region?: string;
  readonly postalCode?: string;
  readonly countryCode?: string;
}

export interface BusinessComplianceInfo {
  readonly countryCodeOrigin?: string;
  readonly importerName?: string;
  readonly importerAddress?: BusinessAddress;
}

export interface BusinessProductImage {
  readonly id: string;
  readonly originalUrl?: string;
  readonly requestUrl?: string;
}

export interface BusinessProductVideo {
  readonly id: string;
  readonly originalUrl?: string;
  readonly thumbnailUrl?: string;
}

export interface BusinessProductMedia {
  readonly images: readonly BusinessProductImage[];
  readonly videos: readonly BusinessProductVideo[];
}

export interface BusinessSalePrice {
  readonly price: string;
  readonly startDate?: string;
  readonly endDate?: string;
}

export interface BusinessProductStatus {
  readonly status?: string;
  readonly canAppeal: boolean;
}

export interface BusinessDimensions {
  readonly width?: number;
  readonly height?: number;
}

export interface BusinessVariantThumbnail {
  readonly id?: string;
  readonly originalUrl?: string;
  readonly requestUrl?: string;
  readonly originalDimensions: BusinessDimensions;
}

export interface BusinessVariantProperty {
  readonly name: string;
  readonly value: string;
}

export interface BusinessVariantAvailabilityItem {
  readonly productId?: string;
  readonly available: boolean;
  readonly options: readonly BusinessVariantProperty[];
}

export interface BusinessVariantAvailability {
  readonly listings: readonly BusinessVariantAvailabilityItem[];
}

export interface BusinessVariantListing {
  readonly description?: string;
  readonly lowestPrice?: string;
  readonly multiPrice?: string;
}

export interface BusinessVariantOption {
  readonly value: string;
  readonly thumbnail?: BusinessVariantThumbnail;
}

export interface BusinessVariantType {
  readonly name: string;
  readonly options: readonly BusinessVariantOption[];
}

export interface BusinessProductVariant {
  readonly availability: BusinessVariantAvailability;
  readonly listingDetails: BusinessVariantListing;
  readonly types: readonly BusinessVariantType[];
  readonly properties: readonly BusinessVariantProperty[];
}

export interface BusinessProduct {
  readonly id: string;
  readonly retailerId?: string;
  readonly belongsTo?: string;
  readonly name: string;
  readonly description?: string;
  readonly price: string;
  readonly currency: string;
  readonly url?: string;
  readonly shimmedUrl?: string;
  readonly hidden: boolean;
  readonly sanctioned: boolean;
  readonly maxAvailable?: number;
  readonly availability?: string;
  readonly complianceCategory?: string;
  readonly compliance?: BusinessComplianceInfo;
  readonly media: BusinessProductMedia;
  readonly salePrice?: BusinessSalePrice;
  readonly status: BusinessProductStatus;
  readonly variant?: BusinessProductVariant;
}

export interface BusinessCatalogPage {
  readonly next?: string;
  readonly previous?: string;
  readonly products: readonly BusinessProduct[];
}

export interface BusinessProductDeleteResult {
  readonly deletedCount: number;
}

export interface BusinessCartSettingRequest {
  readonly enabled: boolean;
}

export interface BusinessProductVisibilityRequest {
  readonly hidden: boolean;
}

export interface BusinessCatalogAppealRequest {
  readonly reason: string;
}

export interface BusinessCollectionStatus {
  readonly status?: string;
  readonly canAppeal: boolean;
  readonly commerceUrl?: string;
  readonly rejectReason?: string;
}

export interface BusinessCollection {
  readonly id: string;
  readonly name: string;
  readonly products: readonly BusinessProduct[];
  readonly status: BusinessCollectionStatus;
}

export interface BusinessCollectionPage {
  readonly next?: string;
  readonly collections: readonly BusinessCollection[];
}

export interface BusinessCollectionCreateRequest {
  readonly name: string;
  readonly productIds: readonly string[];
}

export interface BusinessCollectionUpdateRequest {
  readonly name?: string;
  readonly addProductIds?: readonly string[];
  readonly removeProductIds?: readonly string[];
}

export interface BusinessCollectionMutationResult {
  readonly id: string;
  readonly reviewStatus: string;
}

export interface BusinessCollectionMove {
  readonly collectionId: string;
  readonly fromIndex: number;
  readonly toIndex: number;
}

export interface BusinessCollectionReorderRequest {
  readonly moves: readonly BusinessCollectionMove[];
}

export interface BusinessOrderLookupRequest {
  readonly token: string;
}

export interface BusinessOrderPrice {
  readonly subtotal: string;
  readonly total: string;
  readonly currency: string;
  readonly priceStatus?: string;
}

export interface BusinessOrderProduct {
  readonly id: string;
  readonly imageId?: string;
  readonly imageUrl?: string;
  readonly price: string;
  readonly currency: string;
  readonly name: string;
  readonly quantity: number;
  readonly variantProperties?: string;
}

export interface BusinessOrder {
  readonly id: string;
  readonly createdAt: number;
  readonly catalogId?: string;
  readonly price: BusinessOrderPrice;
  readonly products: readonly BusinessOrderProduct[];
}

export type BusinessMerchantEntityType =
  | "SOLE_PROPRIETORSHIP"
  | "PARTNERSHIP"
  | "PRIVATE_COMPANY"
  | "PUBLIC_COMPANY"
  | "LIMITED_LIABILITY_PARTNERSHIP"
  | "OTHER";

export interface BusinessMerchantContact {
  readonly email: string;
  readonly landlineNumber: string;
  readonly mobileNumber: string;
}

export interface BusinessMerchantOfficer extends BusinessMerchantContact {
  readonly name: string;
}

export interface BusinessMerchantCompliance {
  readonly entityName: string;
  readonly entityType: BusinessMerchantEntityType;
  readonly isRegistered: boolean;
  readonly entityTypeCustom: string;
  readonly customerCare: BusinessMerchantContact;
  readonly grievanceOfficer: BusinessMerchantOfficer;
}

export interface BusinessAdStatus {
  readonly hasActiveCTWAAd: boolean;
  readonly hasCreatedAd: boolean;
}

export interface BusinessFacebookPage extends BusinessAdStatus {
  readonly id: string;
  readonly displayName: string;
  readonly profileSync?: "disable" | "import";
  readonly profilePictureUrl: string;
  readonly showOnProfile: boolean;
  readonly whatsAppAsPageButton: boolean;
}

export interface BusinessFacebookBusiness {
  readonly id: string;
  readonly displayName: string;
  readonly catalogId?: string;
  readonly catalogState?: "disable" | "import";
}

export interface BusinessInstagramProfessional {
  readonly handle: string;
  readonly displayName: string;
  readonly profilePictureUrl: string;
  readonly showOnProfile: boolean;
}

export interface BusinessWhatsAppAdIdentity extends BusinessAdStatus {
  readonly id: string;
}

export interface BusinessLinkedAccounts {
  readonly facebookPage?: BusinessFacebookPage;
  readonly facebookBusiness?: BusinessFacebookBusiness;
  readonly instagramProfessional?: BusinessInstagramProfessional;
  readonly whatsAppAdIdentity?: BusinessWhatsAppAdIdentity;
}

export type BusinessFeature =
  | "meta_verified"
  | "marketing_messages"
  | "genai"
  | "genai_image"
  | "meta_one"
  | "bb_pro";

export interface BusinessFeatureEligibility {
  readonly feature: BusinessFeature;
  readonly status: string;
  readonly expiration?: number;
  readonly additionalParams?: string;
  readonly showPrivacyInterstitialToNewUsers?: boolean;
  readonly v1Enabled?: boolean;
}

export interface BusinessEligibility {
  readonly features: readonly BusinessFeatureEligibility[];
}

export type GetOwnBusinessProfileResponse = SuccessEnvelope<BusinessProfile>;
export type UpdateBusinessProfileResponse =
  SuccessEnvelope<BusinessProfileStatus>;
export type SetBusinessCoverPhotoResponse =
  SuccessEnvelope<BusinessCoverPhotoResult>;
export type DeleteBusinessCoverPhotoResponse =
  SuccessEnvelope<BusinessProfileStatus>;
export type GetBusinessCatalogResponse = SuccessEnvelope<BusinessCatalogPage>;
export type CreateBusinessCatalogResponse =
  SuccessEnvelope<BusinessActionSuccess>;
export type SetBusinessCartEnabledResponse =
  SuccessEnvelope<BusinessActionSuccess>;
export type GetBusinessProductResponse = SuccessEnvelope<BusinessProduct>;
export type CreateBusinessProductResponse = SuccessEnvelope<BusinessProduct>;
export type UpdateBusinessProductResponse = SuccessEnvelope<BusinessProduct>;
export type DeleteBusinessProductResponse =
  SuccessEnvelope<BusinessProductDeleteResult>;
export type SetBusinessProductVisibilityResponse =
  SuccessEnvelope<BusinessActionSuccess>;
export type AppealBusinessProductResponse =
  SuccessEnvelope<BusinessActionSuccess>;
export type GetBusinessCollectionsResponse =
  SuccessEnvelope<BusinessCollectionPage>;
export type GetBusinessCollectionResponse = SuccessEnvelope<BusinessCollection>;
export type CreateBusinessCollectionResponse =
  SuccessEnvelope<BusinessCollectionMutationResult>;
export type UpdateBusinessCollectionResponse =
  SuccessEnvelope<BusinessCollectionMutationResult>;
export type DeleteBusinessCollectionResponse =
  SuccessEnvelope<BusinessActionSuccess>;
export type ReorderBusinessCollectionsResponse =
  SuccessEnvelope<BusinessActionSuccess>;
export type AppealBusinessCollectionResponse =
  SuccessEnvelope<BusinessActionSuccess>;
export type GetBusinessOrderResponse = SuccessEnvelope<BusinessOrder>;
export type GetBusinessMerchantComplianceResponse =
  SuccessEnvelope<BusinessMerchantCompliance>;
export type SetBusinessMerchantComplianceResponse =
  SuccessEnvelope<BusinessMerchantCompliance>;
export type GetBusinessLinkedAccountsResponse =
  SuccessEnvelope<BusinessLinkedAccounts>;
export type GetBusinessEligibilityResponse =
  SuccessEnvelope<BusinessEligibility>;

export interface ContactUserInfo {
  readonly bsuid?: string;
  readonly status: string;
  readonly pictureId: string;
  readonly verifiedName: string;
  readonly devices: readonly (ConversationIdentity & {
    readonly device: number;
  })[];
  readonly id: string;
  readonly phoneNumber?: string;
  readonly username?: string;
}

export interface ContactProfilePicture {
  readonly url: string;
}

export interface ProfileData {
  readonly name: string;
  readonly status: string;
  readonly profilePicUrl?: string;
  /** The Connection's own WhatsApp username, when it has one. */
  readonly username?: string;
  readonly phonePlatform?: PhonePlatform;
  readonly accountType?: WhatsAppAccountType;
}

/** The Connection's own username. The key itself is never returned. */
export interface OwnUsername {
  readonly username: string | null;
  /** State reported by WhatsApp, such as `ACTIVE` or `RESERVED`. */
  readonly state: string | null;
  /** Whether people need a username key to find this Connection. */
  readonly hasKey: boolean;
}

export interface UsernameAvailability {
  readonly available: boolean;
  /** Available alternatives suggested by WhatsApp. */
  readonly suggestions: readonly string[];
}

export interface CheckProfileUsernameParams {
  /** 3 to 35 characters. */
  readonly username: string;
}

export interface SetProfileUsernameRequest {
  /** 3 to 35 characters. */
  readonly username: string;
}

export interface SetProfileUsernameKeyRequest {
  /** 4 digits, or 6 uppercase letters and digits. No method returns it. */
  readonly key: string;
}

export interface SetProfileNameRequest {
  readonly name: string;
}

export interface SetProfileStatusRequest {
  readonly status: string;
}

/** A picture given as a public URL or base64 data. */
export interface SetProfilePictureRequest {
  readonly url?: string;
  readonly base64?: string;
}

export type GetProfileResponse = SuccessEnvelope<ProfileData>;
export type SetProfileNameResponse = SuccessResponse;
export type SetProfileStatusResponse = SuccessResponse;
export type SetProfilePictureResponse = SuccessResponse;
export type DeleteProfilePictureResponse = SuccessResponse;
export type GetProfileUsernameResponse = SuccessEnvelope<OwnUsername>;
export type CheckProfileUsernameResponse =
  SuccessEnvelope<UsernameAvailability>;
export type SetProfileUsernameResponse = SuccessResponse;
export type DeleteProfileUsernameResponse = SuccessResponse;
export type SetProfileUsernameKeyResponse = SuccessResponse;
export type DeleteProfileUsernameKeyResponse = SuccessResponse;

export const PRIVACY_SETTING_VALUES = {
  groupadd: ["all", "contacts", "contact_blacklist", "none"],
  last: ["all", "contacts", "contact_blacklist", "none"],
  status: ["all", "contacts", "contact_blacklist", "none"],
  profile: ["all", "contacts", "contact_blacklist", "none"],
  readreceipts: ["all", "none"],
  online: ["all", "match_last_seen"],
  calladd: ["all", "known"],
  messages: ["all", "contacts"],
  defense: ["on_standard", "off"],
  stickers: ["contacts", "contact_allowlist", "none"],
} as const;

export type StandardPrivacyAudience =
  (typeof PRIVACY_SETTING_VALUES)["groupadd"][number];

export interface PrivacySettings {
  readonly groupAdd: StandardPrivacyAudience;
  readonly lastSeen: StandardPrivacyAudience;
  readonly status: StandardPrivacyAudience;
  readonly profile: StandardPrivacyAudience;
  readonly readReceipts: "all" | "none";
  readonly online: "all" | "match_last_seen";
  readonly callAdd: "all" | "known";
  readonly messages: "all" | "contacts";
  readonly defense: "on_standard" | "off";
  readonly stickers: "contacts" | "contact_allowlist" | "none";
}

export type PrivacySettingValueMap = {
  readonly [
    Setting in keyof typeof PRIVACY_SETTING_VALUES
  ]: (typeof PRIVACY_SETTING_VALUES)[Setting][number];
};

export type PrivacySettingName = keyof PrivacySettingValueMap;
export type PrivacySettingMutation = {
  [Setting in PrivacySettingName]: {
    readonly setting: Setting;
    readonly value: PrivacySettingValueMap[Setting];
  };
}[PrivacySettingName];
export type PrivacySettingValue = PrivacySettingMutation["value"];
export type DefaultDisappearingTimerRequest = DisappearingTimerRequest;
export type GetPrivacySettingsResponse = SuccessEnvelope<PrivacySettings>;
export type SetPrivacySettingResponse = SuccessEnvelope<PrivacySettings>;
export type SetDefaultDisappearingTimerResponse = SuccessResponse;

export type ListContactsResponse = SuccessEnvelope<readonly Contact[]>;
export type CheckContactsResponse = SuccessEnvelope<
  readonly CheckContactResult[]
>;
export type GetContactResponse = SuccessEnvelope<Contact>;
export type GetContactPictureResponse = SuccessEnvelope<ContactProfilePicture>;
export type GetBlocklistResponse = SuccessEnvelope<ContactBlocklist>;
export type GetUserInfoResponse = SuccessEnvelope<ContactUserInfo>;
/**
 * One device of a WhatsApp account. `device` 0 is the primary phone. `id` is
 * absent when WhatsApp did not report it.
 */
export interface ContactDevice {
  readonly id?: string;
  readonly phoneNumber?: string;
  readonly device: number;
}
export type GetUserDevicesResponse = SuccessEnvelope<readonly ContactDevice[]>;
export type GetBusinessProfileResponse = SuccessEnvelope<BusinessProfile>;

export interface MessagingMediaInfo {
  readonly id: string;
  readonly connection: string;
  readonly messageId: string;
  readonly mimeType: string;
  readonly fileLength: number;
  readonly persisted: boolean;
  readonly s3Url?: string;
}

export type GetMessagingMediaInfoResponse = SuccessEnvelope<MessagingMediaInfo>;

export type ObservationMode = "off" | "events" | "cache";
export type LabelObservationMode = ObservationMode | "project";
export type ConnectionObservationMode = ObservationMode | "inherit";
export type ConnectionLabelObservationMode = LabelObservationMode | "inherit";

export const PRESENCE_STATES = ["available", "unavailable"] as const;
export const PRESENCE_OBSERVATION_STATUSES = [
  "unknown",
  "fresh",
  "stale",
] as const;
export const PRESENCE_UNKNOWN_REASONS = [
  "disabled",
  "not_observed",
  "suspended",
] as const;
export const PRESENCE_CHAT_STATES = ["composing", "paused"] as const;

export type PresenceState = (typeof PRESENCE_STATES)[number];
export type PresenceObservationStatus =
  (typeof PRESENCE_OBSERVATION_STATUSES)[number];
export type PresenceUnknownReason = (typeof PRESENCE_UNKNOWN_REASONS)[number];
export type PresenceChatStateValue = (typeof PRESENCE_CHAT_STATES)[number];

export interface SetPresenceRequest {
  readonly presence: PresenceState;
}

/**
 * The presence you last requested and the last one sent. WhatsApp does not
 * confirm the account's presence, so `authoritative` is always false.
 */
export interface PresenceData {
  readonly desired?: PresenceState;
  readonly desiredAt?: string;
  readonly lastSent?: PresenceState;
  readonly lastSentAt?: string;
  readonly authoritative: false;
}

export interface PresenceChatState {
  readonly sender: string;
  readonly state: PresenceChatStateValue;
  readonly media?: string;
  readonly observedAt: string;
  readonly stale: boolean;
}

/** Presence kept under the observation policy. This does not query WhatsApp. */
export interface ChatPresenceData {
  readonly policy: ObservationMode;
  readonly status: PresenceObservationStatus;
  readonly unknownReason?: PresenceUnknownReason;
  readonly available?: boolean;
  readonly lastSeen?: string;
  readonly observedAt?: string;
  readonly subscriptionExpiresAt?: string;
  readonly stale: boolean;
  readonly typingPolicy: ObservationMode;
  readonly typingStatus: PresenceObservationStatus;
  readonly typingUnknownReason?: PresenceUnknownReason;
  readonly chatState?: PresenceChatState;
}

export interface PresenceSubscriptionData {
  readonly status: "SUBSCRIBED";
  readonly expiresAt: string;
}

/**
 * Body of a `202` answer. The API returns it instead of the documented result
 * only when you send the `Prefer: respond-async` header.
 */
export type AsyncAcceptedResponse = SuccessEnvelope<{
  readonly requestId: string;
}>;

export type GetPresenceResponse = SuccessEnvelope<PresenceData>;
export type GetChatPresenceResponse = SuccessEnvelope<ChatPresenceData>;
export type SetPresenceResponse = SuccessResponse;
export type SubscribePresenceResponse =
  SuccessEnvelope<PresenceSubscriptionData>;

/** A WhatsApp channel. WhatsApp can omit any field. */
export interface Channel {
  readonly id?: string;
  readonly name?: string;
  readonly description?: string;
  readonly profileUrl?: string;
  readonly followers?: number;
  readonly muted?: boolean;
  readonly preview?: boolean;
}

export interface CreateChannelRequest {
  readonly name: string;
  readonly description?: string;
  readonly picture?: string;
}

export interface ChannelMessage {
  /** Ordering position for before/after pagination, not a message ID. */
  readonly position: number;
  readonly id: string;
  readonly whatsapp_ids: WhatsAppMessageIds;
  /** @deprecated Temporary singular reference for older consumers; use `whatsapp_ids`. */
  readonly whatsapp_id?: string;
  readonly conversation: ConversationIdentity;
  readonly type: string;
  readonly timestamp: string;
  readonly views: number;
  readonly forwards?: number;
  readonly reactionCounts: Readonly<Record<string, number>>;
  readonly text?: string;
}

export interface ChannelMessagesParams {
  /** Number of messages to return. The API accepts 1 through 100 and defaults to 50. */
  readonly count?: number;
  /** Positive message server ID used as the exclusive older-history cursor. */
  readonly before?: number;
}

export interface ChannelMessageUpdatesParams {
  /** Number of updates to return. The API accepts 1 through 100 and defaults to 50. */
  readonly count?: number;
  /** Non-negative Unix timestamp in seconds. Zero means unset. */
  readonly since?: number;
  /** Positive message server ID used as the update cursor. */
  readonly after?: number;
}

export interface ChannelReactionRequest {
  /** Reaction emoji, at most 32 characters. An empty string removes the reaction. */
  readonly reaction: string;
}

export interface ChannelLiveUpdates {
  readonly durationSeconds: number;
}

export interface DeletedChannel {
  readonly status: "DELETED";
}

export type ListChannelsResponse = SuccessEnvelope<readonly Channel[]>;
export type CreateChannelResponse = SuccessEnvelope<Channel>;
export type GetChannelResponse = SuccessEnvelope<Channel>;
export type DeleteChannelResponse = SuccessEnvelope<DeletedChannel>;
export type ListChannelMessagesResponse = SuccessEnvelope<
  readonly ChannelMessage[]
>;
export type ListChannelMessageUpdatesResponse = ListChannelMessagesResponse;
export type ChannelLiveUpdatesResponse = SuccessEnvelope<ChannelLiveUpdates>;
export type MarkChannelMessageViewedResponse = SuccessResponse;
export type ReactToChannelMessageResponse = SuccessResponse;
export type FollowChannelResponse = SuccessResponse;
export type UnfollowChannelResponse = SuccessResponse;
export type MuteChannelResponse = SuccessResponse;
export type UnmuteChannelResponse = SuccessResponse;

export interface Label {
  readonly id: string;
  readonly name: string;
  readonly color: number;
  readonly orderIndex?: number;
  readonly chatCount?: number;
  readonly observedAt?: string;
}

export type LabelObservationStatus =
  "disabled" | "unknown" | "partial" | "fresh";

export type LabelUnknownReason =
  "observation_disabled" | "not_retained" | "not_observed" | "expired";

export interface LabelCollection {
  readonly policy: LabelObservationMode;
  readonly status: LabelObservationStatus;
  readonly unknownReason?: LabelUnknownReason;
  readonly observedAt?: string;
  readonly expiresAt?: string;
  readonly labels: readonly Label[];
}

export type LabelReadData = readonly Label[] | LabelCollection;

export interface ListLabelsParams {
  readonly includeObservation?: boolean;
}

export interface CreateLabelRequest {
  readonly name: string;
  readonly color?: number;
}

export type UpdateLabelRequest =
  | { readonly name: string; readonly color?: number }
  | { readonly name?: string; readonly color: number };

export interface ReplaceChatLabelsRequest {
  readonly labels: readonly string[];
}

export type ListLabelsResponse = SuccessEnvelope<LabelReadData>;
export type GetChatLabelsResponse = SuccessEnvelope<LabelReadData>;
export type CreateLabelResponse = SuccessEnvelope<Label>;

export interface ProjectObservationPolicy {
  readonly projectId: string;
  readonly presenceMode: ObservationMode;
  readonly typingMode: ObservationMode;
  readonly labelMode: LabelObservationMode;
  readonly quickReplyMode: ObservationMode;
}

export interface ConnectionObservationPolicyValues {
  readonly presenceMode: ObservationMode;
  readonly typingMode: ObservationMode;
  readonly labelMode: LabelObservationMode;
  readonly quickReplyMode: ObservationMode;
}

export interface ConnectionObservationPolicyOverrides {
  readonly presenceMode: ConnectionObservationMode;
  readonly typingMode: ConnectionObservationMode;
  readonly labelMode: ConnectionLabelObservationMode;
  readonly quickReplyMode: ConnectionObservationMode;
}

export interface ConnectionObservationPolicy {
  readonly connectionName: string;
  readonly projectId: string;
  readonly project: ConnectionObservationPolicyValues;
  readonly override: ConnectionObservationPolicyOverrides;
  readonly effective: ConnectionObservationPolicyValues;
}

export interface UpdateProjectObservationPolicyRequest {
  readonly presenceMode: ObservationMode;
  readonly typingMode: ObservationMode;
  readonly labelMode?: LabelObservationMode;
}

export interface UpdateConnectionObservationPolicyRequest {
  readonly presenceMode: ConnectionObservationMode;
  readonly typingMode: ConnectionObservationMode;
  readonly labelMode?: ConnectionLabelObservationMode;
}

export type GetProjectObservationPolicyResponse =
  SuccessEnvelope<ProjectObservationPolicy>;
export type UpdateProjectObservationPolicyResponse =
  SuccessEnvelope<ProjectObservationPolicy>;
export type GetConnectionObservationPolicyResponse =
  SuccessEnvelope<ConnectionObservationPolicy>;
export type UpdateConnectionObservationPolicyResponse =
  SuccessEnvelope<ConnectionObservationPolicy>;

export interface BusinessQuickReplyMutation {
  readonly shortcut: string;
  readonly message: string;
  readonly keywords?: readonly string[];
  readonly count?: number;
}

export interface BusinessQuickReply extends BusinessQuickReplyMutation {
  readonly id: string;
}

export interface BusinessQuickReplyObserved extends BusinessQuickReply {
  readonly associatedLabelIds: readonly string[];
  readonly observedAt: string;
}

export type QuickReplyObservationStatus =
  "disabled" | "unknown" | "partial" | "fresh";

export type QuickReplyUnknownReason =
  "observation_disabled" | "not_retained" | "not_observed";

export interface BusinessQuickReplyCollection {
  readonly policy: ObservationMode;
  readonly status: QuickReplyObservationStatus;
  readonly unknownReason?: QuickReplyUnknownReason;
  readonly observedAt?: string;
  readonly quickReplies: readonly BusinessQuickReplyObserved[];
}

export interface DeletedBusinessQuickReply {
  readonly id: string;
  readonly status: "DELETED";
}

export type CreateBusinessQuickReplyResponse =
  SuccessEnvelope<BusinessQuickReply>;
export type SetBusinessQuickReplyResponse = SuccessEnvelope<BusinessQuickReply>;
export type ReplaceBusinessQuickReplyResponse = SetBusinessQuickReplyResponse;
export type DeleteBusinessQuickReplyResponse =
  SuccessEnvelope<DeletedBusinessQuickReply>;
export type ListBusinessQuickRepliesResponse =
  SuccessEnvelope<BusinessQuickReplyCollection>;

export interface GroupParticipant {
  readonly bsuid?: string;
  readonly phoneNumber?: string;
  readonly isAdmin: boolean;
  readonly isSuperAdmin: boolean;
  readonly id: string;
  readonly username?: string;
}

export interface Group {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly createdAt: number;
  readonly participants: readonly GroupParticipant[];
  readonly ownerId: string;
}

export interface GroupInviteInfo {
  readonly id: string;
  readonly subject: string;
  readonly createdAt: number;
  readonly size: number;
  readonly participants: readonly GroupParticipant[];
  readonly creatorId: string;
}

export interface GroupInviteCode {
  readonly code: string;
}

export interface CreateGroupRequest {
  readonly name: string;
  readonly participants: readonly string[];
}

export interface SetGroupFieldRequest {
  readonly value: string;
}

export interface GroupParticipantsRequest {
  readonly participants: readonly string[];
}

export interface SetGroupPictureRequest {
  readonly url?: string;
  readonly base64?: string;
}

export interface JoinGroupRequest {
  readonly code: string;
}

export interface GroupAdminOnlySettingRequest {
  readonly adminsOnly: boolean;
}

export type GroupMemberAddMode = "admin_add" | "all_member_add";

export interface GroupMemberAddModeRequest {
  readonly mode: GroupMemberAddMode;
}

export interface GroupJoinApprovalRequest {
  readonly required: boolean;
}

export type ListGroupsResponse = SuccessEnvelope<readonly Group[]>;
export type CreateGroupResponse = SuccessEnvelope<Group>;
export type GetGroupResponse = SuccessEnvelope<Group>;
export type GetGroupJoinInfoResponse = SuccessEnvelope<GroupInviteInfo>;
export type GetGroupInviteCodeResponse = SuccessEnvelope<GroupInviteCode>;
export type RevokeGroupInviteCodeResponse = SuccessEnvelope<GroupInviteCode>;
export type GetGroupParticipantsResponse = SuccessEnvelope<
  readonly GroupParticipant[]
>;

/** Hybrid Link requires server-authorized availability on the Connection. */
export type MessageTransport = "auto" | "linked_devices" | "official_api";
export type MessageRoutingReason =
  | "explicit_transport"
  | "template"
  | "target_reference"
  | "only_eligible_transport"
  | "connection_rule"
  | "project_rule"
  | "team_rule"
  | "default_linked_devices";
export interface MessageRoutingMetadata {
  readonly transport?: Exclude<MessageTransport, "auto">;
  readonly routingReason?: MessageRoutingReason;
  readonly operationId?: string;
}

export interface EditMessageRequest {
  readonly transport?: MessageTransport;
  readonly text: string;
}

export type DisappearingTimerDuration = 0 | 86400 | 604800 | 7776000;

export interface DisappearingTimerRequest {
  readonly durationSeconds: DisappearingTimerDuration;
}

export interface QRCodeData {
  readonly qr?: string;
  readonly event?: string;
}

export interface PairCodeRequest {
  readonly phone: string;
}

export interface PairCodeData {
  readonly code: string;
}

export type GetQRCodeResponse = SuccessEnvelope<QRCodeData>;
export type RequestPairCodeResponse = SuccessEnvelope<PairCodeData>;

export type OperationStatus =
  | "pending"
  | "running"
  | "action_required"
  | "succeeded"
  | "failed"
  | "cancelled";

export interface Operation {
  readonly id: string;
  readonly kind: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly projectId: string | null;
  readonly status: OperationStatus;
  readonly progressCode: string | null;
  readonly failureCode: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt: string | null;
}

export type GetOperationResponse = SuccessEnvelope<Operation>;

/** Actions a Customer-scoped client token can carry in `allow`. */
export type CustomerClientTokenAction =
  | "send_message"
  | "send_reaction"
  | "send_typing"
  | "send_seen"
  | "read_presence"
  | "subscribe_presence"
  | "read_contact"
  | "chats_read"
  | "chats_manage"
  | "contact_write"
  | "contact_delete"
  | "voip_place"
  | "voip_answer"
  | "voip_signal"
  | "groups_read"
  | "groups_manage"
  | "read_calls"
  | "conversations_read"
  | "conversations_manage"
  | "labels_read"
  | "labels_manage"
  | "contacts_manage"
  | "profile_read"
  | "profile_manage"
  | "channels_read"
  | "channels_manage"
  | "business_read"
  | "presence_write"
  | "stickers_manage";

interface MintClientTokenBase {
  readonly ephemeralId: string;
  readonly ttlSeconds?: number;
}

/** A token limited to one connection. */
export interface MintConnectionClientTokenRequest extends MintClientTokenBase {
  readonly connection: string;
  readonly customer?: never;
  readonly allow?: readonly (CustomerClientTokenAction | "mcp")[];
}

/**
 * A token covering the numbers one Customer owns when it is minted (beta).
 * Each request also requires that the Customer still owns the number and
 * passes that connection's client rules. Requires `customers:read`.
 */
export interface MintCustomerClientTokenRequest extends MintClientTokenBase {
  /** Polymorfa Customer ID. Never pass your own external ID. */
  readonly customer: string;
  /** Immutable action ceiling. Omission uses the original Customer action set. */
  readonly allow?: readonly CustomerClientTokenAction[];
  readonly connection?: never;
}

export type MintClientTokenRequest =
  MintConnectionClientTokenRequest | MintCustomerClientTokenRequest;

export interface ClientTokenValue {
  readonly token: string;
  readonly expiresAt: string;
}

export type MintClientTokenResponse = SuccessEnvelope<ClientTokenValue>;

/** Who a client token may message: chats the peer started, anyone, or nobody. */
export type ClientRecipientMode = "conversation" | "any" | "none";

/**
 * Client-token actions (comma-separated in `allowedActions`). The `voip_*`
 * actions gate the Calls routes for client tokens: `voip_place` places calls
 * and adds participants, `voip_answer` accepts or declines, and `voip_signal`
 * covers ICE candidates, renegotiation, ending a call, and the lifecycle socket.
 */
export type ClientAction =
  | "mcp"
  | "send_message"
  | "send_reaction"
  | "send_typing"
  | "send_seen"
  | "read_presence"
  | "subscribe_presence"
  | "read_contact"
  | "chats_read"
  | "chats_manage"
  | "contact_write"
  | "contact_delete"
  | "groups_read"
  | "groups_manage"
  | "read_calls"
  | "conversations_read"
  | "conversations_manage"
  | "labels_read"
  | "labels_manage"
  | "contacts_manage"
  | "profile_read"
  | "profile_manage"
  | "channels_read"
  | "channels_manage"
  | "business_read"
  | "presence_write"
  | "stickers_manage"
  | "widget_start"
  | "widget_pair"
  | "widget_status"
  | "widget_embedded_signup"
  | "widget_handoff"
  | "voip_place"
  | "voip_answer"
  | "voip_signal";

/** Rules as returned by `GET /platform/connections/{connection}/client-rules`. */
export interface ClientRules {
  /**
   * Who client tokens may send to. Rules saved before `verified` was retired
   * may still return `verified`; it cannot be set.
   */
  readonly recipientMode: ClientRecipientMode | "verified";
  /** Comma-separated {@link ClientAction} list. */
  readonly allowedActions: string;
  /** Requests per minute per ephemeral id (0 = unlimited). */
  readonly rateLimit: number;
  /** Sends per day per ephemeral id (0 = unlimited). */
  readonly maxDaily: number;
  /** Comma-separated browser origins allowed to use the token. */
  readonly allowedOrigins: string;
  /**
   * Seconds a sender stays replyable in `conversation` mode after their latest
   * inbound message (300 to 604800).
   */
  readonly conversationTtlSeconds: number;
  /** Calls: max distinct in-flight calls per token (0 = unlimited). */
  readonly maxConcurrency: number;
  /** Polymorfa Calls: call setups per minute per ephemeral id (0 = platform default of 10). */
  readonly maxSetupsPerMinute: number;
  /** Calls: comma-separated E.164 destination allowlist (empty = any). */
  readonly allowedNumber: string;
  readonly enabled: boolean;
}

export type GetClientRulesResponse = SuccessEnvelope<ClientRules>;

export interface SetClientRulesRequest {
  readonly recipientMode: ClientRecipientMode;
  /** Comma-separated {@link ClientAction} list. */
  readonly allowedActions?: string;
  /** Requests per minute per ephemeral id; 0 or more (0 = unlimited). */
  readonly rateLimit?: number;
  /** Sends per day per ephemeral id; 0 or more (0 = unlimited). */
  readonly maxDaily?: number;
  readonly allowedOrigins?: string;
  readonly enabled: boolean;
  /**
   * Seconds a sender stays replyable in `conversation` mode after their latest
   * inbound message: 300 (5 minutes) to 604800 (7 days). The API default is
   * 86400 (24 hours).
   */
  readonly conversationTtlSeconds?: number;
  /** Calls: max distinct in-flight calls per token (0 = unlimited). */
  readonly maxConcurrency?: number;
  /** Polymorfa Calls: call setups per minute per ephemeral id (0 = platform default). */
  readonly maxSetupsPerMinute?: number;
  /** Calls: comma-separated E.164 destination allowlist (empty = any). */
  readonly allowedNumber?: string;
}

/**
 * Who acts in a call when a server credential calls a Calls route. Matches
 * `[A-Za-z0-9._:@-]{1,128}`; the API uses `default` when omitted. Client
 * tokens act as their own participant and cannot set this field.
 */
export type VoipParticipantReference = string;

/** Body for `POST /messaging/voip/calls`. */
export interface VoipPlaceCallRequest {
  /** Phone number in E.164 form or a WhatsApp user ID. */
  readonly to?: string;
  /** Ad-hoc group of 2 to 31 distinct people. Mutually exclusive with to. */
  readonly participants?: readonly string[];
  /** Public group ID; mutually exclusive with to and participants. */
  readonly groupId?: string;
  /** Connection that places the call. Required with a server credential. */
  readonly connection?: string;
  readonly video?: boolean;
  /** Claim the call for the placing participant. */
  readonly exclusive?: boolean;
  readonly participant?: VoipParticipantReference;
}

export interface VoipPlaceCallResult {
  readonly callId: string;
  readonly connection: string;
  readonly video: boolean;
}

export type VoipPlaceCallResponse = SuccessEnvelope<VoipPlaceCallResult>;

/** Server credentials only. Creates a reusable link without joining a call. */
export interface VoipCreateCallLinkRequest {
  readonly connection: string;
  readonly video?: boolean;
}

/** Keep the token private; send the media type that matches the link. */
export interface VoipPreviewCallLinkRequest extends VoipCreateCallLinkRequest {
  readonly token: string;
}

export interface VoipCreatedCallLink {
  readonly connection: string;
  readonly token: string;
  readonly url: string;
  readonly video: boolean;
}

export interface VoipPreviewedCallLink {
  readonly connection: string;
  readonly video: boolean;
  readonly creator: ConversationIdentity;
  readonly approvalRequired: boolean;
  /** WhatsApp-reported role for this Connection, not an API permission grant. */
  readonly isAdmin: boolean;
}

export type VoipCreatedCallLinkResponse = SuccessEnvelope<VoipCreatedCallLink>;
export type VoipPreviewedCallLinkResponse =
  SuccessEnvelope<VoipPreviewedCallLink>;

/** Body for `POST /messaging/voip/calls/{callId}/accept`. */
export interface VoipAcceptCallRequest {
  /**
   * Claim the call. Other participants then receive `409 call_claimed` and
   * their connections close. Without a claim, later accepts join the call.
   */
  readonly exclusive?: boolean;
  readonly video?: boolean;
  readonly participant?: VoipParticipantReference;
}

export interface VoipAcceptCallResult {
  /** `true` once the call is answered, including when this accept joined it. */
  readonly answered: boolean;
  /** Participant reference that answered the call. */
  readonly answeredBy: string;
  /** Whether a participant holds an exclusive claim on the call. */
  readonly exclusive: boolean;
}

export type VoipAcceptCallResponse = SuccessEnvelope<VoipAcceptCallResult>;

/** Body for `POST /messaging/voip/calls/{callId}/leave`. */
export interface VoipLeaveCallRequest {
  /** Media connection to close. Matches `[A-Za-z0-9_-]{8,64}`. */
  readonly connectionId: string;
  /** Server credentials only: the participant that owns the connection. */
  readonly participant?: VoipParticipantReference;
}

/** SDK that sent a call report. */
export interface VoipCallReportClient {
  /** Package name. Matches `[a-z0-9@/._-]{1,32}`. */
  readonly sdk: string;
  /** `MAJOR.MINOR.PATCH` with an optional `-` or `+` suffix, at most 32 characters. */
  readonly version: string;
  readonly platform: "browser" | "node" | "other";
}

/**
 * Figures an app measured for one connection. Omit what you did not
 * measure; send at least one.
 */
export interface VoipCallQuality {
  /** Round-trip time in milliseconds, 0–60000. */
  readonly rttMs?: number;
  /** Receive jitter in milliseconds, 0–60000. */
  readonly jitterMs?: number;
  /** Packets lost since the connection started. */
  readonly packetsLost?: number;
  /** Packets received since the connection started. */
  readonly packetsReceived?: number;
  /** Negotiated audio codec, for example `audio/opus`. */
  readonly audioCodec?: string;
  readonly videoCodec?: string;
  /** Local ICE candidate type in use; `relay` means a TURN relay. */
  readonly candidateType?: "host" | "srflx" | "prflx" | "relay";
  /** Times this connection reconnected so far, 0–1000. */
  readonly reconnects?: number;
}

export type VoipCallErrorCode =
  | "media_permission_denied"
  | "device_not_found"
  | "device_in_use"
  | "ice_failed"
  | "negotiation_failed"
  | "media_timeout"
  | "reconnect_exhausted"
  | "token_refresh_failed"
  | "unsupported_browser"
  | "other";

interface VoipCallReportBase {
  /** The connection the report is about. Matches `[A-Za-z0-9_-]{8,64}`. */
  readonly connectionId: string;
  /** Server credentials only: the participant that owns the connection. */
  readonly participant?: VoipParticipantReference;
  readonly client?: VoipCallReportClient;
}

export interface VoipCallQualityReport extends VoipCallReportBase {
  readonly kind: "quality";
  readonly quality: VoipCallQuality;
}

export interface VoipCallErrorReport extends VoipCallReportBase {
  readonly kind: "error";
  readonly error: { readonly code: VoipCallErrorCode };
}

/** Body for `POST /messaging/voip/calls/{callId}/reports`. */
export type VoipCallReportRequest = VoipCallQualityReport | VoipCallErrorReport;

/** Body for `POST /messaging/voip/calls/{callId}/reject`. */
export interface VoipRejectCallRequest {
  /** Server credentials only: the participant declining the call. */
  readonly participant?: VoipParticipantReference;
}

/** Body for `POST /messaging/voip/calls/{callId}/participants`. */
export interface VoipAddParticipantRequest {
  /** Phone number in E.164 form or a WhatsApp user ID. */
  readonly to: string;
}

export type VoipParticipantState = "invited" | "ringing" | "connected" | "left";

export interface VoipParticipant {
  readonly handRaised?: boolean;
  readonly id: string;
  readonly phoneNumber?: string;
  readonly bsuid?: string;
  readonly username?: string;
  readonly audioMuted: boolean;
  readonly video: boolean;
  readonly state: VoipParticipantState;
}

export type VoipAddParticipantResponse = SuccessEnvelope<VoipParticipant>;

/** Call settings for one connection (`/platform/connections/{connection}/call-settings`). */
export interface ConnectionCallSettings {
  /** Read-only RFC3339 exclusion end, or null. Null is not a coverage guarantee. */
  readonly simultaneousCallsCoverageExcludedUntil: string | null;
  /**
   * Whether the connection can place, answer and receive calls. While `false`,
   * those actions fail with `calls_disabled`, incoming calls are declined and
   * SIP trunks cannot call through the connection. Calls in progress continue.
   */
  readonly callsEnabled: boolean;
  /**
   * Conference mode, `true` by default. When `true`, every participant you
   * connect to a call (browser, app and server connections, and SIP trunk
   * callers) hears the WhatsApp party and each other. When `false`, each
   * hears only the WhatsApp party. The WhatsApp party always hears all of
   * your participants, and nobody hears their own audio, including from
   * their other connections.
   */
  readonly conferenceMode: boolean;
  /**
   * Where incoming WhatsApp calls ring. `clients` rings your connected
   * participants; `sip_trunk` also sends each call to `sipTrunkId`.
   */
  readonly inboundRoute: CallInboundRoute;
  /** The SIP trunk that receives incoming calls, or `null` when `inboundRoute` is `clients`. */
  readonly sipTrunkId: string | null;
  /** Whether an answer from the SIP trunk claims the call. `true` by default. */
  readonly sipClaim: boolean;
  /**
   * On a Cloud API connection, whether Polymorfa Calls answers incoming calls.
   * `false` by default: your Graph API integration answers them. Connections on a
   * linked device ignore it.
   */
  readonly hostCloudApiCalls: boolean;
  /**
   * Simultaneous calls, `false` by default. When `true`, this Connection holds
   * unlimited concurrent calls (incoming, placed and campaign calls).
   * Linked-device Connections only; Cloud API Connections ignore it. WhatsApp's own
   * apps never hold two calls at once, so this behavior is unusual for a
   * WhatsApp account. It voids Ban Insurance: a ban whose 30-day window
   * overlaps any period this setting was on is not refunded.
   */
  readonly simultaneousCalls: boolean;
  /**
   * Increases on every change; `0` while the connection uses the defaults. Send
   * it as `expectedRevision` so an update cannot overwrite another change.
   */
  readonly revision: number;
  /** ISO 8601 timestamp of the last change, or `null` while the connection uses the defaults. */
  readonly updatedAt: string | null;
}

export type CallInboundRoute = "clients" | "sip_trunk";

/**
 * Changes the settings you send; omitted settings keep their values. Send at
 * least one setting.
 */
export interface UpdateConnectionCallSettingsRequest {
  /** `false` turns calling off for the connection; `true` turns it back on. */
  readonly callsEnabled?: boolean;
  /**
   * `true` lets the participants you connect hear each other as well as the
   * WhatsApp party; `false` lets each hear only the WhatsApp party.
   */
  readonly conferenceMode?: boolean;
  /** Where incoming WhatsApp calls ring. `clients` clears the trunk. */
  readonly inboundRoute?: CallInboundRoute;
  /**
   * A trunk of the connection's project with direction `outbound` or `both`.
   * Required when switching to `sip_trunk`; omit it to keep the stored trunk.
   */
  readonly sipTrunkId?: string | null;
  readonly sipClaim?: boolean;
  /** `true` has Polymorfa Calls answer a Cloud API connection's incoming calls. */
  readonly hostCloudApiCalls?: boolean;
  /**
   * `true` lets this linked-device Connection hold unlimited concurrent calls;
   * `false` returns it to one call at a time. Applies to calls that start
   * after the change. Turning it on requires `acknowledgeRisk: true` and a
   * team API key (a project token is refused with `permission_denied`). It
   * voids Ban Insurance for any ban whose 30-day window overlaps a period it
   * was on.
   */
  readonly simultaneousCalls?: boolean;
  /**
   * Required as `true` when the update turns `simultaneousCalls` on: confirms
   * that you accept the unusual-behavior risk and the loss of Ban Insurance
   * for this Connection. Sent alone, it is not a change. Later updates to other
   * settings need no new acknowledgment.
   */
  readonly acknowledgeRisk?: boolean;
  /**
   * Published simultaneous-call terms version to accept while turning
   * `simultaneousCalls` on. Read it with `Client.featureTerms.list`.
   */
  readonly acceptTerms?: string;
  /** Language of the accepted terms. Defaults to `en`. */
  readonly termsLocale?: "en" | "pt-BR";
  /**
   * Apply the update only if the settings still have this `revision`;
   * otherwise it fails with `PolymorfaConflictError` (`state_conflict`).
   */
  readonly expectedRevision?: number;
}

export type ConnectionCallSettingsResponse =
  SuccessEnvelope<ConnectionCallSettings>;

/** A person's call permission on a Cloud API number. */
export type CallPermissionStatus =
  "none" | "temporary" | "permanent" | "revoked";

/**
 * How the last change was learned: the person's reply (`user_action`),
 * WhatsApp acting on its own (`automatic`), asking WhatsApp (`sync`), or a
 * call WhatsApp refused for lack of permission (`call_refused`).
 */
export type CallPermissionSource =
  "user_action" | "automatic" | "sync" | "call_refused";

/** One of WhatsApp's limits on an action, for example one request per day. */
export interface CallPermissionLimit {
  /** ISO 8601 duration of the window, for example `PT24H` or `P7D`. */
  readonly period: string;
  readonly maxAllowed: number;
  readonly used: number;
  /** When the window resets, when WhatsApp reports it. */
  readonly resetsAt: string | null;
}

export interface CallPermissionAction {
  /** Whether WhatsApp allows the action now. */
  readonly allowed: boolean;
  readonly limits: readonly CallPermissionLimit[];
}

/** A person's call permission, without the conversation it belongs to. */
export interface CallPermissionState {
  /**
   * `none`: no permission. `temporary`: granted until `expiresAt`.
   * `permanent`: granted without expiry. `revoked`: the person declined or
   * withdrew permission, or WhatsApp withdrew it after unanswered calls.
   */
  readonly status: CallPermissionStatus;
  /** When a temporary permission ends; `null` otherwise. */
  readonly expiresAt: string | null;
  /** `null` when nothing is recorded. */
  readonly source: CallPermissionSource | null;
  readonly updatedAt: string | null;
  /** When WhatsApp was last asked, or `null`. */
  readonly checkedAt: string | null;
  /**
   * `true` when WhatsApp was asked during this request. `false` returns the
   * stored state because WhatsApp could not be reached.
   */
  readonly fresh: boolean;
  /** WhatsApp's limits, present when `fresh` is `true`. */
  readonly actions: {
    /** Whether this number can send the person a call permission request now. */
    readonly requestPermission: CallPermissionAction | null;
    /** Whether this number can call the person now. */
    readonly startCall: CallPermissionAction | null;
  } | null;
}

/** `GET /messaging/{connection}/call-permissions/{to}`. */
export interface CallPermission extends CallPermissionState {
  readonly conversation: ConversationIdentity;
}

export type CallPermissionResponse = SuccessEnvelope<CallPermission>;

/** Body for `POST /messaging/voip/calls/check`. */
export interface VoipCheckCallRequest {
  /** The connection (number) that would place the call. */
  readonly connection: string;
  /** User ID or phone number in E.164 format. */
  readonly to: string;
}

/** The first reason a call placed now would be refused. */
export type VoipCallRefusal =
  | "calls_disabled"
  | "call_recipient_opted_out"
  | "call_destination_blocked"
  | "call_permission_required"
  | "call_limit_reached";

export interface VoipCallCheck {
  /** Whether a call placed now would pass every check Polymorfa and WhatsApp report. */
  readonly allowed: boolean;
  readonly refusal: VoipCallRefusal | null;
  /** The person's call permission on a Cloud API number; `null` on linked-device numbers. */
  readonly permission: CallPermissionState | null;
}

export type VoipCheckCallResponse = SuccessEnvelope<VoipCallCheck>;

export type ListConnectionsResponse = SuccessEnvelope<readonly Connection[]>;
export type GetConnectionResponse = SuccessEnvelope<Connection>;
export type UpdateConnectionResponse = SuccessEnvelope<Connection>;
export type GetConnectionAccountResponse = SuccessEnvelope<WhatsAppAccount>;

export type MessageKind =
  | "text"
  | "image"
  | "file"
  | "voice"
  | "video"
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
  | "call_permission_request"
  | "order_details"
  | "order_status";

export interface QuotedMessage {
  readonly id: string;
  readonly type?: string;
  readonly text?: string;
}

export interface MessageTemplateSend {
  readonly name: string;
  readonly language: string;
  readonly components?: readonly unknown[];
}

export type ProductMessageMedia =
  | {
      readonly url: string;
      readonly base64?: never;
      readonly mimeType?: string;
    }
  | {
      readonly url?: never;
      readonly base64: string;
      readonly mimeType?: string;
    };

export interface ProductMessageContent {
  readonly businessOwnerId: string;
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly currencyCode: string;
  readonly priceAmount1000: number;
  readonly salePriceAmount1000?: number;
  readonly retailerId?: string;
  readonly url?: string;
  readonly imageCount?: number;
  readonly image?: ProductMessageMedia;
  readonly body?: string;
  readonly footer?: string;
}

export interface ProductListMessageSection {
  readonly title?: string;
  readonly productIds: readonly string[];
}

export interface ProductListMessageContent {
  readonly businessOwnerId: string;
  readonly title: string;
  readonly description?: string;
  readonly buttonText: string;
  readonly footer?: string;
  readonly sections: readonly ProductListMessageSection[];
}

export type OrderMessageStatus = "inquiry" | "accepted" | "declined";

export interface OrderMessageContent {
  readonly id: string;
  readonly thumbnailBase64?: string;
  readonly itemCount: number;
  readonly status: OrderMessageStatus;
  readonly message?: string;
  readonly title?: string;
  readonly sellerId: string;
  readonly token?: string;
  readonly totalAmount1000: number;
  readonly totalCurrencyCode: string;
  readonly catalogType?: string;
}

export interface ListMessageRow {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
}

export interface ListMessageSection {
  readonly title?: string;
  readonly rows: readonly ListMessageRow[];
}

export interface ListMessageContent {
  readonly title: string;
  readonly description?: string;
  readonly buttonText: string;
  readonly footer?: string;
  readonly sections: readonly ListMessageSection[];
}

export type MessageButton =
  | {
      readonly type: "url";
      readonly text: string;
      readonly url: string;
    }
  | {
      readonly type: "call";
      readonly text: string;
      readonly phoneNumber: string;
    }
  | {
      readonly type: "reply";
      readonly text: string;
      readonly id: string;
    }
  | {
      readonly type: "copy";
      readonly text: string;
      readonly copyCode: string;
    }
  | {
      readonly type: "catalog";
      readonly text: string;
      readonly businessPhoneNumber: string;
      readonly catalogProductId?: string;
    };

/** One media source; the API enforces size, URL and decoded media limits. */
export type InteractiveMediaSource = {
  readonly mimeType?: string;
} & (
  | { readonly url: string; readonly base64?: never }
  | { readonly base64: string; readonly url?: never }
);

export type ButtonsMedia = InteractiveMediaSource &
  (
    | {
        readonly type: "image";
        readonly thumbnail?: never;
        readonly filename?: never;
      }
    | {
        readonly type: "video";
        readonly thumbnail?: string;
        readonly filename?: never;
      }
    | {
        readonly type: "document";
        readonly filename?: string;
        readonly thumbnail?: never;
      }
  );

/** Linked Devices accepts ten total buttons with at most three CTAs.
 * Replies can mix with URL/call; copy/catalog cannot mix with replies.
 * Official API accepts three replies; media headers require approved templates. */
export type ButtonsMessageContent = {
  readonly body: string;
  readonly footer?: string;
  readonly buttons: readonly MessageButton[];
} & (
  | { readonly title?: string; readonly media?: never }
  | { readonly title?: never; readonly media: ButtonsMedia }
);

/** Each card has replies or CTAs; IDs are unique across the complete carousel. */
export type CarouselCard = {
  readonly body: string;
  readonly buttons: readonly MessageButton[];
} & (
  | {
      readonly image: InteractiveMediaSource;
      readonly video?: never;
      readonly thumbnail?: never;
    }
  | {
      readonly video: InteractiveMediaSource & { readonly thumbnail?: string };
      readonly image?: never;
      readonly thumbnail?: never;
    }
);

/** Linked Devices only: 2–10 image/video cards, at most 50 MiB total media. */
export interface CarouselMessageContent {
  readonly body: string;
  readonly footer?: string;
  readonly cards: readonly CarouselCard[];
}

export interface AddressMessageContent {
  readonly body: string;
  readonly buttonText?: string;
  readonly footer?: string;
  readonly country?: string;
}

export interface FlowNavigateMessageContent {
  readonly body: string;
  readonly buttonText: string;
  readonly footer?: string;
  readonly id: string;
  readonly token: string;
  readonly action: "navigate";
  readonly screen: string;
  readonly dataJson?: string;
}

export interface FlowDataExchangeMessageContent {
  readonly body: string;
  readonly buttonText: string;
  readonly footer?: string;
  readonly id: string;
  readonly token: string;
  readonly action: "data_exchange";
  readonly screen?: never;
  readonly dataJson?: never;
}

export type FlowMessageContent =
  FlowNavigateMessageContent | FlowDataExchangeMessageContent;

export interface ConversationIdentity {
  readonly id: string;
  readonly phoneNumber?: string;
  readonly bsuid?: string;
  readonly username?: string;
}

/**
 * Who receives a message. `username` on its own selects the person who has it
 * now, on Linked Devices Connections. Beside `id`, `phoneNumber` or `bsuid` it
 * is informational. A username can change owner: store the `id` from the
 * response.
 */
export type ConversationReference = Partial<ConversationIdentity> &
  (
    | { readonly id: string }
    | { readonly phoneNumber: string }
    | { readonly bsuid: string }
    | { readonly username: string }
  ) &
  (
    | { readonly usernameKey?: never }
    | {
        readonly username: string;
        /** Key that protects the username: 4 digits, or 6 uppercase letters and digits. */
        readonly usernameKey?: string;
      }
  );

export interface MessageSendContext {
  readonly transport?: MessageTransport;
  readonly conversation: ConversationReference;
  readonly isForwarded?: boolean;
  readonly mentions?: readonly string[];
  readonly quotedMessage?: QuotedMessage;
}

export interface SendTextMessageRequest extends MessageSendContext {
  readonly content: { readonly text: string };
}

/** One media source: a public URL, base64 data, or media you uploaded. */
type MediaSource<Descriptor> =
  | {
      readonly url: string;
      readonly base64?: never;
      readonly descriptor?: never;
      readonly mimeType?: string;
    }
  | {
      readonly url?: never;
      readonly base64: string;
      readonly descriptor?: never;
      readonly mimeType?: string;
    }
  | {
      readonly url?: never;
      readonly base64?: never;
      readonly descriptor: Descriptor;
      /** Set `descriptor.mimeType` instead. */
      readonly mimeType?: never;
    };

/** A preview goes in `descriptor.thumbnail` when you send a descriptor. */
type MediaThumbnail =
  | {
      /** Base64 JPEG of at most 16 KiB. Linked Devices connections only. */
      readonly thumbnail?: string;
      readonly descriptor?: never;
    }
  | { readonly thumbnail?: never; readonly descriptor: object };

export type ImageMessageContent = MediaSource<ImageMediaDescriptor> & {
  readonly caption?: string;
  /**
   * `standard` is the default. `hd` asks for a WhatsApp HD pair. HD pairs are
   * not sent yet: an `hd` request is sent once, as supplied.
   */
  readonly quality?: "standard" | "hd";
};

export type VideoMessageContent = MediaSource<VideoMediaDescriptor> &
  MediaThumbnail & { readonly caption?: string };

export type FileMessageContent = MediaSource<FileMediaDescriptor> &
  MediaThumbnail & {
    readonly caption?: string;
    readonly filename?: string;
  };

export type VoiceMessageContent = MediaSource<VoiceMediaDescriptor> & {
  readonly caption?: string;
  /** Send as a voice note. */
  readonly ptt?: boolean;
};

/** A sticker image given as a public URL or base64 data. */
export type StickerSource =
  | { readonly url: string; readonly base64?: never }
  | { readonly url?: never; readonly base64: string };

export interface StickerDetails {
  /** At most 10 emojis that describe the sticker. */
  readonly emojis?: readonly string[];
  /** Text a screen reader announces. */
  readonly accessibilityLabel?: string;
}

export type StickerMessageContent = StickerDetails &
  (
    | (StickerSource & { readonly descriptor?: never })
    | {
        readonly url?: never;
        readonly base64?: never;
        readonly descriptor: StickerMediaDescriptor;
      }
  );

interface StickerPackDetails {
  readonly id: string;
  readonly name: string;
  readonly publisher: string;
  readonly description?: string;
  readonly caption?: string;
}

/** A pack the API builds from 1 to 100 images. */
export interface BuiltStickerPack extends StickerPackDetails {
  readonly items: readonly (StickerDetails &
    StickerSource & { readonly fileName?: string })[];
  readonly trayIcon?: StickerSource;
  readonly descriptor?: never;
  readonly forwardMedia?: never;
}

/** A pack you built, encrypted and uploaded as a ZIP file. */
export interface UploadedStickerPack extends StickerPackDetails {
  readonly items: readonly (StickerDetails & {
    readonly fileName: string;
    readonly stickerType: StickerType;
  })[];
  readonly descriptor: StickerPackMediaDescriptor;
  readonly trayIconFileName?: string;
  readonly thumbnailDescriptor?: StickerPackThumbnailDescriptor;
  readonly trayIcon?: never;
  readonly forwardMedia?: never;
}

/** Forwards a received pack. */
export interface ForwardedStickerPack {
  /** The `forwardMedia` value of the received pack. */
  readonly forwardMedia: string;
  readonly id?: never;
  readonly items?: never;
  readonly descriptor?: never;
}

export type StickerPackMessageContent =
  BuiltStickerPack | UploadedStickerPack | ForwardedStickerPack;

export type SendMediaMessageRequest = MessageSendContext & {
  readonly content:
    | { readonly image: ImageMessageContent }
    | { readonly video: VideoMessageContent }
    | { readonly file: FileMessageContent }
    | { readonly voice: VoiceMessageContent }
    | { readonly sticker: StickerMessageContent }
    | { readonly stickerPack: StickerPackMessageContent };
};

export interface SendPollMessageRequest extends MessageSendContext {
  readonly content: {
    readonly poll: {
      readonly title: string;
      readonly options: readonly string[];
      readonly multiSelect?: boolean;
    };
  };
}

export interface SendLocationMessageRequest extends MessageSendContext {
  readonly content: {
    readonly location: {
      readonly lat: number;
      readonly long: number;
      readonly address?: string;
    };
  };
}

export interface SendContactMessageRequest extends MessageSendContext {
  readonly content: { readonly contact: { readonly vcard: string } };
}

export interface SendPhoneNumberRequest extends MessageSendContext {
  readonly content: {
    readonly requestPhoneNumber: Readonly<Record<string, never>>;
  };
}

export interface SendProductMessageRequest extends MessageSendContext {
  readonly content: { readonly product: ProductMessageContent };
}

export interface SendProductListMessageRequest extends MessageSendContext {
  readonly content: { readonly productList: ProductListMessageContent };
}

export interface SendOrderMessageRequest extends MessageSendContext {
  readonly content: { readonly order: OrderMessageContent };
}

export interface SendListMessageRequest extends MessageSendContext {
  readonly content: { readonly list: ListMessageContent };
}

export interface SendCarouselMessageRequest extends MessageSendContext {
  readonly content: { readonly carousel: CarouselMessageContent };
}

export interface SendButtonsMessageRequest extends MessageSendContext {
  readonly content: { readonly buttons: ButtonsMessageContent };
}

export interface SendAddressMessageRequest extends MessageSendContext {
  readonly content: { readonly addressMessage: AddressMessageContent };
}

export interface SendFlowMessageRequest extends MessageSendContext {
  readonly content: { readonly flow: FlowMessageContent };
}

/**
 * Asks the person for permission to call them. Cloud API numbers only;
 * WhatsApp limits how often you can ask.
 */
export interface CallPermissionRequestMessageContent {
  /** Why you want to call, shown above WhatsApp's allow and decline buttons. 1 to 1,024 characters. */
  readonly body: string;
}

export interface SendCallPermissionRequestMessageRequest extends MessageSendContext {
  readonly content: {
    readonly callPermissionRequest: CallPermissionRequestMessageContent;
  };
}

/** An amount in centavos: `value` is the amount times `offset` (always 100 for BRL). */
export interface PaymentOrderAmount {
  readonly value: number;
  readonly offset: 100;
}

export type PixKeyType = "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP";

/**
 * A Brazil order with payment instructions (payment orders beta, Official API
 * Connections only). Polymorfa validates and relays the order; it does not
 * collect, hold or confirm funds. Use a new `referenceId` for every order.
 */
export interface PixDynamicCodePayment {
  /** Dynamic Pix copy-and-paste code from your bank or payment provider. */
  readonly code: string;
  readonly merchantName: string;
  readonly key: string;
  readonly keyType: PixKeyType;
}

/** Ways to pay; provide at least one. */
export type OrderPaymentSettings = {
  readonly pixDynamicCode?: PixDynamicCodePayment;
  /** HTTPS checkout link. */
  readonly paymentLink?: { readonly uri: string };
  /** Boleto digitable line of 47 or 48 digits. */
  readonly boleto?: { readonly digitableLine: string };
} & (
  | { readonly pixDynamicCode: PixDynamicCodePayment }
  | { readonly paymentLink: { readonly uri: string } }
  | { readonly boleto: { readonly digitableLine: string } }
);

/** Itemized order lines and totals. */
export interface OrderDetailsItemization {
  readonly catalogId?: string;
  readonly expiration?: {
    /** Unix seconds, at least 300 seconds from now. */
    readonly timestamp: number;
    readonly description: string;
  };
  readonly items: readonly {
    readonly retailerId: string;
    readonly name: string;
    readonly amount: PaymentOrderAmount;
    readonly quantity: number;
    readonly saleAmount?: PaymentOrderAmount;
  }[];
  /** Sum of each item's saleAmount (or amount) times quantity. */
  readonly subtotal: PaymentOrderAmount;
  readonly tax: PaymentOrderAmount & { readonly description?: string };
  readonly shipping?: PaymentOrderAmount & { readonly description?: string };
  readonly discount?: PaymentOrderAmount & {
    readonly description?: string;
    readonly programName?: string;
  };
}

/**
 * A Brazil order with payment instructions (payment orders beta, Official API
 * Connections only). Polymorfa validates and relays the order; it does not
 * collect, hold or confirm funds. Use a new `referenceId` for every order.
 */
export type OrderDetailsMessageContent = {
  /** 1 to 60 letters, digits, underscores, dashes or dots. */
  readonly referenceId: string;
  readonly type: "digital-goods" | "physical-goods";
  /** At most 1,024 characters. */
  readonly body: string;
  /** At most 60 characters. */
  readonly footer?: string;
  readonly currency: "BRL";
  /** With `order`, equals subtotal + tax + shipping - discount. */
  readonly totalAmount: PaymentOrderAmount;
  readonly paymentSettings: OrderPaymentSettings;
} & (
  | {
      /** Itemized order. */
      readonly order: OrderDetailsItemization;
      /** HTTPS image shown as the thumbnail. */
      readonly headerImageUrl?: string;
    }
  | { readonly order?: undefined; readonly headerImageUrl?: undefined }
);

export type OrderStatus =
  | "pending"
  | "processing"
  | "partially_shipped"
  | "shipped"
  | "completed"
  | "canceled";
export type OrderPaymentStatus = "pending" | "captured" | "failed";

/**
 * Updates a Brazil order sent with `orderDetails`. Send `payment.status`
 * after your payment provider confirms it; `captured` shows the order as paid.
 * Provide `order`, `payment`, or both.
 */
export type OrderStatusMessageContent = {
  readonly referenceId: string;
  readonly body: string;
  readonly footer?: string;
} & (
  | {
      readonly order: {
        readonly status: OrderStatus;
        readonly description?: string;
      };
      readonly payment?: {
        readonly status: OrderPaymentStatus;
        readonly timestamp?: number;
      };
    }
  | {
      readonly order?: {
        readonly status: OrderStatus;
        readonly description?: string;
      };
      readonly payment: {
        readonly status: OrderPaymentStatus;
        readonly timestamp?: number;
      };
    }
);

export interface SendOrderDetailsMessageRequest extends MessageSendContext {
  readonly content: { readonly orderDetails: OrderDetailsMessageContent };
}

export interface SendOrderStatusMessageRequest extends MessageSendContext {
  readonly content: { readonly orderStatus: OrderStatusMessageContent };
}

export interface SendTemplateMessageRequest extends MessageSendContext {
  readonly content: { readonly template: MessageTemplateSend };
}

export type SendMessageRequest =
  | SendTextMessageRequest
  | SendMediaMessageRequest
  | SendPollMessageRequest
  | SendLocationMessageRequest
  | SendContactMessageRequest
  | SendPhoneNumberRequest
  | SendProductMessageRequest
  | SendProductListMessageRequest
  | SendOrderMessageRequest
  | SendListMessageRequest
  | SendButtonsMessageRequest
  | SendCarouselMessageRequest
  | SendAddressMessageRequest
  | SendFlowMessageRequest
  | SendCallPermissionRequestMessageRequest
  | SendOrderDetailsMessageRequest
  | SendOrderStatusMessageRequest
  | SendTemplateMessageRequest;

export interface MessageOperation {
  readonly operationId: string;
  /** Pending and unknown remain fenced; rejected proves no provider attempt. */
  readonly status: "pending" | "unknown" | "completed" | "rejected";
  readonly transport?: Exclude<MessageTransport, "auto">;
  /** Present for a terminal rejection before the provider effect. */
  readonly rejectionCode?: "hybrid_authority_unavailable";
  readonly receipt?: {
    readonly whatsapp_ids: WhatsAppMessageIds;
    readonly timestamp: string;
  };
}
export type MessageOperationResponse = SuccessEnvelope<MessageOperation>;

export interface MessageReceipt extends MessageRoutingMetadata {
  readonly id: string;
  readonly whatsapp_ids: WhatsAppMessageIds;
  /** @deprecated Temporary singular reference for older consumers; use `whatsapp_ids`. */
  readonly whatsapp_id?: string;
  readonly conversation: ConversationIdentity;
  readonly timestamp: string;
  readonly status: string;
}

export interface MessageResponse extends MessageReceipt {
  readonly type: string;
  /** The content you sent. */
  readonly content: SendMessageRequest["content"];
  readonly mediaId?: string;
  /** ID of the high-definition original when an image was sent as an HD pair. */
  readonly hdMessageId?: string;
}

export type SendMessageResponse = SuccessEnvelope<MessageResponse>;
export type SendReactionResponse = SuccessEnvelope<MessageReceipt>;
export type StarMessageResponse = SuccessEnvelope<{ readonly status: string }>;

export interface SeenRequest {
  readonly conversation: ConversationReference;
  readonly id: string;
}

export interface TypingRequest {
  readonly conversation: ConversationReference;
  /** Required on Official Connections: an inbound message to mark read while showing typing. */
  readonly id?: string;
  readonly state: "typing" | "recording" | "paused";
}

export interface ReactRequest {
  readonly transport?: MessageTransport;
  readonly conversation: ConversationReference;
  readonly id: string;
  readonly reaction: string;
}

export interface StarRequest {
  readonly conversation: ConversationReference;
  readonly id: string;
  readonly star: boolean;
}

export interface WebhookRetryConfig {
  readonly attempts: number;
  readonly delaySeconds: number;
  readonly policy: "linear" | "exponential" | "constant" | string;
}

export interface WebhookHeader {
  readonly name: string;
  readonly value: string;
}

export interface Webhook {
  readonly id: string;
  readonly tenantId: string;
  readonly connection?: string;
  readonly url: string;
  readonly events: readonly string[];
  readonly retries: WebhookRetryConfig;
  readonly headers: readonly WebhookHeader[];
  readonly enabled: boolean;
  readonly format?: "native" | "meta";
  /**
   * First day without the phone on which this webhook receives
   * `connection.phone_offline` (7-13, default 10). WhatsApp signs the linked
   * device out on day 14. To stop the warning, leave the event out of
   * the webhook's events.
   */
  readonly phoneOfflineStartDay?: number;
  readonly createdAt: string;
}

export interface CreateWebhookRequest {
  readonly connection?: string;
  readonly url: string;
  readonly events?: readonly string[];
  readonly hmacKey?: string;
  readonly retries?: WebhookRetryConfig;
  readonly headers?: readonly WebhookHeader[];
  readonly format?: "native" | "meta";
  /**
   * First day without the phone on which this webhook receives
   * `connection.phone_offline` (7-13, default 10). WhatsApp signs the linked
   * device out on day 14. To stop the warning, leave the event out of
   * the webhook's events.
   */
  readonly phoneOfflineStartDay?: number;
}

export interface UpdateWebhookRequest {
  readonly url?: string;
  readonly events?: readonly string[];
  readonly hmacKey?: string;
  readonly retries?: WebhookRetryConfig;
  readonly headers?: readonly WebhookHeader[];
  readonly enabled?: boolean;
  readonly format?: "native" | "meta";
  /**
   * First day without the phone on which this webhook receives
   * `connection.phone_offline` (7-13, default 10). WhatsApp signs the linked
   * device out on day 14. To stop the warning, leave the event out of
   * the webhook's events.
   */
  readonly phoneOfflineStartDay?: number;
}

export type ListWebhooksResponse = SuccessEnvelope<readonly Webhook[]>;
export type CreateWebhookResponse = SuccessEnvelope<Webhook>;
export type GetWebhookResponse = SuccessEnvelope<Webhook>;
export type UpdateWebhookResponse = SuccessEnvelope<Webhook>;

export type TemplateSurface = "cloud" | "whatsmeow" | "sandbox";
export type TemplateCategory = "MARKETING" | "UTILITY" | "AUTHENTICATION";
export type TemplateKind =
  "standard" | "carousel" | "authentication" | "limited_time_offer";
export type TemplateVariableType = "text" | "number" | "currency" | "date_time";

export interface TemplateVariable {
  readonly name: string;
  readonly type: TemplateVariableType;
  readonly example: string;
}

export type TemplateHeader =
  | { readonly format: "none" }
  | { readonly format: "text"; readonly text: string }
  | {
      readonly format: "image" | "video" | "document";
      readonly example?: string;
      readonly filename?: string;
    }
  | {
      readonly format: "location";
      readonly example?: {
        readonly latitude: number;
        readonly longitude: number;
        readonly name?: string;
        readonly address?: string;
      };
    };

export type TemplateButton =
  | { readonly type: "quick_reply"; readonly text: string }
  | {
      readonly type: "url";
      readonly text: string;
      readonly url: string;
    }
  | {
      readonly type: "phone";
      readonly text: string;
      readonly phone: string;
    }
  | {
      readonly type: "copy_code";
      readonly text?: string;
      readonly example?: string;
    };

export interface TemplateCarouselCard {
  readonly header: Extract<
    TemplateHeader,
    { readonly format: "image" | "video" | "document" }
  >;
  readonly body: string;
  readonly buttons?: readonly TemplateButton[];
}

export interface TemplateDefinition {
  readonly version: 1;
  readonly kind: TemplateKind;
  readonly category: TemplateCategory;
  readonly language: string;
  readonly header?: TemplateHeader;
  readonly body: string;
  readonly footer?: string;
  readonly buttons?: readonly TemplateButton[];
  readonly carousel?: { readonly cards: readonly TemplateCarouselCard[] };
  readonly authentication?: {
    readonly otpType: "copy_code" | "one_tap";
    readonly codeExample?: string;
    readonly addSecurityRecommendation?: boolean;
    readonly codeExpirationMinutes?: number;
  };
  readonly limitedTimeOffer?: {
    readonly text: string;
    readonly hasExpiration: boolean;
  };
  readonly variables: readonly TemplateVariable[];
}

export interface ProjectTemplate {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly language: string;
  readonly status: string;
  readonly kind: string;
  readonly definition?: TemplateDefinition | null;
  readonly sampleValues?: Readonly<Record<string, string>> | null;
  readonly cloudLinks: readonly unknown[];
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface CreateProjectTemplateRequest {
  readonly name: string;
  readonly definition: TemplateDefinition;
  readonly sampleValues?: Readonly<Record<string, string>>;
}

export interface UpdateProjectTemplateRequest {
  readonly name?: string;
  readonly status?: string;
  readonly definition?: TemplateDefinition;
  readonly sampleValues?: Readonly<Record<string, string>>;
}

export interface PreviewProjectTemplateRequest {
  readonly values?: Readonly<Record<string, string>>;
  readonly surface?: TemplateSurface;
}

export interface SubmitProjectTemplateRequest {
  readonly connection: string;
}

/** The outcome of submitting a template for one Connection. */
export interface ProjectTemplateSubmission {
  readonly connection: string;
  /** `PENDING` waits for Meta's review. `APPROVED` can be sent now. */
  readonly status: "PENDING" | "APPROVED";
  /** True when the Connection needs no Meta review, so none was requested. */
  readonly autoApproved: boolean;
  /** Meta's template ID, or null when auto-approved. */
  readonly metaTemplateId: string | null;
}

export type ListProjectTemplatesResponse = SuccessEnvelope<
  readonly ProjectTemplate[]
>;
export type ProjectTemplateResponse = SuccessEnvelope<ProjectTemplate>;
export type SubmitProjectTemplateResponse = SuccessEnvelope<
  ProjectTemplate & { readonly submission: ProjectTemplateSubmission }
>;
export type ProjectTemplatePreviewResponse = SuccessEnvelope<
  Readonly<Record<string, unknown>>
>;

/** Stored Linked Devices group settings. Reading requires current membership. */
export interface GroupCapabilities {
  readonly status: "synced" | "unknown";
  readonly syncedAt: string | null;
  readonly checkedAt: string | null;
  readonly capabilities: readonly {
    readonly key: "polls.endTime" | "polls.hideVoters" | "polls.creatorEdit";
    readonly kind: "feature";
    readonly unit: null;
    readonly value: boolean | null;
    readonly source: "server" | "client_default" | null;
  }[];
}
export type GetGroupCapabilitiesResponse = SuccessEnvelope<GroupCapabilities>;

/** A waiting-room action sent through per-request API authorization. */
export type VoipWaitingRoomControlRequest = {
  connectionId: string;
  participant?: string;
  control: { type: "waiting_room_control"; requestId: string } & (
    | { operation: "toggle"; enabled: boolean }
    | { operation: "admit" | "deny"; participantId: string }
  );
};
export interface VoipWaitingRoomControlResult {
  type: "waiting_room_result";
  requestId: string;
  ok: boolean;
  code?: string;
}
export type VoipWaitingRoomControlResponse =
  SuccessEnvelope<VoipWaitingRoomControlResult>;
