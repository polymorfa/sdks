import {
  PolymorfaConfigurationError,
  PolymorfaNotFoundError,
} from "../errors.js";
import { HttpTransport } from "../transport/http.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import type { ClientOwner } from "./developer-types.js";
import { type DataEnvelope, unwrapResponse } from "./response.js";

/** Which way calls cross the trunk. */
export type SipTrunkDirection = "outbound" | "inbound" | "both";
export type SipTransport = "udp" | "tcp" | "tls";
export type SipCodec = "PCMU" | "PCMA" | "opus";

/** Where Polymorfa sends the incoming WhatsApp calls routed to the trunk. */
export interface SipTrunkOutbound {
  readonly targetUri: string;
  readonly transport: SipTransport;
  readonly authUsername: string | null;
  /** Whether a password is stored for `authUsername`. Passwords are never returned. */
  readonly hasPassword: boolean;
  /** Explicit SIP From user override; null uses the incoming caller identity. */
  readonly fromUser: string | null;
}

/** How your PBX places WhatsApp calls through the trunk. */
export interface SipTrunkInbound {
  readonly username: string;
  readonly realm: string;
  /** Connection that places the calls, or `null` while calls are refused. */
  readonly connection: string | null;
  readonly allowedAddresses: readonly string[];
  /** E.164 prefixes your PBX may call. Empty allows every destination. */
  readonly allowedDestinations: readonly string[];
}

