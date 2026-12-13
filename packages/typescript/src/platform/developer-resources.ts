import { validateWebhookBatching } from "./webhook-batching.js";
import {
  PolymorfaConfigurationError,
  PolymorfaServerError,
  PolymorfaValidationError,
} from "../errors.js";
import { CursorPage } from "../pagination.js";
import { RawClient } from "../raw.js";
import { HttpTransport } from "../transport/http.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import { withIdempotencyKey } from "../transport/idempotency.js";
import type {
  ClientOwner,
  CreateTeamWebhookInput,
  CreateProjectWebhookInput,
  ListDeliveryAttemptsParams,
  ListEventsParams,
  ListIndexedEventsParams,
  IndexedEventPage as IndexedEventRead,
  ListOperationsParams,
  ListOperationTransitionsParams,
  ListTeamOperationTransitionsParams,
  ListTeamOperationsParams,
  ManagementOperation,
  OperationTransition,
  TeamOperationCancellationReceipt,
  ProjectOperation,
  ProjectOperationCancellationReceipt,
  RetrieveOperationParams,
  RetrieveTeamOperationParams,
  WaitForOperationOptions,
  WaitForTeamOperationOptions,
  ListWebhookDeliveriesParams,
  ListWebhooksParams,
  TeamEvent,
  TeamEventReplayReceipt,
  TeamWebhook,
  TeamWebhookCreationReceipt,
  TeamWebhookDeletionReceipt,
  TeamWebhookDelivery,
  TeamWebhookDeliveryAttempt,
  TeamWebhookDeliveryRetryReceipt,
  TeamWebhookMutationReceipt,
  TeamWebhookSecretRotationReceipt,
  TeamWebhookTestReceipt,
  ProjectEvent,
  ProjectEventReplayReceipt,
  ProjectWebhook,
  ProjectWebhookCreationReceipt,
  ProjectWebhookDeletionReceipt,
  ProjectWebhookDelivery,
  ProjectWebhookDeliveryAttempt,
  ProjectWebhookDeliveryRetryReceipt,
  ProjectWebhookMutationReceipt,
  ProjectWebhookSecretRotationReceipt,
  ProjectWebhookTestReceipt,
  ReplayEventInput,
  RetrieveEventParams,
  RotateWebhookSecretInput,
  TestTeamWebhookInput,
  TestProjectWebhookInput,
  UpdateTeamWebhookInput,
  UpdateProjectWebhookInput,
} from "./developer-types.js";
import {
  EventStream,
  eventStreamSource,
  type EventStreamAcknowledgement,
  type EventStreamAcknowledgementReceipt,
  type EventStreamParams,
  type LiveEventSourceAdapter,
  type TeamEventStreamParams,
} from "./event-stream.js";
import {
  decodeCursorPage,
  type DataEnvelope,
  unwrapResponse,
} from "./response.js";
import {
  FollowableIndexedEventPage,
  type IndexedEventEnvelope,
} from "./indexed-event-page.js";

type EventFor<O extends ClientOwner> = O extends "project"
  ? ProjectEvent
  : TeamEvent;
type EventStreamParamsFor<O extends ClientOwner> = O extends "project"
  ? EventStreamParams
  : TeamEventStreamParams;
type EventReplayFor<O extends ClientOwner> = O extends "project"
  ? ProjectEventReplayReceipt
  : TeamEventReplayReceipt;
type WebhookFor<O extends ClientOwner> = O extends "project"
  ? ProjectWebhook
  : TeamWebhook;
type CreateWebhookFor<O extends ClientOwner> = O extends "project"
  ? CreateProjectWebhookInput
  : CreateTeamWebhookInput;
type UpdateWebhookFor<O extends ClientOwner> = O extends "project"
  ? UpdateProjectWebhookInput
  : UpdateTeamWebhookInput;
type WebhookCreationFor<O extends ClientOwner> = O extends "project"
  ? ProjectWebhookCreationReceipt
  : TeamWebhookCreationReceipt;
