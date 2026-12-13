import { assertTestingModeFields } from "./testing-account-mode.js";
import { quickLinkIntent } from "../connection-delivery-validation.js";
import { existingOptions } from "../campaign-existing-validation.js";
import type { SignalCustodyMode } from "../campaign-contracts.js";
import { campaignContractBody } from "../campaign-contract-validation.js";
import { billingLimit, billingPriority } from "../platform/billing-controls.js";
import type { ConnectionConfigurationOverrides } from "./connection-configuration.js";
import { PolymorfaConfigurationError } from "../errors.js";
import type {
  QuickLinkHistorySync,
  QuickLinkMethod,
} from "../platform/quicklink-settings.js";
import type { MessagingRegion } from "../transport/hosts.js";
import { HttpTransport } from "../transport/http.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import type { MessagingCredential } from "../credentials.js";

export interface QuickLinkConfiguration extends ConnectionConfigurationOverrides {
  readonly testing?: {
    /** How the test Connection reaches WhatsApp. `hybrid` needs the `pro` tier. */
    readonly method?: "linked_device" | "cloud_api" | "hybrid";
    /** Defaults to `standard`. Test Connections use no credits. */
    readonly tier?: "standard" | "pro";
    readonly country?: string;
    readonly configuration?: import("./testing-configuration.js").TestingConfiguration;
    readonly editable?: readonly import("./testing-configuration.js").TestingConfigurationField[];
  };
  readonly connectionPreference?: "cloud" | "linked" | "both";
  readonly connectionEnforcement?: "prefer" | "force";
  readonly methods?: readonly QuickLinkMethod[];
  readonly defaultMethod?: QuickLinkMethod | null;
  readonly prefillPhone?: string;
  readonly allowPhoneChange?: boolean;
  readonly historySync?: {
    readonly delivery?: "descriptor";
    readonly consent?: QuickLinkHistorySync;
    readonly mode?: "metadata_only" | "deliver";
    readonly requestFull?: boolean;
  };
}

export type QuickLinkPurpose = "initial" | "add_method" | "reauthorization";
export type QuickLinkConnectionGoal = "single" | "hybrid";
export type QuickLinkConnectionMethodKind = "linked_devices" | "official_api";
export type QuickLinkHybridPhase =
  "cloud_setup" | "linked_pairing" | "repair_linked" | "ready";

/** `auto` picks the closest eligible region when the phone holder opens the link. */
export type QuickLinkRegion = MessagingRegion | "auto";
/** What an automatic region choice is saved on. */
export type QuickLinkAutoRegionTarget = "connection" | "customer";

interface CreateQuickLinkBase {
  readonly projectId?: string;
  /**
   * Region for the new Connection. Omitted, it follows the Customer, project
   * or team default.
   */
  readonly region?: QuickLinkRegion;
  /** Only with `region: "auto"`. Defaults to `connection`. */
  readonly autoRegionTarget?: QuickLinkAutoRegionTarget;
  readonly configuration?: QuickLinkConfiguration;
}
export type CreateQuickLinkRequest = CreateQuickLinkBase &
  (
    | {
        readonly purpose?: "initial";
        readonly signalMode?: SignalCustodyMode;
        readonly connection?: never;
        readonly addMethod?: never;
        readonly connectionGoal?: QuickLinkConnectionGoal;
        readonly customerId?: string;
        readonly externalId?: string;
        readonly billingControls?: {
          readonly limitCredits: number | null;
          readonly priority: number;
        };
      }
    | {
        readonly purpose: "add_method";
        readonly connection: string;
        readonly addMethod: QuickLinkConnectionMethodKind;
        readonly signalMode?: never;
        readonly connectionGoal?: "hybrid";
        readonly customerId?: never;
        readonly externalId?: never;
        readonly billingControls?: never;
      }
  );