export interface SipTrunk {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly direction: SipTrunkDirection;
  readonly outbound: SipTrunkOutbound | null;
  readonly inbound: SipTrunkInbound | null;
  readonly codecs: readonly SipCodec[];
  readonly maxConcurrentCalls: number;
  /** Increases on every change. Send it as `expectedRevision` to guard updates. */
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Digest credentials for your PBX. The password is returned only once. */
export interface SipTrunkCredentials {
  readonly username: string;
  readonly password: string;
  readonly realm: string;
}

export interface SipTrunkCreated {
  readonly trunk: SipTrunk;
  /** Present when the trunk accepts calls from your PBX. */
  readonly inboundCredentials?: SipTrunkCredentials;
}

/** A SIP transport your PBX can use, with its port on `SipEndpointHosted.host`. */
export interface SipEndpointTransport {
  readonly transport: SipTransport;
  readonly port: number;
  /**
   * `required`: calls on this transport must use SRTP (SDES) media.
   * `not_supported`: calls use plain RTP; offers with SRTP are refused.
   */
  readonly srtp: "required" | "not_supported";
}

/** UDP port range, inclusive, that call audio uses. Allow it in both directions. */
export interface SipEndpointRtp {
  readonly protocol: "udp";
  readonly portMin: number;
  readonly portMax: number;
}

/** The region accepts SIP at `host`. */
export interface SipEndpointHosted {
  readonly status: "hosted";
  /** Host name your PBX sends SIP to. Allow its addresses for SIP and RTP. */
  readonly host: string;
  /** The SIP transports and their ports on `host`. Never empty. */
  readonly transports: readonly SipEndpointTransport[];
  readonly rtp: SipEndpointRtp;
}

/** The region has no SIP address. */
export interface SipEndpointNotHosted {
  readonly status: "sip_not_hosted";
  readonly host: null;
  readonly transports: readonly [];
  readonly rtp: null;
}

/**
 * One region's SIP address: where your PBX sends SIP and which addresses and
 * ports to allow in your firewall. Narrow on `status`: `hosted` carries the
 * `host`, `transports` and `rtp` range; `sip_not_hosted` carries a `null`
 * `host` and `rtp` and no transports.
 */
export type SipEndpoint = SipEndpointHosted | SipEndpointNotHosted;

/** A Connection region that has its own SIP address. */
export type SipEndpointRegion = "eu" | "br";

/**
 * The SIP address of each Connection region. Use the entry for the region of
 * the Connection the trunk calls through: `eu` for the EU region, `br` for the
 * Brazil region. Both keys are always present, and each reports `hosted` or
 * `sip_not_hosted` on its own. The addresses are the same for every project
 * and trunk.
 */
export interface SipRegionalEndpoints {
  readonly eu: SipEndpoint;
  readonly br: SipEndpoint;
}

export interface SipTrunkDeleted {
  readonly id: string;
  readonly deleted: true;
}

export interface SipTrunkOutboundInput {
  readonly targetUri: string;
  readonly transport: SipTransport;
  /** Send `null` to remove the username and password. */
  readonly authUsername?: string | null;
  /** Write-only. Omit on update to keep the stored password. */
  readonly authPassword?: string;
  /** Omit or pass null for automatic caller identity; set a fixed user for a PBX override. */
  readonly fromUser?: string | null;
}

export interface SipTrunkInboundInput {
  readonly connection?: string | null;
  readonly allowedAddresses: readonly string[];
  readonly allowedDestinations?: readonly string[];
}

interface CreateSipTrunkBase {
  readonly name: string;
  readonly enabled?: boolean;
  readonly codecs?: readonly SipCodec[];
  readonly maxConcurrentCalls?: number;
}

/**
 * A new trunk. `direction` decides which configuration it takes: `outbound`
 * for WhatsApp calls you send to your PBX, `inbound` for calls your PBX
 * places, and both for `both`.
 */
export type CreateSipTrunkInput =
  | (CreateSipTrunkBase & {
      readonly direction: "outbound";
      readonly outbound: SipTrunkOutboundInput;
      readonly inbound?: never;
    })
  | (CreateSipTrunkBase & {
      readonly direction: "inbound";
      readonly inbound: SipTrunkInboundInput;
      readonly outbound?: never;
    })
  | (CreateSipTrunkBase & {
      readonly direction: "both";
      readonly outbound: SipTrunkOutboundInput;
      readonly inbound: SipTrunkInboundInput;
    });

export interface UpdateSipTrunkInput {
  /** Refuse the change with `sip_trunk_revision_conflict` if the trunk has another revision. */
  readonly expectedRevision?: number;
  readonly name?: string;
  readonly enabled?: boolean;
  readonly direction?: SipTrunkDirection;
  readonly outbound?: Partial<SipTrunkOutboundInput>;
  readonly inbound?: Partial<SipTrunkInboundInput>;
  readonly codecs?: readonly SipCodec[];
  readonly maxConcurrentCalls?: number;
}

type ProjectArgument<O extends ClientOwner> = O extends "project"
  ? []
  : [projectId: string];

/**
 * SIP trunks connect a PBX or carrier trunk to the WhatsApp calls of a
 * project's connections. Team clients name the project on `list` and `create`;
 * project clients use their own project.
 */
export class SipTrunksResource<O extends ClientOwner> {
  constructor(
    private readonly transport: HttpTransport,
    private readonly projectId: string | null,
    /**
     * Team keys can reach every trunk of the team by ID, so a project client
     * built from one checks a trunk's project before acting on it.
     */
    private readonly confineById: boolean,
  ) {}

  list(
    ...args: [...ProjectArgument<O>, options?: RequestOptions]
  ): Promise<ApiResponse<readonly SipTrunk[]>> {
    const [projectId, options] = this.#split(args);
    return this.transport
      .request<DataEnvelope<readonly SipTrunk[]>>({
        method: "GET",
        path: "/platform/sip-trunks",
        query: { projectId },
        ...options,
      })
      .then(unwrapResponse);
  }

  /**
   * Returns the SIP address of each Connection region, under `eu` and `br`.
   * Pick the entry for the region of the Connection the trunk calls through,
   * then narrow it on `status` to read the host, transports and RTP range.
   * `sip_not_hosted` is data, not an error, when a region has no SIP address.
   * Needs `connections:read`; client tokens are refused.
   */
  endpoint(
    options: RequestOptions = {},
  ): Promise<ApiResponse<SipRegionalEndpoints>> {
    return this.transport
      .request<DataEnvelope<SipRegionalEndpoints>>({
        method: "GET",
        path: "/platform/sip/endpoint",
        ...options,
      })
      .then(unwrapResponse);
  }