type WebhookMutationFor<O extends ClientOwner> = O extends "project"
  ? ProjectWebhookMutationReceipt
  : TeamWebhookMutationReceipt;
type WebhookDeletionFor<O extends ClientOwner> = O extends "project"
  ? ProjectWebhookDeletionReceipt
  : TeamWebhookDeletionReceipt;
type WebhookRotationFor<O extends ClientOwner> = O extends "project"
  ? ProjectWebhookSecretRotationReceipt
  : TeamWebhookSecretRotationReceipt;
type WebhookTestFor<O extends ClientOwner> = O extends "project"
  ? ProjectWebhookTestReceipt
  : TeamWebhookTestReceipt;
type WebhookTestInputFor<O extends ClientOwner> = O extends "project"
  ? TestProjectWebhookInput
  : TestTeamWebhookInput;
type DeliveryFor<O extends ClientOwner> = O extends "project"
  ? ProjectWebhookDelivery
  : TeamWebhookDelivery;
type AttemptFor<O extends ClientOwner> = O extends "project"
  ? ProjectWebhookDeliveryAttempt
  : TeamWebhookDeliveryAttempt;
type DeliveryRetryFor<O extends ClientOwner> = O extends "project"
  ? ProjectWebhookDeliveryRetryReceipt
  : TeamWebhookDeliveryRetryReceipt;

class ResourceBase {
  protected readonly raw: RawClient;
  constructor(
    protected readonly transport: HttpTransport,
    protected readonly prefix: string,
  ) {
    this.raw = new RawClient(transport);
  }

  protected path(suffix: string): string {
    return `${this.prefix}${suffix}`;
  }

  protected async fetchResource<T>(
    path: string,
    options: RequestOptions,
  ): Promise<ApiResponse<T>> {
    return unwrapResponse(
      await this.transport.request<DataEnvelope<T>>({
        method: "GET",
        path,
        ...options,
      }),
    );
  }

  /** Sends an Idempotency-Key, generated unless the caller supplies one. */
  protected async mutate<T>(
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    body: unknown,
    options: RequestOptions,
  ): Promise<ApiResponse<T>> {
    return unwrapResponse(
      await this.transport.request<DataEnvelope<T>>({
        method,
        path,
        ...(body === undefined ? {} : { body }),
        ...withIdempotencyKey(options),
      }),
    );
  }

  protected page<T>(
    path: string,
    query: Record<string, unknown>,
    options: RequestOptions,
  ): Promise<CursorPage<T>> {
    return this.raw.paginate<T>(
      { method: "GET", path, query: query as never, ...options },
      decodeCursorPage<T>,
    );
  }
}

export class EventsResource<O extends ClientOwner> extends ResourceBase {
  list(
    params: ListEventsParams & { readonly afterOffset: string },
    options?: RequestOptions,
  ): Promise<FollowableIndexedEventPage<EventFor<O>>>;
  list(
    params?: ListEventsParams,
    options?: RequestOptions,
  ): Promise<CursorPage<EventFor<O>>>;
  async list(
    params: ListEventsParams = {},
    options: RequestOptions = {},
  ): Promise<CursorPage<EventFor<O>>> {
    if (params.afterOffset !== undefined) {
      if (
        params.cursor !== undefined ||
        params.since !== undefined ||
        params.until !== undefined
      ) {
        throw new PolymorfaValidationError(
          "afterOffset cannot be combined with cursor, since, or until.",
        );
      }
      return this.listOffsetPage(
        { ...params, afterOffset: params.afterOffset },
        options,
      );
    }
    return this.page(this.path("/events"), { ...params }, options);
  }

