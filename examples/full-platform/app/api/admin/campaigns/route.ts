import { team } from "../../../../lib/polymorfa.js";
import { env } from "../../../../lib/env.js";
import {
  action,
  idempotencyKey,
  integer,
  flag,
  route,
  text,
  unknownAction,
  type Body,
} from "../../../../lib/route.js";

// Management campaigns use the server-configured project.
export const GET = route("admin", () =>
  team().campaigns.list({
    projectId: env.projectId(),
    projectSlug: env.projectSlug(),
  }),
);

export const POST = route("admin", async ({ body, request }) => {
  const campaigns = team().campaigns;
  const payload = (body.payload ?? {}) as Body;
  const name = action(body);
  if (name === "create") {
    return campaigns.create({
      ...payload,
      name: text(payload, "name"),
      projectId: env.projectId(),
    });
  }
  const id = text(body, "campaignId");
  const scope = { projectId: env.projectId() };
  switch (name) {
    case "retrieve":
      return campaigns.retrieve(id, scope);
    case "update":
      return campaigns.update(id, payload, scope);
    case "delete":
      return campaigns.delete(id, scope);
    case "launch":
      return campaigns.launch(
        id,
        {
          ...scope,
          ...(payload.scheduledAt === undefined
            ? {}
            : { scheduledAt: integer(payload, "scheduledAt") }),
          ...(payload.skipMissingVariables === undefined
            ? {}
            : { skipMissingVariables: flag(payload, "skipMissingVariables") }),
        },
        {
          idempotencyKey: idempotencyKey(request),
        },
      );
    case "pause":
      return campaigns.pause(id, scope);
    case "resume":
      return campaigns.resume(id, scope);
    case "stop":
      return campaigns.stop(id, scope);
    case "archive":
      return campaigns.archive(id, scope);
    case "duplicate":
      return campaigns.duplicate(id, {
        ...scope,
        ...(payload.name === undefined ? {} : { name: text(payload, "name") }),
      });
    case "requeue":
      return campaigns.requeue(id, {
        ...scope,
        ...(payload.includeSkippedError === undefined
          ? {}
          : { includeSkippedError: flag(payload, "includeSkippedError") }),
      });
    case "analytics":
      return campaigns.analytics(id, scope);
    case "events":
      return campaigns.events(id, scope);
    case "recipients":
      return campaigns.recipients(id, scope);
    default:
      return unknownAction(name);
  }
});