  create(
    ...args: [
      ...ProjectArgument<O>,
      input: CreateSipTrunkInput,
      options?: RequestOptions,
    ]
  ): Promise<ApiResponse<SipTrunkCreated>> {
    const values = args as unknown[];
    const projectId = this.projectId ?? requireProjectId(values.shift());
    const input = values[0] as CreateSipTrunkInput;
    const options = (values[1] as RequestOptions | undefined) ?? {};
    return this.transport
      .request<DataEnvelope<SipTrunkCreated>>({
        method: "POST",
        path: "/platform/sip-trunks",
        body: { ...input, projectId },
        ...options,
      })
      .then(unwrapResponse);
  }

  retrieve(
    trunkId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SipTrunk>> {
    return this.#retrieve(trunkId, options).then((response) => {
      this.#assertProject(trunkId, response.data);
      return response;
    });
  }

  async update(
    trunkId: string,
    input: UpdateSipTrunkInput,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SipTrunk>> {
    await this.#confine(trunkId, options);
    return this.transport
      .request<DataEnvelope<SipTrunk>>({
        method: "PATCH",
        path: trunkPath(trunkId),
        body: input,
        ...options,
      })
      .then(unwrapResponse);
  }

  /** Fails with `sip_trunk_in_use` while a connection routes incoming calls to the trunk. */
  async delete(
    trunkId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SipTrunkDeleted>> {
    await this.#confine(trunkId, options);
    return this.transport
      .request<DataEnvelope<SipTrunkDeleted>>({
        method: "DELETE",
        path: trunkPath(trunkId),
        ...options,
      })
      .then(unwrapResponse);
  }

  /** Replaces the password your PBX uses. The previous one stops working within about a minute. */
  async rotateCredentials(
    trunkId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SipTrunkCredentials>> {
    await this.#confine(trunkId, options);
    return this.transport
      .request<DataEnvelope<SipTrunkCredentials>>({
        method: "POST",
        path: `${trunkPath(trunkId)}/credentials`,
        ...options,
      })
      .then(unwrapResponse);
  }

  #split(args: readonly unknown[]): [string, RequestOptions] {
    if (this.projectId !== null) {
      return [this.projectId, (args[0] as RequestOptions | undefined) ?? {}];
    }
    return [
      requireProjectId(args[0]),
      (args[1] as RequestOptions | undefined) ?? {},
    ];
  }

  #retrieve(trunkId: string, options: RequestOptions) {
    return this.transport
      .request<DataEnvelope<SipTrunk>>({
        method: "GET",
        path: trunkPath(trunkId),
        ...options,
      })
      .then(unwrapResponse);
  }

  async #confine(trunkId: string, options: RequestOptions): Promise<void> {
    if (!this.confineById) return;
    // The check reads with the caller's options; the idempotency key belongs
    // to the change that follows.
    const read: { -readonly [K in keyof RequestOptions]: RequestOptions[K] } = {
      ...options,
    };
    delete read.idempotencyKey;
    const response = await this.#retrieve(trunkId, read);
    this.#assertProject(trunkId, response.data);
  }

  #assertProject(trunkId: string, trunk: SipTrunk): void {
    if (
      this.projectId !== null &&
      trunk.projectId.toLowerCase() !== this.projectId.toLowerCase()
    ) {
      throw new PolymorfaNotFoundError("SIP trunk not found.", {
        code: "resource_not_found",
        status: 404,
        details: { trunkId },
      });
    }
  }
}

function trunkPath(trunkId: string): string {
  if (typeof trunkId !== "string" || trunkId.trim().length === 0) {
    throw new PolymorfaConfigurationError(
      "A SIP trunk id is required.",
      "trunkId",
    );
  }
  return `/platform/sip-trunks/${encodeURIComponent(trunkId)}`;
}

function requireProjectId(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new PolymorfaConfigurationError(
      "A projectId is required for team clients.",
      "projectId",
    );
  }
  return value;
}
