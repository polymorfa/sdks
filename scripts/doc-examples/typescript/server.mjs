// A local API that records each request and answers with the operation's
// success response.
import { createServer } from "node:http";

const EVENT = {
  id: "evt_0c1d8f2a3b4c5d6e",
  teamId: "team_1",
  projectId: "project_1",
  type: "message.received",
  source: "runtime",
  environment: "production",
  createdAt: "2027-01-15T09:00:00Z",
  payloadAvailability: "not_retained",
  payload: null,
  replayableUntil: null,
  metadataExpiresAt: "2027-02-15T09:00:00Z",
};
/** More events than a program reads, so the program has to leave the stream. */
export const eventStream = () =>
  Array.from({ length: 20 }, (_, index) => {
    const frame = {
      type: "event",
      event: EVENT,
      cursor: `cursor_${index + 1}`,
      streamId: "stream_1",
      sequence: index + 1,
    };
    return `event: event\ndata: ${JSON.stringify(frame)}\n\n`;
  }).join("");

export async function startServer() {
  const requests = [];
  let response;
  const server = createServer(async (request, reply) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const url = new URL(request.url, "http://localhost");
    const contentType = request.headers["content-type"];
    const query = {};
    for (const name of new Set(url.searchParams.keys()))
      query[name] = url.searchParams.getAll(name).join(",");
    requests.push({
      method: request.method,
      path: decodeURIComponent(url.pathname),
      query,
      contentType,
      ...(raw.length && contentType?.includes("json")
        ? { body: JSON.parse(raw.toString("utf8")) }
        : {}),
      ...(request.headers["idempotency-key"]
        ? { idempotencyKey: request.headers["idempotency-key"] }
        : {}),
    });
    const { status, type } = response;
    reply.writeHead(status, type ? { "content-type": type } : {});
    reply.end(type === "text/event-stream" ? eventStream() : response.body);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    /** Forget earlier requests and answer the next ones with `next`. */
    expect(next) {
      requests.length = 0;
      response = next;
      return requests;
    },
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
