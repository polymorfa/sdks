import { team } from "../../../../lib/polymorfa.js";
import {
  action,
  route,
  text,
  texts,
  unknownAction,
} from "../../../../lib/route.js";

export const GET = route("admin", () => team().optOuts.list());

export const POST = route("admin", async ({ body }) => {
  const optOuts = team().optOuts;
  switch (action(body)) {
    case "create":
      return optOuts.create({
        phone: text(body, "phone"),
        ...(body.note === undefined ? {} : { note: text(body, "note") }),
      });
    case "createBatch":
      return optOuts.createBatch({
        phones: texts(body, "phones"),
      });
    case "delete":
      return optOuts.delete(text(body, "phone"));
    default:
      return unknownAction(action(body));
  }
});