export interface QuickLink {
  readonly purpose: QuickLinkPurpose;
  readonly connectionGoal: QuickLinkConnectionGoal;
  readonly addMethod?: QuickLinkConnectionMethodKind;
  readonly id: string;
  readonly url: string;
  readonly connection: string;
  readonly expiresAt: string | null;
  readonly region?: QuickLinkRegion;
  readonly autoRegionTarget?: QuickLinkAutoRegionTarget;
  /** Regions an automatic choice can select. */
  readonly candidateRegions?: readonly MessagingRegion[];
}

export type QuickLinkStatusValue =
  "pending" | "opened" | "linked" | "connected" | "failed" | "cancelled";

export interface QuickLinkStatus {
  readonly purpose: QuickLinkPurpose;
  readonly connectionGoal: QuickLinkConnectionGoal;
  readonly addMethod?: QuickLinkConnectionMethodKind;
  readonly hybridPhase: QuickLinkHybridPhase | null;
  readonly id: string;
  readonly status: QuickLinkStatusValue;
  readonly connection: string;
  readonly expiresAt: string | null;
  readonly openedAt: string | null;
  readonly connectedAt: string | null;
  readonly errorCode: string | null;
}

export interface CreateQuickLinkResponse {
  readonly success: true;
  readonly data: QuickLink;
}

export interface GetQuickLinkResponse {
  readonly success: true;
  readonly data: QuickLinkStatus;
}

export interface CancelQuickLinkResponse {
  readonly success: true;
  readonly message: string;
}

export interface HybridQuickLinkAvailabilityRequest {
  readonly projectId: string;
  readonly connection: string;
}

export interface HybridQuickLinkAvailability {
  readonly allowed: boolean;
  readonly addMethod: QuickLinkConnectionMethodKind | null;
  readonly methods: readonly {
    readonly kind: QuickLinkConnectionMethodKind;
    readonly status: string;
    readonly enabled: boolean;
  }[];
  readonly resumeQuickLinkId: string | null;
}

export interface HybridQuickLinkAvailabilityResponse {
  readonly success: true;
  readonly data: HybridQuickLinkAvailability;
}

/** Hosted QuickLink lifecycle. Client tokens are rejected before transport. */
export class QuickLinksResource {
  constructor(
    private readonly transport: HttpTransport,
    private readonly credentialType: MessagingCredential["type"],
  ) {}

  create(
    input: CreateQuickLinkRequest = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<CreateQuickLinkResponse>> {
    this.assertServerCredential();
    options = existingOptions(options, quickLinkIntent(input));
    if (input.configuration?.testing?.configuration)
      assertTestingModeFields(input.configuration.testing.configuration);
    if (input.billingControls) {
      billingLimit(input.billingControls.limitCredits);
      billingPriority(input.billingControls.priority);
      if (input.configuration?.testing)
        throw new PolymorfaConfigurationError(
          "Initial billing controls require a real new Connection",
          "billingControls",
        );
    }
    return this.transport.request({
      method: "POST",
      path: "/platform/quicklinks",
      body: campaignContractBody(input),
      ...existingOptions(options),
    });
  }

  availability(
    input: HybridQuickLinkAvailabilityRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<HybridQuickLinkAvailabilityResponse>> {
    this.assertServerCredential();
    return this.transport.request({
      method: "GET",
      path: "/platform/quicklinks/availability",
      query: { projectId: input.projectId, connection: input.connection },
      ...existingOptions(options),
    });
  }

  retrieve(
    id: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<GetQuickLinkResponse>> {
    this.assertServerCredential();
    return this.transport.request({
      method: "GET",
      path: quickLinkPath(id),
      ...existingOptions(options),
    });
  }

  /** An initial real Connection may return HTTP 202 while cleanup is pending. */
  cancel(
    id: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<CancelQuickLinkResponse>> {
    this.assertServerCredential();
    return this.transport.request({
      method: "DELETE",
      path: quickLinkPath(id),
      ...existingOptions(options),
    });
  }

  private assertServerCredential(): void {
    if (this.credentialType === "clientToken") {
      throw new PolymorfaConfigurationError(
        "QuickLink management requires a team key or project token.",
        "credential",
      );
    }
  }
}

function quickLinkPath(id: string): string {
  return `/platform/quicklinks/${encodeURIComponent(id)}`;
}
