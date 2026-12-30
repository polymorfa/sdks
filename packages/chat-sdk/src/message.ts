import { z } from "zod";
import { Message, type Attachment } from "chat";
import { format } from "./format.js";
import { conversation, resource } from "./messaging.js";

const identity = z.looseObject({
  id: z.string().min(1).optional(),
  phoneNumber: z.string().optional(),
  bsuid: z.string().optional(),
  username: z.string().optional(),
  lid: z.string().optional(),
  jid: z.string().optional(),
});
const media = z.looseObject({
  id: z.string().optional(),
  url: z.string().optional(),
  mimeType: z.string().optional(),
  mime_type: z.string().optional(),
  fileLength: z.number().optional(),
  caption: z.string().optional(),
  filename: z.string().optional(),
});
export const messageSchema = z.looseObject({
  id: z.string().min(1),
  conversation: identity.extend({
    id: z.string().min(1),
    sender: identity.optional(),
  }),
  timestamp: z.union([z.number(), z.string().min(1)]),
  type: z.string().min(1),
  fromMe: z.boolean().optional(),
  isGroup: z.boolean().optional(),
  pushName: z.string().optional(),
  senderName: z.string().optional(),
  text: z.string().optional(),
  caption: z.string().optional(),
  edited: z.boolean().optional(),
  mimeType: z.string().optional(),
  filename: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  media: z.union([z.string(), media, z.array(media)]).optional(),
  mediaUrl: z.string().optional(),
  reaction: z.string().optional(),
  reactionTo: z.string().optional(),
  revokedId: z.string().optional(),
  parentMessageId: z.string().optional(),
  context: z
    .looseObject({ id: z.string().optional(), sender: identity.optional() })
    .optional(),
  replyChoice: z
    .object({ id: z.string(), kind: z.enum(["button", "list"]) })
    .optional(),
  interactive: z
    .looseObject({
      button_reply: z.object({ title: z.string() }).optional(),
      list_reply: z.object({ title: z.string() }).optional(),
    })
    .optional(),
});
export type PolymorfaMessage = z.infer<typeof messageSchema>;
export interface ThreadAddress {
  conversationId: string;
  isGroup: boolean;
}

export function addressOf(p: PolymorfaMessage) {
  const { id, sender, jid } = p.conversation;
  return {
    conversationId: id,
    isGroup: p.isGroup ?? (!!sender || (jid ?? id).endsWith("@g.us")),
  };
}

/** Device suffixes identify a client, not a separate participant. */
export function normalizeIdentity(value: string) {
  const bare = value.replace(/:\d+(?=@(?:lid|s\.whatsapp\.net|c\.us)$)/, "");
  return /^\d+@(?:s\.whatsapp\.net|c\.us)$/.test(bare)
    ? "+" + bare.split("@")[0]
    : bare;
}

export function threadId(connection: string, address: ThreadAddress) {
  const value = normalizeIdentity(address.conversationId);
  if (!/^(?:\d+@lid|(?:\d+(?:-\d+)?|official\.[\w-]+)@g\.us)$/.test(value))
    conversation(value);
  return [
    "polymorfa",
    encodeURIComponent(connection),
    address.isGroup ? "group" : "dm",
    encodeURIComponent(value),
  ].join(":");
}
export function decode(connection: string, id: string): ThreadAddress {
  const [name, owner, kind, value, ...extra] = id.split(":");
  if (
    name !== "polymorfa" ||
    owner !== encodeURIComponent(connection) ||
    !value ||
    extra.length ||
    !["dm", "group"].includes(kind!)
  )
    throw new TypeError("Invalid or foreign Polymorfa thread");
  const address = {
    conversationId: decodeURIComponent(value),
    isGroup: kind === "group",
  };
  if (threadId(connection, address) !== id)
    throw new TypeError("Noncanonical thread ID");
  return address;
}

function attachments(p: PolymorfaMessage): Attachment[] {
  const type =
    p.type === "document" ? "file" : p.type === "sticker" ? "image" : p.type;
  if (
    type !== "image" &&
    type !== "video" &&
    type !== "audio" &&
    type !== "file"
  )
    return [];
  const items = Array.isArray(p.media)
    ? p.media
    : typeof p.media === "object"
      ? [p.media]
      : [];
  const sources: z.infer<typeof media>[] = items.length ? items : [{}];
  return sources.map((item) => {
    const url = p.mediaUrl ?? item.url;
    const name = p.filename ?? item.filename;
    const mimeType = p.mimeType ?? item.mimeType ?? item.mime_type;
    return {
      type,
      ...(url && { url }),
      ...(name && { name }),
      ...(mimeType && { mimeType }),
      ...(p.width !== undefined && { width: p.width }),
      ...(p.height !== undefined && { height: p.height }),
      ...(item.fileLength !== undefined && { size: item.fileLength }),
      ...(item.id && { fetchMetadata: { mediaId: item.id } }),
    };
  });
}

function date(value: string | number) {
  const n =
    typeof value === "string" && !/^\d+$/.test(value)
      ? Date.parse(value)
      : Number(value);
  const result = new Date(n < 1e12 ? n * 1000 : n);
  if (!Number.isFinite(result.getTime()))
    throw new TypeError("Invalid message timestamp");
  return result;
}

export function parse(
  p: PolymorfaMessage,
  threadId: string,
  bot: string,
): Message<PolymorfaMessage> {
  const sender = p.conversation.sender ?? p.conversation;
  const userId = p.fromMe
    ? bot
    : normalizeIdentity(
        sender.id ??
          sender.lid ??
          sender.jid ??
          sender.phoneNumber ??
          sender.bsuid ??
          "unknown",
      );
  const userName = sender.username || p.pushName || p.senderName || userId;
  const media =
    typeof p.media === "object" && !Array.isArray(p.media)
      ? p.media
      : undefined;
  const body =
    p.text ||
    p.caption ||
    media?.caption ||
    p.interactive?.button_reply?.title ||
    p.interactive?.list_reply?.title ||
    p.replyChoice?.id ||
    "";
  const parent = p.context?.id || p.parentMessageId;
  // A quoted WhatsApp ID may not have a retrievable Polymorfa history record.
  const replyTo = parent
    ? new Message<PolymorfaMessage>({
        id: parent,
        threadId,
        attachments: [],
        formatted: { type: "root", children: [] },
        text: "",
        author: {
          userId: p.context?.sender?.id ?? "unknown",
          userName: "unknown",
          fullName: "unknown",
          isBot: "unknown",
          isMe: false,
        },
        metadata: { dateSent: new Date(0), edited: false },
        raw: {
          id: parent,
          conversation: p.conversation,
          type: "reference",
          timestamp: 0,
        },
      })
    : undefined;
  return new Message<PolymorfaMessage>({
    id: p.id,
    threadId,
    raw: p,
    ...format.parseIncoming(body),
    attachments: attachments(p),
    ...(replyTo && { replyTo }),
    author: {
      userId,
      userName,
      fullName: p.pushName || p.senderName || userName,
      isMe: !!p.fromMe,
      isBot: p.fromMe ? true : "unknown",
    },
    metadata: {
      dateSent: date(p.timestamp),
      edited: !!p.edited || p.type === "edited",
    },
  });
}
export function messageId(value: string) {
  if (!resource.test(value))
    throw new TypeError("Expected a Polymorfa message ID");
  return value;
}
