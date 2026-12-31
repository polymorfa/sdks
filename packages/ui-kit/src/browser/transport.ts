import type {
  BrowserDiagnosticEvent,
  BrowserDiagnosticSink,
} from "./diagnostics.js";
import {
  BrowserCancelledError,
  BrowserConnectionError,
  BrowserError,
  BrowserHttpError,
  BrowserTimeoutError,
  BrowserValidationError,
} from "./errors.js";
import { messagingOrigin, type MessagingRegion } from "./region.js";
import { ClientTokenManager, type ClientTokenProvider } from "./token.js";

export type BrowserHttpMethod =
  "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

export interface BrowserRequest {
  readonly method: BrowserHttpMethod;
  readonly path: string;
  readonly query?: Readonly<
    Record<string, string | number | boolean | null | undefined>
  >;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly maxNetworkRetries?: number;
}

export interface BrowserResponseMetadata {
  readonly status: number;
  readonly requestId?: string;
  readonly operationId?: string;
  readonly attempts: number;
  readonly headers: Readonly<Record<string, string>>;
}

export interface BrowserResponse<T> {
  readonly data: T;
  readonly metadata: BrowserResponseMetadata;
}

export interface BrowserTransportOptions {
  readonly getClientToken: ClientTokenProvider;
  /** Region of the Connection. Defaults to `eu`. */
  readonly region?: MessagingRegion;
  /** Replaces the Messaging API origin for `region`. */
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly maxNetworkRetries?: number;
  readonly fetch?: typeof globalThis.fetch;
  readonly sleep?: (
    milliseconds: number,
    signal?: AbortSignal,
  ) => Promise<void>;
  readonly random?: () => number;
  readonly now?: () => number;
  readonly onDiagnostic?: BrowserDiagnosticSink;
}

const NATIVE_API_VERSION = "2026-09-22";

const SAFE_METHODS = new Set<BrowserHttpMethod>(["GET", "HEAD", "OPTIONS"]);

