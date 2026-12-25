import {
  BaseFormatConverter,
  convertEmojiPlaceholders,
  parseMarkdown,
  type AdapterPostableMessage,
  type FormattedContent,
} from "chat";
import type { Content } from "mdast";

export class WhatsAppFormat extends BaseFormatConverter {
  toAst(text: string): FormattedContent {
    return parseMarkdown(
      text.replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[.,!?])/g, "$1**$2**"),
    );
  }

  fromAst(ast: FormattedContent) {
    const render = (node: Content): string => {
      const children = () => this.defaultNodeToText(node, render);
      switch (node.type) {
        case "strong":
        case "heading":
          return "*" + children() + "*";
        case "emphasis":
          return "_" + children() + "_";
        case "delete":
          return "~" + children() + "~";
        case "break":
          return "\n";
        case "code":
          return "```\n" + node.value + "\n```";
        case "inlineCode":
          return "`" + node.value + "`";
        case "link":
          return children() === node.url
            ? node.url
            : children() + " (" + node.url + ")";
        case "image":
          return node.url;
        case "list":
          return this.renderList(node, 0, render, "-");
        case "blockquote":
          return this.renderBlockquote(node, render);
        default:
          return children();
      }
    };
    return this.fromAstWithNodeConverter(ast, render);
  }
}

export const format = new WhatsAppFormat();

type Media = {
  base64?: string;
  url?: string;
  mimeType?: string;
  caption?: string;
  filename?: string;
};
type Outbound = {
  type: string;
  content:
    | { text: string }
    | Partial<Record<"image" | "file" | "video" | "voice", Media>>;
  text?: string;
  caption?: string;
  filename?: string;
  mimeType?: string;
};

export async function outbound(
  message: AdapterPostableMessage,
): Promise<Outbound> {
  const text = convertEmojiPlaceholders(
    format.renderPostable(message),
    "whatsapp",
  );
  const attachments =
    typeof message === "object" && "attachments" in message
      ? (message.attachments ?? [])
      : [];
  const files =
    typeof message === "object" && "files" in message
      ? (message.files ?? [])
      : [];
  if (files.length + attachments.length > 1)
    throw new TypeError("Send one attachment per WhatsApp message");
  const attachment = attachments[0],
    file = files[0];
  if (!attachment && !file) {
    if (!text.trim()) throw new TypeError("Empty message");
    return { type: "text", content: { text }, text };
  }
  const kind = attachment?.type ?? "file";
  const key = kind === "audio" ? "voice" : kind;
  const data =
    file?.data ?? attachment?.data ?? (await attachment?.fetchData?.());
  const filename = file?.filename ?? attachment?.name;
  const mimeType =
    file?.mimeType ??
    attachment?.mimeType ??
    (data instanceof Blob ? data.type || undefined : undefined);
  const bytes =
    data instanceof Blob
      ? Buffer.from(await data.arrayBuffer())
      : data instanceof ArrayBuffer
        ? Buffer.from(data)
        : data;
  const url = attachment?.url;
  if (!bytes?.length && (!url || URL.parse(url)?.protocol !== "https:"))
    throw new TypeError("Missing media data or HTTPS URL");
  const media = {
    ...(bytes?.length ? { base64: bytes.toString("base64") } : { url }),
    mimeType,
    caption: text || undefined,
    filename: key === "file" ? filename : undefined,
  };
  return {
    type: kind === "file" ? "document" : kind,
    content: { [key]: media },
    caption: text,
    ...(filename && { filename }),
    ...(mimeType && { mimeType }),
  };
}
