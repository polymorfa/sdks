import { createHash } from "node:crypto";
import { NotifyRpcProviderError, type SendContext } from "@betternotify/core";
import { createTransport } from "@betternotify/core/transports";
import type { RenderedWhatsApp } from "@betternotify/whatsapp";
import {
  validateRenderedWhatsApp,
  type WhatsappTransportData,
} from "@betternotify/whatsapp/transports";
import {
  conversation,
  createMessagingClient,
  MessagingError,
  resource,
  type MessagingOptions,
} from "./messaging.js";

export type { Region, MessagingOptions } from "./messaging.js";
export interface PolymorfaTransportOptions extends MessagingOptions {
  /** Optionally supply an application job key, stable across attempts. */
  idempotencyKey?: (message: RenderedWhatsApp, context: SendContext) => string;
}

function vcard(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/[,;]/g, "\\$&");
}

function buildRequest(m: RenderedWhatsApp) {
  const target = conversation(m.to);
  const send = (content: object) => ({
    path: "/messages/send",
    body: { conversation: target, content },
  });
  switch (m.action) {
    case "text":
      if (!m.body?.trim()) throw new TypeError("A text body is required");
      return send({ text: m.body });
    case "contacts": {
      const contact = m.contacts[0];
      if (m.contacts.length !== 1 || !contact?.name.formatted.trim())
        throw new TypeError("Supply one named contact per send");
      const { first, last, formatted } = contact.name;
      const lines = [
        "BEGIN:VCARD",
        "VERSION:3.0",
        "FN:" + vcard(formatted),
        "N:" + vcard(last ?? "") + ";" + vcard(first ?? formatted) + ";;;",
        ...(contact.phones ?? []).map(({ phone }) => "TEL:" + vcard(phone)),
        ...(contact.emails ?? []).map(({ email }) => "EMAIL:" + vcard(email)),
        "END:VCARD",
      ];
      return send({ contact: { vcard: lines.join("\r\n") } });
    }
    case "interactive": {
      if (!m.body.trim())
        throw new TypeError("An interactive body is required");
      if (m.buttons?.length)
        return send({
          buttons: {
            body: m.body,
            title: m.header,
            footer: m.footer,
            buttons: m.buttons.map(({ id, title }) => ({
              type: "reply",
              id,
              text: title,
            })),
          },
        });
      return send({
        list: {
          title: [m.header, m.body].filter(Boolean).join("\n"),
          buttonText: "Choose",
          footer: m.footer,
          sections: m.sections?.map(({ title, rows }) => ({
            title,
            rows: rows.map(({ id, title, description }) => ({
              id,
              title: description ? title + " — " + description : title,
            })),
          })),
        },
      });
    }
    case "template":
      if (!m.templateName.trim() || !m.language.trim())
        throw new TypeError("Template name and language are required");
      return send({
        template: {
          name: m.templateName,
          language: m.language,
          components: m.components,
        },
      });
    case "location":
      if (
        !Number.isFinite(m.latitude) ||
        Math.abs(m.latitude) > 90 ||
        !Number.isFinite(m.longitude) ||
        Math.abs(m.longitude) > 180
      )
        throw new TypeError("Invalid coordinates");
      return send({
        location: {
          lat: m.latitude,
          long: m.longitude,
          address: [m.name, m.address].filter(Boolean).join(", ") || undefined,
        },
      });
    case "reaction":
      if (!resource.test(m.messageId))
        throw new TypeError("A Polymorfa message ID is required");
      return {
        path: "/messages/react",
        body: { conversation: target, id: m.messageId, reaction: m.emoji },
      };
    case "audio":
    case "image":
    case "video":
    case "document": {
      if (m.url !== undefined) {
        const url = URL.parse(m.url);
        if (
          !url ||
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          m.data !== undefined
        )
          throw new TypeError("Supply one HTTPS media URL without credentials");
      } else if (
        !(m.data instanceof Uint8Array) ||
        !m.data.length ||
        !m.mimeType?.trim()
      ) {
        throw new TypeError(
          "Binary media requires nonempty data and a MIME type",
        );
      }
      const kind =
        m.action === "document"
          ? "file"
          : m.action === "audio"
            ? "voice"
            : m.action;
      return send({
        [kind]: {
          ...(m.data
            ? { base64: Buffer.from(m.data).toString("base64") }
            : { url: m.url }),
          mimeType: m.mimeType,
          caption: "caption" in m ? m.caption : undefined,
          filename: "filename" in m ? m.filename : undefined,
        },
      });
    }
    default:
      throw new TypeError("Unsupported WhatsApp action");
  }
}

function failure(ctx: SendContext, error: unknown, validation = false) {
  const api = error instanceof MessagingError ? error : undefined;
  const status = api?.status ?? 0;
  const timeout =
    status === 408 ||
    status === 504 ||
    (error instanceof Error &&
      ["AbortError", "TimeoutError"].includes(error.name));
  const code =
    validation || [400, 413, 422].includes(status)
      ? "VALIDATION"
      : [401, 402, 403, 404].includes(status)
        ? "CONFIG"
        : status === 429
          ? "RATE_LIMITED"
          : timeout
            ? "TIMEOUT"
            : "PROVIDER";
  return new NotifyRpcProviderError({
    message:
      validation && error instanceof Error
        ? error.message
        : (api?.message ??
          (timeout
            ? "Polymorfa request timed out"
            : "Polymorfa network error")),
    code,
    provider: "polymorfa",
    route: ctx.route,
    messageId: ctx.messageId,
    ...(api && { httpStatus: api.status, providerCode: api.code }),
    ...(api?.retryAfterMs !== undefined && { retryAfterMs: api.retryAfterMs }),
    retriable:
      !validation &&
      (!api ||
        timeout ||
        [425, 429, 500, 502, 503].includes(status) ||
        api.code === "idempotency_in_progress"),
  });
}

export function polymorfaTransport(options: PolymorfaTransportOptions) {
  const call = createMessagingClient(options);
  return createTransport<RenderedWhatsApp, WhatsappTransportData>({
    name: "polymorfa",
    async send(rendered, ctx) {
      let request, key;
      try {
        const invalid = validateRenderedWhatsApp(rendered, ctx);
        if (invalid) throw invalid;
        request = buildRequest(rendered);
        const override = options.idempotencyKey?.(rendered, ctx);
        if (
          override !== undefined &&
          (typeof override !== "string" ||
            !/^[\x21-\x7e]{1,255}$/.test(override))
        )
          throw new TypeError("Invalid idempotency key");
        key =
          override ??
          createHash("sha256")
            .update(
              JSON.stringify([options.connection, ctx.route, ctx.messageId]),
            )
            .digest("hex");
      } catch (error) {
        return { ok: false, error: failure(ctx, error, true) };
      }
      try {
        const { data } = await call<{ id: string }>(
          "POST",
          request.path,
          request.body,
          key,
        );
        if (typeof data?.id !== "string" || !resource.test(data.id))
          throw new MessagingError(200, "invalid_response");
        return { ok: true, data: { messageId: data.id } };
      } catch (error) {
        return { ok: false, error: failure(ctx, error) };
      }
    },
  });
}