export class BrowserTransport {
  readonly #baseUrl: string;
  readonly #tokens: ClientTokenManager;
  readonly #timeoutMs: number;
  readonly #maxNetworkRetries: number;
  readonly #fetch: typeof globalThis.fetch;
  readonly #sleep: (
    milliseconds: number,
    signal?: AbortSignal,
  ) => Promise<void>;
  readonly #random: () => number;
  readonly #now: () => number;
  readonly #onDiagnostic: BrowserDiagnosticSink | undefined;

  /** The API origin requests are resolved against (no trailing slash). */
  get baseUrl(): string {
    return this.#baseUrl;
  }

  constructor(options: BrowserTransportOptions) {
    this.#baseUrl = (
      options.baseUrl ?? messagingOrigin(options.region)
    ).replace(/\/+$/, "");
    this.#tokens = new ClientTokenManager(options.getClientToken);
    this.#timeoutMs = positiveInteger(
      options.timeoutMs ?? 15_000,
      "timeoutMs",
      false,
    );
    this.#maxNetworkRetries = positiveInteger(
      options.maxNetworkRetries ?? 2,
      "maxNetworkRetries",
      true,
    );
    // Called as `this.#fetch(...)`, a native fetch would receive the transport
    // as its receiver; browsers and Workers reject that with "Illegal
    // invocation" before sending anything. Invoke it without one.
    const fetch = options.fetch ?? globalThis.fetch;
    this.#fetch = (input, init) => fetch(input, init);
    this.#sleep = options.sleep ?? defaultSleep;
    this.#random = options.random ?? Math.random;
    this.#now = options.now ?? Date.now;
    this.#onDiagnostic = options.onDiagnostic;
  }

  /**
   * The client token requests use, for authenticating sockets. `refresh: true`
   * asks the token provider for a new token.
   */
  token(
    options: { readonly refresh?: boolean } = {},
  ): Promise<{ readonly value: string; readonly expiresAt?: number }> {
    return this.#tokens.token(options);
  }

  async request<T = unknown>(
    request: BrowserRequest,
  ): Promise<BrowserResponse<T>> {
    validatePath(request.path);
    const retries = positiveInteger(
      request.maxNetworkRetries ?? this.#maxNetworkRetries,
      "maxNetworkRetries",
      true,
    );
    const retryableMethod =
      SAFE_METHODS.has(request.method) || Boolean(request.idempotencyKey);
    let attempt = 0;
    while (true) {
      attempt += 1;
      let response: Response | undefined;
      const startedAt = this.#now();
      this.#emit({
        type: "request.started",
        timestamp: startedAt,
        method: request.method,
        path: request.path,
        attempt,
      });
      try {
        const data = await this.#perform(request, (received) => {
          response = received;
        });
        if (response === undefined)
          throw new Error("Missing browser response.");
        const metadata = responseMetadata(response, attempt);
        if (response.ok) {
          this.#emit({
            type: "request.completed",
            timestamp: this.#now(),
            method: request.method,
            path: request.path,
            attempt,
            status: response.status,
            durationMs: Math.max(this.#now() - startedAt, 0),
            ...(metadata.requestId === undefined
              ? {}
              : { requestId: metadata.requestId }),
          });
          return Object.freeze({ data: data as T, metadata });
        }
        if (
          retryableMethod &&
          attempt <= retries &&
          isRetryableStatus(response.status, response) &&
          !isIdempotentReplay(response) &&
          metadata.operationId === undefined
        ) {
          await this.#sleep(
            retryDelay(response, attempt, this.#random),
            request.signal,
          );
          continue;
        }
        throw httpError(response, data, metadata);
      } catch (cause) {
        let error = classifyFailure(cause, request.signal);
        const receivedMetadata =
          response === undefined
            ? undefined
            : responseMetadata(response, attempt);
        if (receivedMetadata?.operationId !== undefined) {
          const options = {
            category: error.category,
            ...(error.code === undefined ? {} : { code: error.code }),
            status: receivedMetadata.status,
            ...(receivedMetadata.requestId === undefined
              ? {}
              : { requestId: receivedMetadata.requestId }),
            metadata: receivedMetadata,
            cause,
          };
          if (error instanceof BrowserConnectionError) {
            error = new BrowserConnectionError(
              "The response body could not be read. Query the operation status before retrying.",
              { ...options, category: "connection", code: "connection_error" },
            );
          } else if (error instanceof BrowserTimeoutError) {
            error = new BrowserTimeoutError(error.message, {
              ...options,
              category: "timeout",
            });
          } else if (error instanceof BrowserCancelledError) {
            error = new BrowserCancelledError(error.message, {
              ...options,
              category: "cancelled",
            });
          }
        }
        if (
          (error instanceof BrowserConnectionError ||
            error instanceof BrowserTimeoutError) &&
          receivedMetadata?.operationId === undefined &&
          retryableMethod &&
          attempt <= retries
        ) {
          await this.#sleep(
            retryDelay(undefined, attempt, this.#random),
            request.signal,
          );
          continue;
        }
        this.#emit({
          type: "request.failed",
          timestamp: this.#now(),
          method: request.method,
          path: request.path,
          attempt,
          durationMs: Math.max(this.#now() - startedAt, 0),
          category: error.category,
          ...(error.status === undefined ? {} : { status: error.status }),
          ...(error.requestId === undefined
            ? {}
            : { requestId: error.requestId }),
        });
        throw error;
      }
    }
  }

  async #perform(
    request: BrowserRequest,
    onResponse: (response: Response) => void,
  ): Promise<unknown> {
    throwIfAborted(request.signal);
    const token = await this.#tokens.get();
    throwIfAborted(request.signal);
    const url = requestUrl(this.#baseUrl, request);
    const headers = new Headers(request.headers);
    if (
      !headers.has("polymorfa-version") &&
      /^\/(?:messaging|platform)(?:\/|$)/.test(url.pathname)
    ) {
      headers.set("polymorfa-version", NATIVE_API_VERSION);
    }
    headers.set("accept", "application/json");
    headers.set("authorization", `Bearer ${token}`);
    headers.set("x-polymorfa-client", "browser/0.4.0-dev.0");
    if (request.idempotencyKey !== undefined)
      headers.set("idempotency-key", request.idempotencyKey);
    const body =
      request.body === undefined ? undefined : JSON.stringify(request.body);
    if (body !== undefined) headers.set("content-type", "application/json");

    const timeoutMs = positiveInteger(
      request.timeoutMs ?? this.#timeoutMs,
      "timeoutMs",
      false,
    );
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const cancel = () => controller.abort(request.signal?.reason);
    request.signal?.addEventListener("abort", cancel, { once: true });
    try {
      const response = await this.#fetch(url, {
        method: request.method,
        headers,
        ...(body === undefined ? {} : { body }),
        signal: controller.signal,
      });
      onResponse(response);
      return await decodeBody(response);
    } catch (cause) {
      if (timedOut) throw new RequestTimeout(timeoutMs, cause);
      throw cause;
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener("abort", cancel);
    }
  }

  #emit(event: BrowserDiagnosticEvent): void {
    this.#onDiagnostic?.(Object.freeze(event));
  }
}

class RequestTimeout extends Error {
  constructor(
    readonly timeoutMs: number,
    cause: unknown,
  ) {
    super("Request timed out.", { cause });
  }
}

function validatePath(path: string): void {
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\") ||
    URL.canParse(path)
  ) {
    throw new BrowserValidationError(
      "Browser request paths must be relative and begin with one slash.",
      "invalid_path",
    );
  }
}

function requestUrl(baseUrl: string, request: BrowserRequest): URL {
  const url = new URL(request.path, `${baseUrl}/`);
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined && value !== null)
      url.searchParams.append(key, String(value));
  }
  return url;
}

