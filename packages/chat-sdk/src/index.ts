import {
  defaultEmojiResolver,
  type Adapter,
  type AdapterPostableMessage,
  type ChatInstance,
  type EmojiValue,
  type FetchOptions,
  type FetchResult,
  type FormattedContent,
  type Message,
  type RawMessage,
  type ThreadInfo,
  type TypingOptions,
  type WebhookOptions,
} from "chat";
import {
  conversation,
  createMessagingClient,
  MessagingError,
  type MessagingOptions,
} from "./messaging.js";
import { format, outbound } from "./format.js";
import {
  addressOf,
  decode,
  messageId,
  messageSchema,
  parse,
  threadId,
  type ThreadAddress,
  type PolymorfaMessage,
} from "./message.js";
import { readDelivery, type NativeEvent } from "./webhook.js";

export {
  MessagingError,
  type Region,
  type MessagingOptions,
} from "./messaging.js";
export {
  normalizeIdentity,
  type PolymorfaMessage,
  type ThreadAddress,
} from "./message.js";
export { verifySignature, type NativeEvent } from "./webhook.js";
export { WhatsAppFormat } from "./format.js";

export interface PolymorfaOptions extends MessagingOptions {
  webhookSecret: string;
  /** Opt in only on a development endpoint running polymorfa listen. */
  localWebhookSecret?: string;
  userName?: string;
  /** For legacy raw LIDs and group JIDs only. Return the corresponding Polymorfa resource ID. */
  resolveAddress?: (address: string) => Promise<string>;
}
export interface WriteOptions {
  idempotencyKey?: string;
}
type Receipt = RawMessage<PolymorfaMessage>;
type Sent = { id: string; timestamp: string; conversation: { id: string } };
const accepted = new Set([
  "message.received",
  "message.reaction",
  "message.edited",
  "message.update",
  "message.revoked",
  "message.delete",
]);

export class PolymorfaAdapter implements Adapter<
  ThreadAddress,
  PolymorfaMessage