  async listIndexed(
    params: ListIndexedEventsParams,
    options: RequestOptions = {},
  ): Promise<IndexedEventRead<EventFor<O>>> {
    const result = await this.listOffsetPage(params, options);
    return Object.freeze({
      items: Object.freeze([...result.items]),
      page: Object.freeze({
        hasMore: result.hasMore,
        nextOffset: result.nextOffset,
        highWatermark: result.highWatermark,
      }),
      metadata: result.response.metadata,
    });
  }

  private async listOffsetPage(
    params: ListEventsParams & { readonly afterOffset: string },
    options: RequestOptions,
  ): Promise<FollowableIndexedEventPage<EventFor<O>>> {
    if (
      !/^(0|[1-9][0-9]*)$/.test(params.afterOffset) ||
      BigInt(params.afterOffset) > 9223372036854775807n
    ) {
      throw new PolymorfaValidationError(
        "afterOffset must be a non-negative decimal stream position.",
        { code: "invalid_after_offset" },
      );
    }
    const response = await this.transport.request<
      IndexedEventEnvelope<EventFor<O>>
    >({
      method: "GET",
      path: this.path("/events"),
      query: { ...params },
      ...options,
    });
    const page = response.data?.page;
    if (
      !Array.isArray(response.data?.data) ||
      typeof page?.hasMore !== "boolean" ||
      typeof page.highWatermark !== "string" ||
      !/^(0|[1-9][0-9]*)$/.test(page.highWatermark) ||
      (page.nextOffset !== null &&
        page.nextOffset !== undefined &&
        (typeof page.nextOffset !== "string" ||
          !/^(0|[1-9][0-9]*)$/.test(page.nextOffset))) ||
      (page.hasMore &&
        (typeof page.nextOffset !== "string" ||
          BigInt(page.nextOffset) <= BigInt(params.afterOffset) ||
          BigInt(page.nextOffset) > BigInt(page.highWatermark))) ||
      (!page.hasMore &&
        page.nextOffset !== null &&
        page.nextOffset !== undefined)
    ) {
      throw new PolymorfaServerError(
        "The Polymorfa API returned invalid indexed event metadata.",
        {
          code: "invalid_response",
          status: response.metadata.status,
          metadata: response.metadata,
          details: response.data,
        },
      );
    }
    const nextOffset = page.nextOffset ?? null;
    return new FollowableIndexedEventPage({
      response,
      nextOffset,
      highWatermark: page.highWatermark,
      hasMore: page.hasMore,
      ...(page.hasMore
        ? {
            loadNext: () =>
              this.listOffsetPage(
                { ...params, afterOffset: nextOffset! },
                options,
              ),
          }
        : {}),
    });
  }
  retrieve(
    eventId: string,
    params: RetrieveEventParams = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<EventFor<O>>> {
    return this.transport
      .request<DataEnvelope<EventFor<O>>>({
        method: "GET",
        path: this.path(`/events/${encodeURIComponent(eventId)}`),
        query: params as Readonly<Record<string, never>>,
        ...options,
      })
      .then(unwrapResponse);
  }
  replay(
    eventId: string,
    input: ReplayEventInput,
    options: RequestOptions = {},
  ): Promise<ApiResponse<EventReplayFor<O>>> {
    return this.mutate(
      "POST",
      this.path(`/events/${encodeURIComponent(eventId)}/replays`),
      input,
      options,
    );
  }
  /**
   * Streams a project's events over server-sent events with automatic
   * reconnect and resume. Requires `events:listen` and the Event streams
   * beta. Team clients pass `projectId`.
   */
  stream(
    params: EventStreamParamsFor<O> = {} as EventStreamParamsFor<O>,
  ): EventStream {
    return new EventStream(this.transport, this.streamPath(params), params);
  }
  /**
   * Acknowledges every event up to `sequence` on a stream opened with
   * `ack: "manual"`. Use the same credential that opened the stream.
   */
  acknowledgeStream(
    streamId: string,
    input: EventStreamAcknowledgement &
      (O extends "project" ? object : { readonly projectId: string }),
    options: RequestOptions = {},
  ): Promise<ApiResponse<EventStreamAcknowledgementReceipt>> {
    const body = { cursor: input.cursor, sequence: input.sequence };
    const base = this.streamPath(input as never);
    return this.transport
      .request<DataEnvelope<EventStreamAcknowledgementReceipt>>({
        method: "POST",
        path: `${base}/${encodeURIComponent(streamId)}/ack`,
        body,
        ...options,
      })
      .then(unwrapResponse);
  }
  /** A `@polymorfa/ui-kit/store` live source over `stream()`; see `eventStreamSource`. */
  liveSource(
    params: Omit<EventStreamParamsFor<O>, "since" | "signal"> = {} as Omit<
      EventStreamParamsFor<O>,
      "since" | "signal"
    >,
  ): LiveEventSourceAdapter {
    return eventStreamSource(
      (next) => this.stream({ ...params, ...next } as EventStreamParamsFor<O>),
      params,
    );
  }
  private streamPath(
    params: EventStreamParams | TeamEventStreamParams,
  ): string {
    if (this.prefix.startsWith("/platform/projects/"))
      return this.path("/events/stream");
    const projectId = (params as Partial<TeamEventStreamParams>).projectId;
    if (typeof projectId !== "string" || projectId.trim() === "") {
      throw new PolymorfaConfigurationError(
        "Team clients must pass projectId to stream events.",
        "projectId",
      );
    }
    return `/platform/projects/${encodeURIComponent(projectId)}/events/stream`;
  }
}

export class WebhooksResource<O extends ClientOwner> extends ResourceBase {
  list(
    params: ListWebhooksParams = {},
    options: RequestOptions = {},
  ): Promise<CursorPage<WebhookFor<O>>> {
    return this.page(this.path("/webhooks"), { ...params }, options);
  }
  create(
    input: CreateWebhookFor<O>,
    options: RequestOptions = {},
  ): Promise<ApiResponse<WebhookCreationFor<O>>> {
    validateWebhookBatching(input);
    return this.mutate("POST", this.path("/webhooks"), input, options);
  }
  retrieve(
    webhookId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<WebhookFor<O>>> {
    return this.fetchResource(
      this.path(`/webhooks/${encodeURIComponent(webhookId)}`),
      options,
    );
  }
  update(
    webhookId: string,
    input: UpdateWebhookFor<O>,
    options: RequestOptions = {},
  ): Promise<ApiResponse<WebhookMutationFor<O>>> {
    validateWebhookBatching(input);
    return this.mutate(
      "PATCH",
      this.path(`/webhooks/${encodeURIComponent(webhookId)}`),
      input,
      options,
    );
  }
  delete(
    webhookId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<WebhookDeletionFor<O>>> {
    return this.mutate(
      "DELETE",
      this.path(`/webhooks/${encodeURIComponent(webhookId)}`),
      undefined,
      options,
    );
  }
  test(
    webhookId: string,
    input: WebhookTestInputFor<O> = {} as WebhookTestInputFor<O>,
    options: RequestOptions = {},
  ): Promise<ApiResponse<WebhookTestFor<O>>> {
    if (
      this.prefix === "/platform" &&
      ("body" in input || "connectionId" in input)
    ) {
      return Promise.reject(
        new PolymorfaValidationError(
          "Team webhook tests do not accept body or connectionId.",
        ),
      );
    }
    return this.mutate(
      "POST",
      this.path(`/webhooks/${encodeURIComponent(webhookId)}/tests`),
      input,
      options,
    );
  }
  rotateSecret(
    webhookId: string,
    input: RotateWebhookSecretInput = {},
    options: RequestOptions = {},
  ): Promise<ApiResponse<WebhookRotationFor<O>>> {
    return this.mutate(
      "POST",
      this.path(`/webhooks/${encodeURIComponent(webhookId)}/secret-rotations`),
      input,
      options,
    );
  }
}

export class WebhookDeliveriesResource<
  O extends ClientOwner,
> extends ResourceBase {
  list(
    params: ListWebhookDeliveriesParams = {},
    options: RequestOptions = {},
  ): Promise<CursorPage<DeliveryFor<O>>> {
    return this.page(this.path("/webhook-deliveries"), { ...params }, options);
  }
  retrieve(
    deliveryId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DeliveryFor<O>>> {
    return this.fetchResource(
      this.path(`/webhook-deliveries/${encodeURIComponent(deliveryId)}`),
      options,
    );
  }
  listAttempts(
    deliveryId: string,
    params: ListDeliveryAttemptsParams = {},
    options: RequestOptions = {},
  ): Promise<CursorPage<AttemptFor<O>>> {
    return this.page(
      this.path(
        `/webhook-deliveries/${encodeURIComponent(deliveryId)}/attempts`,
      ),
      { ...params },
      options,
    );
  }
  retrieveAttempt(
    deliveryId: string,
    attemptId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<AttemptFor<O>>> {
    return this.fetchResource(
      this.path(
        `/webhook-deliveries/${encodeURIComponent(deliveryId)}/attempts/${encodeURIComponent(attemptId)}`,
      ),
      options,
    );
  }
  retry(
    deliveryId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<DeliveryRetryFor<O>>> {
    return this.mutate(
      "POST",
      this.path(`/webhook-deliveries/${encodeURIComponent(deliveryId)}/retry`),
      {},
      options,
    );
  }
}

type OperationFor<O extends ClientOwner> = O extends "project"
  ? ProjectOperation
  : ManagementOperation;
type ListOperationsFor<O extends ClientOwner> = O extends "project"
  ? ListOperationsParams
  : ListTeamOperationsParams;
type RetrieveOperationParamsFor<O extends ClientOwner> = O extends "project"
  ? RetrieveOperationParams
  : RetrieveTeamOperationParams;
type WaitOptionsFor<O extends ClientOwner> = O extends "project"
  ? WaitForOperationOptions
  : WaitForTeamOperationOptions;
type OperationCancellationFor<O extends ClientOwner> = O extends "project"
  ? ProjectOperationCancellationReceipt
  : TeamOperationCancellationReceipt;

const TERMINAL_OPERATION_STATUSES = new Set([
  "succeeded",
  "failed",
  "cancelled",
]);
/** Longest server-side wait for one request, in seconds. */
export const OPERATION_WAIT_MAX_SECONDS = 30;

/**
 * Asynchronous operations (campaign sends, production enrollments, and other
 * durable work). Team clients see team and project operations;
 * project clients see only their project. Requires `operations:read`;
 * `cancel` requires `operations:cancel`.
 */
export class OperationsResource<O extends ClientOwner> extends ResourceBase {
  list(
    params: ListOperationsFor<O> = {} as ListOperationsFor<O>,
    options: RequestOptions = {},
  ): Promise<CursorPage<OperationFor<O>>> {
    return this.page(this.path("/operations"), { ...params }, options);
  }
  /** Gets one operation. `params.wait` long-polls for up to 30 seconds. */
  get(
    operationId: string,
    params: RetrieveOperationParamsFor<O> = {} as RetrieveOperationParamsFor<O>,
    options: RequestOptions = {},
  ): Promise<ApiResponse<OperationFor<O>>> {
    if (
      params.wait !== undefined &&
      (!Number.isInteger(params.wait) ||
        params.wait < 0 ||
        params.wait > OPERATION_WAIT_MAX_SECONDS)
    ) {
      throw new PolymorfaConfigurationError(
        `wait must be an integer between 0 and ${OPERATION_WAIT_MAX_SECONDS}.`,
        "wait",
      );
    }
    const wait = params.wait ?? 0;
    return this.transport
      .request<DataEnvelope<OperationFor<O>>>({
        method: "GET",
        path: this.path(`/operations/${encodeURIComponent(operationId)}`),
        query: { ...params } as Readonly<Record<string, never>>,
        ...options,
        // The request stays open for the wait; leave headroom for the response.
        ...(wait > 0 && options.timeoutMs === undefined
          ? { timeoutMs: (wait + 15) * 1000 }
          : {}),
      })
      .then(unwrapResponse);
  }
  listTransitions(
    operationId: string,
    params: O extends "project"
      ? ListOperationTransitionsParams
      : ListTeamOperationTransitionsParams = {},
    options: RequestOptions = {},
  ): Promise<CursorPage<OperationTransition>> {
    return this.page(
      this.path(`/operations/${encodeURIComponent(operationId)}/transitions`),
      { ...params },
      options,
    );
  }
  /**
   * Requests cancellation. Only operations whose `capabilities.cancellable`
   * is true accept it; others fail with 409 `operation_conflict`.
   */
  cancel(
    operationId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<OperationCancellationFor<O>>> {
    return this.mutate(
      "POST",
      this.path(`/operations/${encodeURIComponent(operationId)}/cancel`),
      undefined,
      options,
    );
  }
  /**
   * Waits until the operation is terminal (`succeeded`, `failed`,
   * `cancelled`), its sequence passes `afterSequence`, or `maxWaitMs`
   * (default 5 minutes) elapses, using server long-polls. Returns the latest
   * state; check `status`, because the wait can end first.
   */
  async wait(
    operationId: string,
    options: WaitOptionsFor<O> = {} as WaitOptionsFor<O>,
  ): Promise<ApiResponse<OperationFor<O>>> {
    const maxWaitMs = options.maxWaitMs ?? 5 * 60_000;
    if (!Number.isFinite(maxWaitMs) || maxWaitMs < 0) {
      throw new PolymorfaConfigurationError(
        "maxWaitMs must be a finite, non-negative number of milliseconds.",
        "maxWaitMs",
      );
    }
    const deadline = Date.now() + maxWaitMs;
    let latest: ApiResponse<OperationFor<O>> | undefined;
    for (;;) {
      options.signal?.throwIfAborted();
      const remaining = Math.max(0, deadline - Date.now());
      const wait = Math.min(
        OPERATION_WAIT_MAX_SECONDS,
        Math.floor(remaining / 1000),
      );
      // Bound the request itself by what is left of the budget, so a server
      // that holds the connection open cannot extend the wait. The last read
      // still gets a second to answer, so a spent budget returns real state
      // instead of an abort.
      const budget = new AbortController();
      const timer = setTimeout(
        () => budget.abort(),
        Math.max(remaining, 1_000),
      );
      const abortBudget = () => budget.abort(options.signal?.reason);
      options.signal?.addEventListener("abort", abortBudget, { once: true });
      let response: ApiResponse<OperationFor<O>>;
      try {
        response = await this.get(
          operationId,
          {
            wait,
            ...((options as WaitForTeamOperationOptions).projectId === undefined
              ? {}
              : {
                  projectId: (options as WaitForTeamOperationOptions).projectId,
                }),
            ...(options.afterSequence === undefined
              ? {}
              : { afterSequence: options.afterSequence }),
          } as RetrieveOperationParamsFor<O>,
          { ...options.requestOptions, signal: budget.signal },
        );
      } catch (error) {
        // The caller's own abort always propagates. A budget abort returns the
        // last state this wait observed, and only fails when it has none.
        options.signal?.throwIfAborted();
        if (!budget.signal.aborted || latest === undefined) throw error;
        return latest;
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", abortBudget);
      }
      latest = response;
      const operation = response.data;
      if (
        TERMINAL_OPERATION_STATUSES.has(operation.status) ||
        (options.afterSequence !== undefined &&
          operation.sequence > options.afterSequence) ||
        wait === 0 ||
        Date.now() >= deadline
      ) {
        return response;
      }
    }
  }
}
