# Polymorfa storage

Keep your WhatsApp messages, conversations, contacts and receipts in your own
database. This package reads Polymorfa events, from a webhook or an event stream,
and writes them in the right order without duplicates.

Polymorfa does not store your messages by default. With this package, your
database does.

## Install

Install the package, the SDK and your database client:

```bash
npm install @polymorfa/storage @polymorfa/sdk pg
```

Node.js 20 or newer is required.

## Store webhook events

```ts
import { constructWebhookEvent } from "@polymorfa/sdk";
import { createStorage, storageWebhookHandler } from "@polymorfa/storage";
import { postgresAdapter } from "@polymorfa/storage/postgres";
import { Pool } from "pg";

const adapter = postgresAdapter(
  new Pool({ connectionString: process.env.DATABASE_URL }),
);
await adapter.setup?.();

const storage = createStorage(adapter);
const store = storageWebhookHandler(storage);

export async function POST(request: Request): Promise<Response> {
  const event = await constructWebhookEvent(
    await request.text(),
    request.headers.get("x-webhook-signature") ?? "",
    process.env.POLYMORFA_WEBHOOK_SECRET!,
  );
  await store(event);
  return new Response(null, { status: 204 });
}
```

`storageWebhookHandler` does not check signatures. Verify the event first, and
answer with a success status only after it is stored. Polymorfa then sends a
failed event again, and the package ignores an event it has already stored.

`adapter.setup()` creates the tables. Run it once, or use
[your own migrations](#schemas-and-orms).

## Follow an event stream

Event streams need no public URL. They are in beta: your team must be enrolled,
and the credential needs `events:listen`.

```ts
import { Client } from "@polymorfa/sdk";
import { createStorage, syncToStorage } from "@polymorfa/storage";
import { memoryAdapter } from "@polymorfa/storage/memory";

const project = new Client({
  credential: {
    type: "projectToken",
    value: process.env.POLYMORFA_PROJECT_TOKEN!,
  },
  projectId: "project_123",
});

const storage = createStorage(memoryAdapter());
const sync = syncToStorage(project.events, storage);
await sync.done;
```

Run one sync per project. It saves its position after each event and continues
from there when you start it again. `sync.done` rejects when the sync stops:

| Error                            | What to do                                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `StorageLeaseLostError`          | Another process took over. Start the sync again.                                                                          |
| `StorageCheckpointConflictError` | Two syncs share a position. Run only one.                                                                                 |
| Missing event body or event gap  | Polymorfa no longer has those events. Restore them from your own records, then start with a new `checkpoint.stream` name. |

Set `requirePayload: false` to continue past events whose body was not kept.

## Adapters

Import only the adapter you use, and install its client.

| Import       | Client                                                  | Notes                                                             |
| ------------ | ------------------------------------------------------- | ----------------------------------------------------------------- |
| `/postgres`  | `pg` or `postgres`                                      | Also works with Supabase and Neon                                 |
| `/mysql`     | `mysql2`                                                | MySQL 8 with InnoDB                                               |
| `/sqlite`    | `node:sqlite` (Node.js 22.13) or a compatible driver    |                                                                   |
| `/libsql`    | `@libsql/client`                                        |                                                                   |
| `/d1`        | A Cloudflare D1 binding                                 |                                                                   |
| `/mongodb`   | `mongodb`                                               | Needs a replica set or sharded cluster                            |
| `/dynamodb`  | `@aws-sdk/client-dynamodb` and `@aws-sdk/util-dynamodb` | A table with string keys `pk` and `sk`                            |
| `/firestore` | `@google-cloud/firestore`                               | The admin client bypasses security rules. Use it only on servers. |
| `/convex`    | `convex`                                                | Register its functions in your app                                |
| `/cosmos`    | `@azure/cosmos`                                         | A container with partition key `/namespace`                       |
| `/indexeddb` | None                                                    | For browsers                                                      |
| `/memory`    | None                                                    | For tests. Loses its data when the process stops.                 |

Adapters that are not SQL take a `namespace` that keeps owners apart. Set it on
your server. Never take it from a browser. For SQL, use a separate database,
schema or table prefix for each owner.

The document database and IndexedDB adapters read a whole conversation or
Connection before they sort and filter it, up to 100,000 rows. For larger data,
use a SQL adapter.

## How writes work

- Each write checks that the row has not changed, so two workers cannot
  overwrite each other.
- A large event takes several writes. Some rows can be visible before the event
  is complete. If it fails part way, storing the same event again completes it.
- Newer data always wins, whatever order events arrive in. A deleted message
  loses its content, and a cleared chat stays cleared.

All writers must use the same version of this package and synchronized clocks.
Writes that bypass it can break these guarantees. Stop all writers before you
reset the database.

## Message history

When you link a number, WhatsApp can send its past messages as history files. Pass
a decoder to store them:

```ts
import type { WebhookEvent } from "@polymorfa/sdk";
import { downloadHistoryChunk } from "@polymorfa/sdk/history";
import { storageWebhookHandler, type Storage } from "@polymorfa/storage";
import { toStorageChunk } from "./history.js";

export function historyStore(
  storage: Storage,
): (event: WebhookEvent) => Promise<unknown> {
  return storageWebhookHandler(storage, {
    decodeHistoryDescriptor: async (descriptor, event) => {
      const file =
        "inline" in descriptor && descriptor.inline
          ? { inlinePayload: descriptor.inline.data }
          : { ...descriptor.media!, fileLength: descriptor.fileLength };
      return toStorageChunk(await downloadHistoryChunk(file), event.connection);
    },
  });
}
```

`toStorageChunk` is your function. It returns a `HistorySyncChunk` with the
conversations and messages you want to keep. If decoding fails, nothing is
stored, so the event can be sent again. The file contains private messages and
its description contains a decryption key. Do not log either.

To store only the progress of a history sync, set
`historyDescriptorMode: "metadata-only"`. You cannot decode those files later by
sending the same events again.

For history that Polymorfa delivers as stored archives, use `decodeHistory`.

## Schemas and ORMs

- `migrationSql` returns the SQL for PostgreSQL, MySQL and SQLite. Use it to add
  the tables to your own migrations.
- `@polymorfa/storage/drizzle` has Drizzle tables for your queries.
- `@polymorfa/storage/prisma` has `prismaSchema()`. Ready-made schemas are in the
  package's `prisma` folder.
- `@polymorfa/storage/supabase` has `supabasePreset()`: the PostgreSQL tables with
  row level security. People can read only the Connections they are a member of,
  and only your backend role can write. Never give that role to a browser.

Use the ORM schemas to read. Write only through the adapter.

`setup()` creates missing tables. It does not change the tables of an older
schema version.

## D1 from other languages

Our other SDKs can write to D1 through a Worker that you host with
`@polymorfa/storage/d1-bridge`. See the
[bridge protocol](https://github.com/polymorfa/sdks/blob/main/packages/storage/D1-BRIDGE.md).

## Test your adapter

`@polymorfa/storage/conformance` has the test suite every adapter passes. Run it
against your real database:

```ts
import { defineStorageConformance } from "@polymorfa/storage/conformance";
import { memoryAdapter } from "@polymorfa/storage/memory";
import { afterAll, beforeAll, describe, it } from "vitest";

defineStorageConformance({ describe, it, beforeAll, afterAll }, "memory", () =>
  memoryAdapter(),
);
```

## License

MIT
