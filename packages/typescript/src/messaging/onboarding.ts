import { contractString } from "../campaign-contract-validation.js";
import { assertTestingAccountMode } from "./testing-account-mode.js";
import { requestPhone } from "../campaign-contract-response.js";
import { existingOptions } from "../campaign-existing-validation.js";
import {
  PolymorfaConfigurationError,
  PolymorfaValidationError,
} from "../errors.js";
import type { MessagingCredential } from "../credentials.js";
import { HttpTransport } from "../transport/http.js";
import type {
  ApiResponse,
  QueryValue,
  RequestOptions,
} from "../transport/types.js";
import type {
  SendTestingPhoneMessageRequest,
  SendTestingPhoneMessageResponse,
  TestEventFixtureInfo,
  TestingCloud,
  TestingCloudDeliveryOverride,
  TestingCloudDeliveryOverrideRequest,
  TestingCloudInbound,
  TestingCloudInboundRequest,
  TestingCloudMessage,
  TestingCloudMessagesParams,
  TestingCloudOutboundMessage,
  TestingCloudPage,
  TestingCloudPageParams,
  TestingCloudStatusRequest,
  TestingConnection,
  TestingHistoryMessage,
  TestingPhone,
  TestingAccountMode,
  TestingAccountModeRequest,
  UnlinkTestingPhoneDeviceResponse,
  TriggerTestEventRequest,
  TriggerTestEventResponse,
} from "./testing-configuration.js";

export interface EmbeddedSignupRequest {
  quicklinkId: string;
  projectId?: string;
  result?: {
    code: string;
    wabaId: string;
    phoneNumberId: string;
    coexistence?: boolean;
    historySync?: boolean;
  };
}
export interface EmbeddedSignupResponse {
  success: true;
  data: { stage: string };
}

/** Trusted-server continuation of an issued QuickLink; never direct connection creation. */
export class CloudOnboardingResource {
  constructor(
    private readonly transport: HttpTransport,
    private readonly credentialType: MessagingCredential["type"],
  ) {}
  advance(
    input: EmbeddedSignupRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<EmbeddedSignupResponse>> {
    assertServerCredential(this.credentialType);
    return this.transport.request({
      method: "POST",
      path: "/messaging/cloud-api/embedded-signup",
      body: input,
      ...options,
    });
  }
}

/**
 * Controls for Test Connections. Every call names the project and one of its
 * Test Connections; a real Connection returns `resource_not_found`.
 */
export class TestingResource {
  constructor(
    private readonly transport: HttpTransport,
    private readonly credentialType: MessagingCredential["type"],
  ) {}

  /** Reads a Test Connection's method, tier and the calls it accepts. */
  getConnection(
    projectId: string,
    connection: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<TestingConnection>> {
    return this.#request("GET", connectionPath(projectId, connection), options);
  }

  createHistoryFixture(
    projectId: string,
    input: { messages: readonly TestingHistoryMessage[] },
    options: RequestOptions = {},
  ): Promise<ApiResponse<{ fixtureId: string }>> {
    return this.#request(
      "POST",
      `${projectPath(projectId)}/scenarios/history-fixtures`,
      options,
      input,
    );
  }

  /**
   * Fires a named, signed test event. Generated events reach webhooks and
   * event history with `source: "test"`. With `fromConnection`, a
   * `message.received` request sends a simulated message from another Test
   * Connection instead. Pass `options.idempotencyKey` to make retries safe.
   */
  triggerEvent(
    projectId: string,
    connection: string,
    input: TriggerTestEventRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<TriggerTestEventResponse>> {
    return this.#request(
      "POST",
      `${connectionPath(projectId, connection)}/events`,
      options,
      input,
    );
  }

  /** Lists test-event fixtures and the overrides each accepts. */
  listEventFixtures(
    projectId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<{ fixtures: TestEventFixtureInfo[] }>> {
    return this.#request(
      "GET",
      `${projectPath(projectId)}/scenarios/event-fixtures`,
      options,
    );
  }

