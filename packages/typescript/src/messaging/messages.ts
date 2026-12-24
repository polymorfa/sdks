import { campaignContractBody } from "../campaign-contract-validation.js";
import type { MessagingCredential } from "../credentials.js";
import { PolymorfaConfigurationError } from "../errors.js";
import { HttpTransport } from "../transport/http.js";
import { withIdempotencyKey } from "../transport/idempotency.js";
import { validateStickerContent } from "../media/send-descriptor.js";
import { validateInteractiveContent } from "../media/interactive-content.js";
import { existingOptions } from "../campaign-existing-validation.js";
import type { ApiResponse, RequestOptions } from "../transport/types.js";
import { validateConversation } from "./username-validation.js";
import type {
  ReactRequest,
  MessageOperationResponse,
  SeenRequest,
  SendMessageRequest,
  SendMessageResponse,
  SendReactionResponse,
  StarMessageResponse,
  StarRequest,
  SuccessEnvelope,
  TypingRequest,
} from "./types.js";

export class MessagesResource {
  constructor(
    private readonly transport: HttpTransport,
    private readonly credentialType: MessagingCredential["type"],
  ) {}

  /** Read the issuing principal's durable attempt. This method never resends. */
  operationStatus(
    connection: string,
    operationId: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<MessageOperationResponse>> {
    if (this.credentialType === "clientToken")
      throw new PolymorfaConfigurationError(
        "Message operation status requires a server credential.",
        "credential",
      );
    return this.transport.request({
      method: "GET",
      path: `/messaging/${encodeURIComponent(connection)}/operations/${encodeURIComponent(operationId)}`,
      ...options,
    });
  }

  /** Send one message. The SDK adds an idempotency key when you give none. */
  send(
    connection: string,
    body: SendMessageRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SendMessageResponse>> {
    options = existingOptions(options);
    validateInteractiveContent(body.content);
    if (
      body.content !== null &&
      typeof body.content === "object" &&
      Object.hasOwn(body.content, "sticker")
    )
      validateStickerContent((body.content as { sticker: unknown }).sticker);
    const descriptor =
      typeof body.content === "object" &&
      body.content !== null &&
      Object.values(body.content).some(
        (value) =>
          typeof value === "object" && value !== null && "descriptor" in value,
      );
    return this.post(
      connection,
      "send",
      descriptor ? campaignContractBody(body) : body,
      withIdempotencyKey(
        descriptor
          ? { ...options, apiVersion: options.apiVersion ?? "2026-10-14" }
          : options,
      ),
    );
  }

  markSeen(
    connection: string,
    body: SeenRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SuccessEnvelope<{ readonly status: string }>>> {
    return this.post(connection, "seen", body, options);
  }

  /** Official Connections require an inbound id and state typing; marks it read for an indicator lasting at most 25 seconds. */
  setTyping(
    connection: string,
    body: TypingRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SuccessEnvelope<{ readonly status: string }>>> {
    return this.post(connection, "typing", body, options);
  }

  react(
    connection: string,
    body: ReactRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<SendReactionResponse>> {
    return this.post(connection, "react", body, withIdempotencyKey(options));
  }

  star(
    connection: string,
    body: StarRequest,
    options: RequestOptions = {},
  ): Promise<ApiResponse<StarMessageResponse>> {
    return this.post(connection, "star", body, options);
  }

  private post<T>(
    connection: string,
    action: "send" | "seen" | "typing" | "react" | "star",
    body: unknown,
    options: RequestOptions,
  ): Promise<ApiResponse<T>> {
    validateConversation(
      (body as { readonly conversation?: unknown } | null)?.conversation,
    );
    return this.transport.request({
      method: "POST",
      path: `/messaging/${encodeURIComponent(connection)}/messages/${action}`,
      body,
      ...options,
    });
  }
}