> {
  readonly name = "polymorfa";
  readonly userName: string;
  readonly botUserId: string;
  private chat?: ChatInstance;
  readonly #options: PolymorfaOptions;
  readonly #call: ReturnType<typeof createMessagingClient>;

  constructor(options: PolymorfaOptions) {
    if (!options.webhookSecret?.trim())
      throw new TypeError("Missing webhookSecret");
    this.#options = { ...options };
    this.#call = createMessagingClient(options);
    this.userName = options.userName ?? "polymorfa";
    this.botUserId = options.connection;
  }
  async initialize(chat: ChatInstance) {
    this.chat = chat;
  }
  encodeThreadId(address: ThreadAddress) {
    return threadId(this.#options.connection, address);
  }
  decodeThreadId(id: string) {
    return decode(this.#options.connection, id);
  }
  channelIdFromThreadId(id: string) {
    this.decodeThreadId(id);
    return id;
  }
  isDM(id: string) {
    return !this.decodeThreadId(id).isGroup;
  }
  async openDM(userId: string) {
    return this.encodeThreadId({ conversationId: userId, isGroup: false });
  }
  renderFormatted(ast: FormattedContent) {
    return format.fromAst(ast);
  }
  parseMessage(raw: PolymorfaMessage): Message<PolymorfaMessage> {
    return parse(raw, this.encodeThreadId(addressOf(raw)), this.botUserId);
  }

  async handleWebhook(
    request: Request,
    options?: WebhookOptions,
  ): Promise<Response> {
    const events = await readDelivery(
      request,
      this.#options.webhookSecret,
      this.#options.localWebhookSecret,
    );
    if (events instanceof Response) return events;
    if (!this.chat) return new Response(null, { status: 503 });
    const queue: Array<{
      event: NativeEvent;
      message: Message<PolymorfaMessage>;
    }> = [];
    try {
      for (const event of events) {
        if (
          event.connection !== this.#options.connection ||
          !accepted.has(event.event) ||
          event.payload.fromMe === true
        )
          continue;
        const deletion =
          event.event === "message.delete" || event.event === "message.revoked";
        const raw = messageSchema.parse({
          timestamp: event.timestamp,
          ...event.payload,
          ...(deletion ? { type: "revoke" } : {}),
          ...(event.event === "message.edited" ? { edited: true } : {}),
        });
        if (
          (event.event === "message.reaction" || raw.type === "reaction") &&
          !raw.reactionTo
        )
          throw new TypeError("Missing reaction target");
        queue.push({ event, message: this.parseMessage(raw) });
      }
    } catch {
      return new Response(null, { status: 400 });
    }
    // Queue the whole batch as a single background unit to preserve event order.
    const work = this.dispatch(this.chat, queue, options);
    if (options?.waitUntil)
      options.waitUntil(
        options.propagateHandlerErrors ? work : work.catch(() => {}),
      );
    else await work;
    return new Response(null, { status: 200 });
  }

  private async dispatch(
    chat: ChatInstance,
    queue: Array<{ event: NativeEvent; message: Message<PolymorfaMessage> }>,
    options?: WebhookOptions,
  ) {
    const sdkOptions = options && { ...options };
    if (sdkOptions) delete sdkOptions.waitUntil;
    for (const { event, message } of queue) {
      const { threadId, raw } = message;
      if (event.event === "message.reaction" || raw.type === "reaction") {
        const emoji = raw.reaction ?? "";
        await chat.processReaction(
          {
            adapter: this,
            threadId,
            messageId: raw.reactionTo!,
            user: message.author,
            added: emoji !== "",
            rawEmoji: emoji,
            emoji: defaultEmojiResolver.fromGChat(emoji),
            raw: event,
          },
          sdkOptions,
        );
      } else if (raw.type === "revoke") {
        await chat.processMessageDeleted(
          {
            adapter: this,
            threadId,
            channelId: threadId,
            messageId: raw.revokedId ?? raw.id,
            raw: event,
            deletedAt: new Date(event.timestamp),
          },
          sdkOptions,
        );
      } else if (event.event === "message.update" || message.metadata.edited) {
        await chat.processMessageUpdated(
          { adapter: this, threadId, message },
          sdkOptions,
        );
      } else {
        await chat.processMessage(this, threadId, message, sdkOptions);
      }
    }
  }

  private async destination(id: string) {
    let { conversationId: value } = this.decodeThreadId(id);
    if (value.includes("@")) {
      if (!this.#options.resolveAddress)
        throw new TypeError("A raw LID or group JID requires resolveAddress");
      value = messageId(await this.#options.resolveAddress(value));
    }
    return conversation(value);
  }
  private async chatPath(id: string) {
    const target = await this.destination(id);
    const value = target.id ?? target.phoneNumber;
    if (!value)
      throw new TypeError(
        "Use a conversation ID or E.164 number for this operation",
      );
    return "/chats/" + encodeURIComponent(value);
  }
  async postMessage(
    id: string,
    message: AdapterPostableMessage,
    opts?: WriteOptions,
  ): Promise<Receipt> {
    return this.send(id, message, opts);
  }
  async reply(
    id: string,
    parent: string,
    message: AdapterPostableMessage,
    opts?: WriteOptions,
  ): Promise<Receipt> {
    return this.send(id, message, opts, messageId(parent));
  }
  private async send(
    id: string,
    message: AdapterPostableMessage,
    opts?: WriteOptions,
    parent?: string,
  ): Promise<Receipt> {
    const { content, ...details } = await outbound(message);
    const { data } = await this.#call<Sent>(
      "POST",
      "/messages/send",
      {
        conversation: await this.destination(id),
        content,
        quotedMessage: parent ? { id: parent } : undefined,
      },
      opts?.idempotencyKey,
    );
    if (
      typeof data?.id !== "string" ||
      !data.id ||
      typeof data.conversation?.id !== "string" ||
      !data.timestamp
    )
      throw new MessagingError(200, "invalid_response");
    return {
      threadId: id,
      id: data.id,
      raw: {
        ...data,
        ...details,
        isGroup: !this.isDM(id),
        fromMe: true,
        context: parent ? { id: parent } : undefined,
      },
    };
  }
  async editMessage(
    id: string,
    target: string,
    message: AdapterPostableMessage,
    opts?: WriteOptions,
  ): Promise<Receipt> {
    const body = await outbound(message);
    if (!body.text) throw new TypeError("Only text messages can be edited");
    await this.#call(
      "PUT",
      (await this.chatPath(id)) + "/messages/" + messageId(target),
      { text: body.text },
      opts?.idempotencyKey,
    );
    const { conversationId, isGroup } = this.decodeThreadId(id);
    return {
      id: target,
      threadId: id,
      raw: {
        id: target,
        type: "text",
        text: body.text,
        fromMe: true,
        edited: true,
        isGroup,
        conversation: { id: conversationId },
        timestamp: new Date().toISOString(),
      },
    };
  }
  async deleteMessage(id: string, target: string, opts?: WriteOptions) {
    await this.#call(
      "DELETE",
      (await this.chatPath(id)) + "/messages/" + messageId(target),
      undefined,
      opts?.idempotencyKey,
    );
  }
  async addReaction(
    id: string,
    target: string,
    emoji: EmojiValue | string,
    opts?: WriteOptions,
  ) {
    await this.#call(
      "POST",
      "/messages/react",
      {
        conversation: await this.destination(id),
        id: messageId(target),
        reaction: defaultEmojiResolver.toGChat(emoji),
      },
      opts?.idempotencyKey,
    );
  }
  async removeReaction(
    id: string,
    target: string,
    _emoji: EmojiValue | string,
    opts?: WriteOptions,
  ) {
    await this.#call(
      "POST",
      "/messages/react",
      {
        conversation: await this.destination(id),
        id: messageId(target),
        reaction: "",
      },
      opts?.idempotencyKey,
    );
  }
  async startTyping(
    id: string,
    _status?: string,
    options?: TypingOptions & WriteOptions,
  ) {
    await this.#call(
      "POST",
      "/messages/typing",
      {
        conversation: await this.destination(id),
        state: "typing",
        id: options?.messageId ? messageId(options.messageId) : undefined,
      },
      options?.idempotencyKey,
    );
  }
  async endTyping(id: string) {
    await this.#call("POST", "/messages/typing", {
      conversation: await this.destination(id),
      state: "paused",
    });
  }
  async fetchThread(id: string): Promise<ThreadInfo> {
    const { data } = await this.#call<{
      kind: string;
      conversation: { username?: string };
    }>("GET", await this.chatPath(id));
    return {
      id,
      channelId: id,
      ...(data.conversation.username && {
        channelName: data.conversation.username,
      }),
      isDM: data.kind === "direct",
      metadata: data,
    };
  }
  private historyMessage(id: string, value: unknown) {
    const raw = messageSchema.parse(value);
    raw.isGroup = !this.isDM(id);
    return parse(raw, id, this.botUserId);
  }
  async fetchMessage(
    id: string,
    target: string,
  ): Promise<Message<PolymorfaMessage> | null> {
    try {
      const { data } = await this.#call(
        "GET",
        (await this.chatPath(id)) + "/messages/" + messageId(target),
      );
      return this.historyMessage(id, data);
    } catch (error) {
      if (error instanceof MessagingError && error.status === 404) return null;
      throw error;
    }
  }
  async fetchMessages(
    id: string,
    options: FetchOptions = {},
  ): Promise<FetchResult<PolymorfaMessage>> {
    const forward = options.direction === "forward";
    const params = new URLSearchParams({
      order: forward ? "asc" : "desc",
      limit: String(Math.max(1, Math.min(100, options.limit ?? 50))),
    });
    if (options.cursor) params.set("cursor", options.cursor);
    const { data, nextCursor } = await this.#call<unknown[]>(
      "GET",
      (await this.chatPath(id)) + "/messages?" + params,
    );
    const messages = data.map((item) => this.historyMessage(id, item));
    return {
      messages: forward ? messages : messages.reverse(),
      ...(nextCursor && { nextCursor }),
    };
  }
}

export function createPolymorfaAdapter(options: PolymorfaOptions) {
  return new PolymorfaAdapter(options);
}