  /** Reads the simulated phone: whether it is online and its companions. */
  getPhone(
    projectId: string,
    connection: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<TestingPhone>> {
    assertServerCredential(this.credentialType);
    return requestPhone(
      this.transport,
      {
        method: "GET",
        path: phonePath(projectId, connection),
        ...existingOptions(options),
      },
      "phone",
      200,
    );
  }

  /**
   * Sends a text message from the simulated phone to another connected Test
   * Connection in the same project. Counts toward the Testing rate limit.
   */
  sendPhoneMessage(
    projectId: string,
    connection: string,
    input: SendTestingPhoneMessageRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SendTestingPhoneMessageResponse>> {
    assertServerCredential(this.credentialType);
    return requestPhone(
      this.transport,
      {
        method: "POST",
        path: `${phonePath(projectId, connection)}/messages`,
        body: input,
        ...existingOptions(options),
      },
      "send",
      202,
    );
  }

  /** Changes a Test Connection's mode. A change unlinks every companion. */
  setAccountMode(
    projectId: string,
    connection: string,
    input: TestingAccountModeRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<TestingAccountMode>> {
    assertServerCredential(this.credentialType);
    assertTestingAccountMode(input);
    contractString(connection, "connection", 1, 256);
    return requestPhone(
      this.transport,
      {
        method: "PUT",
        path: `${phonePath(projectId, connection)}/account-mode`,
        body: input,
        ...existingOptions(options),
      },
      "mode",
    );
  }

  /**
   * Unlinks a companion, as a person would from Linked devices. The phone
   * itself (device 0) cannot be unlinked.
   */
  unlinkPhoneDevice(
    projectId: string,
    connection: string,
    deviceId: number,
    options: RequestOptions = {},
  ): Promise<ApiResponse<UnlinkTestingPhoneDeviceResponse>> {
    assertServerCredential(this.credentialType);
    if (!Number.isInteger(deviceId) || deviceId < 1 || deviceId > 99)
      throw new PolymorfaValidationError(
        "deviceId must be a companion device ID from 1 to 99.",
      );
    return requestPhone(
      this.transport,
      {
        method: "POST",
        path: `${phonePath(projectId, connection)}/devices/${deviceId}/unlink`,
        ...existingOptions(options),
      },
      "unlink",
      200,
    );
  }

  /** Reads the simulated Cloud API: recent messages and delivery overrides. */
  getCloud(
    projectId: string,
    connection: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<TestingCloud>> {
    return this.#request("GET", cloudPath(projectId, connection), options);
  }

  /** Lists messages in both directions. */
  listCloudMessages(
    projectId: string,
    connection: string,
    params: TestingCloudMessagesParams = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<TestingCloudPage<TestingCloudMessage>>> {
    return this.#request(
      "GET",
      `${cloudPath(projectId, connection)}/messages`,
      options,
      undefined,
      { ...params },
    );
  }

  /** Lists messages the Test Connection sent. */
  listCloudOutbound(
    projectId: string,
    connection: string,
    params: TestingCloudPageParams = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<TestingCloudPage<TestingCloudOutboundMessage>>> {
    return this.#request(
      "GET",
      `${cloudPath(projectId, connection)}/outbound`,
      options,
      undefined,
      { ...params },
    );
  }

  getCloudOutbound(
    projectId: string,
    connection: string,
    messageId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<TestingCloudOutboundMessage>> {
    return this.#request(
      "GET",
      outboundPath(projectId, connection, messageId),
      options,
    );
  }

  /** Moves a message forward to `delivered` or `read`, or a held one to `failed`. */
  setCloudOutboundStatus(
    projectId: string,
    connection: string,
    messageId: string,
    input: TestingCloudStatusRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<TestingCloudOutboundMessage>> {
    return this.#request(
      "POST",
      `${outboundPath(projectId, connection, messageId)}/status`,
      options,
      input,
    );
  }

  /** Sends a message from a simulated customer to the Test Connection. */
  sendCloudInbound(
    projectId: string,
    connection: string,
    input: TestingCloudInboundRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<TestingCloudInbound>> {
    return this.#request(
      "POST",
      `${cloudPath(projectId, connection)}/inbound`,
      options,
      input,
    );
  }

  /** Holds or fails future messages to one number. */
  createCloudDeliveryOverride(
    projectId: string,
    connection: string,
    input: TestingCloudDeliveryOverrideRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<TestingCloudDeliveryOverride>> {
    return this.#request(
      "POST",
      `${cloudPath(projectId, connection)}/delivery-overrides`,
      options,
      input,
    );
  }

  deleteCloudDeliveryOverride(
    projectId: string,
    connection: string,
    overrideId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<undefined>> {
    return this.#request(
      "DELETE",
      `${cloudPath(projectId, connection)}/delivery-overrides/${encodeURIComponent(overrideId)}`,
      options,
    );
  }

  #request<T>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    options: RequestOptions,
    body?: unknown,
    query?: Readonly<Record<string, QueryValue>>,
  ): Promise<ApiResponse<T>> {
    assertServerCredential(this.credentialType);
    return this.transport.request({
      method,
      path,
      ...(body === undefined ? {} : { body }),
      ...(query === undefined ? {} : { query }),
      ...existingOptions(options),
    });
  }
}

function projectPath(projectId: string): string {
  return `/messaging/testing/projects/${encodeURIComponent(projectId)}`;
}
function connectionPath(projectId: string, connection: string): string {
  return `${projectPath(projectId)}/connections/${encodeURIComponent(connection)}`;
}
function phonePath(projectId: string, connection: string): string {
  return `${connectionPath(projectId, connection)}/phone`;
}
function cloudPath(projectId: string, connection: string): string {
  return `${connectionPath(projectId, connection)}/cloud`;
}
function outboundPath(
  projectId: string,
  connection: string,
  messageId: string,
): string {
  return `${cloudPath(projectId, connection)}/outbound/${encodeURIComponent(messageId)}`;
}
function assertServerCredential(type: MessagingCredential["type"]): void {
  if (type === "clientToken")
    throw new PolymorfaConfigurationError(
      "Onboarding management requires a team key or project token.",
      "credential",
    );
}