async function decodeBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (text.length === 0) return undefined;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("json")) return text;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function responseMetadata(
  response: Response,
  attempts: number,
): BrowserResponseMetadata {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key] = value;
  });
  const requestId =
    response.headers.get("x-request-id") ??
    response.headers.get("request-id") ??
    undefined;
  const operationId =
    response.headers.get("x-polymorfa-operation-id") ?? undefined;
  return Object.freeze({
    status: response.status,
    attempts,
    headers: Object.freeze(headers),
    ...(requestId === undefined ? {} : { requestId }),
    ...(operationId === undefined ? {} : { operationId }),
  });
}

function httpError(
  response: Response,
  details: unknown,
  metadata: BrowserResponseMetadata,
): BrowserHttpError {
  const category =
    response.status === 401
      ? "authentication"
      : response.status === 403
        ? "authorization"
        : response.status === 404
          ? "not_found"
          : response.status === 409
            ? "conflict"
            : response.status === 429
              ? "rate_limit"
              : response.status >= 500
                ? "server"
                : "http";
  const fields = errorFields(details);
  // Cross-origin callers cannot always read X-Request-Id; the body repeats it.
  const requestId = fields.requestId ?? metadata.requestId;
  return new BrowserHttpError(errorMessage(details, response.status), {
    category,
    status: response.status,
    details,
    metadata,
    ...(fields.code === undefined ? {} : { code: fields.code }),
    ...(requestId === undefined ? {} : { requestId }),
    ...(fields.docUrl === undefined ? {} : { docUrl: fields.docUrl }),
  });
}

function errorFields(details: unknown): {
  readonly code?: string;
  readonly requestId?: string;
  readonly docUrl?: string;
} {
  if (typeof details !== "object" || details === null) return {};
  const record = details as Record<string, unknown>;
  const error =
    typeof record.error === "object" && record.error !== null
      ? (record.error as Record<string, unknown>)
      : undefined;
  const text = (value: unknown) =>
    typeof value === "string" && value.length > 0 ? value : undefined;
  const code = text(error ? error.code : record.code);
  const requestId = text(error?.request_id);
  const docUrl = text(record.docs);
  return {
    ...(code === undefined ? {} : { code }),
    ...(requestId === undefined ? {} : { requestId }),
    ...(docUrl === undefined ? {} : { docUrl }),
  };
}

function errorMessage(details: unknown, status: number): string {
  if (typeof details === "object" && details !== null) {
    const record = details as Record<string, unknown>;
    if (typeof record.error === "object" && record.error !== null) {
      const message = (record.error as Record<string, unknown>).message;
      if (typeof message === "string") return message;
    }
    if (typeof record.message === "string") return record.message;
    if (typeof record.error === "string") return record.error;
  }
  return `Polymorfa browser request failed with status ${status}.`;
}

function classifyFailure(
  cause: unknown,
  signal: AbortSignal | undefined,
): BrowserError {
  if (cause instanceof BrowserError) return cause;
  if (signal?.aborted === true) {
    return new BrowserCancelledError("The browser request was cancelled.", {
      category: "cancelled",
      cause,
    });
  }
  if (cause instanceof RequestTimeout) {
    return new BrowserTimeoutError(
      `The browser request exceeded its ${cause.timeoutMs}ms timeout.`,
      {
        category: "timeout",
        cause,
      },
    );
  }
  return new BrowserConnectionError(
    "The browser request could not reach the Polymorfa API.",
    {
      category: "connection",
      cause,
    },
  );
}

/**
 * A replayed Idempotency-Key result is final: retrying returns the same
 * recorded response, so a replayed failure is surfaced immediately.
 */
function isIdempotentReplay(response: Response): boolean {
  return response.headers.get("idempotent-replayed") === "true";
}

function isRetryableStatus(status: number, response?: Response): boolean {
  if (status === 409) {
    const retryAfter = response?.headers.get("retry-after");
    return (
      retryAfter !== null &&
      retryAfter !== undefined &&
      retryAfter.trim().length > 0
    );
  }
  return status === 408 || status === 429 || status >= 500;
}

function retryDelay(
  response: Response | undefined,
  attempt: number,
  random: () => number,
): number {
  const retryAfter = response?.headers.get("retry-after");
  if (retryAfter !== undefined && retryAfter !== null) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0)
      return Math.min(seconds * 1_000, 30_000);
  }
  const ceiling = Math.min(250 * 2 ** Math.max(attempt - 1, 0), 3_000);
  return Math.floor(ceiling * (0.5 + random() * 0.5));
}

async function defaultSleep(
  milliseconds: number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted === true) throw signal.reason;
  await new Promise<void>((resolve, reject) => {
    const finish = () => {
      signal?.removeEventListener("abort", abort);
      resolve();
    };
    const timer = setTimeout(finish, milliseconds);
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

function positiveInteger(
  value: number,
  field: string,
  allowZero: boolean,
): number {
  if (!Number.isInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new BrowserValidationError(
      `${field} must be ${allowZero ? "a non-negative" : "a positive"} integer.`,
    );
  }
  return value;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) throw signal.reason;
}
