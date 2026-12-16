# Documentation examples

Complete SDK programs for every API operation the SDKs cover, and for every
request the customer guides make. The docs site and the Console show them.

| File              | Contents                                                                |
| ----------------- | ----------------------------------------------------------------------- |
| `requests.json`   | One realistic request for each operation. Edit by hand.                 |
| `guides.json`     | The requests in the customer guides, taken from their cURL blocks.      |
| `console.json`    | Requests the Console shows for one action, such as disabling a webhook. |
| `cases.json`      | Generated from both. Each language generator reads only this file.      |
| `<language>.json` | Generated programs, keyed by case `id`, with the request each one sent. |

Rebuild with `node scripts/doc-examples-cases.mjs`, then run each language
generator in `scripts/doc-examples/<language>/`. Check the requests with
`node --test scripts/doc-examples-cases.test.mjs`.

## Writing a request

Every request belongs to one fictional business, Aurora Coffee, which sends order
updates, appointment reminders and support replies. An entry in `requests.json`
has these optional keys:

| Key              | Contents                                                                                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `pathParams`     | Values the customer chooses, such as a template name. Any other path parameter becomes a placeholder named after the thing: `{{campaignId}}`. |
| `query`          | The filters and page size a customer would send.                                                                                              |
| `body`           | The fields that make the example useful. Leave out rare and deprecated ones.                                                                  |
| `idempotencyKey` | A key named after the business action, only when the operation accepts one.                                                                   |
| `read`           | What to change in the detected `read`. Usually only `fields`.                                                                                 |

- An ID from an earlier call is a placeholder: `{{messageId}}`. It stands for a
  valid value, so the script checks the rest of the request around it. Two IDs of
  the same kind are numbered: `{{productId1}}`, `{{productId2}}`.
- A secret the customer supplies is a placeholder: `{{webhookSecret}}`.
- An operation whose body is a file has no `body`. `contentType` in the case names
  the format.
- Phone numbers are in `+1 202 555 01xx`. Domains are `example.com`.

## What `read` means

`read` lists two to six response fields that a developer needs next, or fewer
when the response has fewer.

| Key      | Contents                                                                                    |
| -------- | ------------------------------------------------------------------------------------------- |
| `status` | The success status.                                                                         |
| `kind`   | `object`, `list`, `empty` for no body, or a content type for a response that is not JSON.   |
| `at`     | Where the object or the array is, from the response root: `data`, `data.products` or `""`.  |
| `fields` | Fields of the object, or of each list item. Empty when the contract does not describe any.  |
| `next`   | Only on a list with more pages: where the next page's cursor is, such as `page.nextCursor`. |

A field can be a dotted path when the value sits in a nested object, for example
`conversation.id` or `effective.presence`. Any part of the path can be null or
absent in a real response, so a program guards each step. `next` is optional to
use: a program may print it or page with it.

The contract leaves some Platform responses untyped, such as the one from
`listProjects`, and some lists hold plain values. Their `fields` is `[]`. A
program loops over a list and prints each item. For an object it prints that the
request succeeded, not the value, because an upload response holds a signed URL.

`read` never holds a secret, token or key value. For an operation that creates
one, it has the ID, prefix or expiry instead, and the program never prints the
secret. A pairing code, a QR code and an invitation URL are there to be given to
the person who links the phone, so a program may print them. The script rejects a field that is not in the
response schema or that looks like a secret.

## What a program looks like

- A complete file that a reader can save and run: imports, client, call, output.
- It is written the way an experienced developer in that language writes it, and
  formatted with that language's standard formatter. No line is longer than 100
  characters unless a single string is.
- The credential is the text `{{POLYMORFA_API_KEY}}` inside a string literal, and
  each path parameter or other placeholder is its `{{name}}` text inside a string
  literal. The docs replace them.
- The call has exactly the case's path parameters, query and body. It never sends
  a field the case does not have.
- When `acceptsIdempotencyKey` is true or the case has an `idempotencyKey`, the
  program sends one through the SDK's request option.
- It reads the response fields in `read` through the SDK's typed model and prints
  them with labels. A `list` is looped over. A field the model does not have is
  left out. A program never prints a whole response object when a field exists,
  and never prints a secret, token or key value.
- It catches the SDK's API error type and prints the HTTP status, error code,
  message and request ID where the SDK exposes them. Other errors propagate.
- No suppressed warnings, untyped escapes, raw requests or private members.
- Comments are rare. One short comment may explain something the reader must do.

## What each generator proves

Each generator pins the published `0.2.0` package and installs it from its
public registry. Every program compiles, or passes the strictest standard type
checker for the language, and is then run against a local recording server. The recorded method, path, query, body
and idempotency key equal the case.

## Output format

`contracts/doc-examples/<language>.json`:

```json
{
  "language": "go",
  "package": "github.com/polymorfa/sdks/packages/go",
  "version": "0.2.0",
  "install": "go get github.com/polymorfa/sdks/packages/go@v0.2.0",
  "examples": {
    "sendMessage": {
      "code": "package main\n…",
      "request": {
        "method": "POST",
        "path": "/messaging/{{connection}}/messages/send",
        "query": {},
        "body": {},
        "idempotencyKey": true
      }
    }
  },
  "omitted": {
    "someOperation": "Why the published package cannot make this request."
  }
}
```

`request` is what the recording server received, with placeholders decoded.
`examples` and `omitted` together hold every case. Keys are sorted.
`node scripts/doc-examples/<language>/generate.mjs` writes the file, `--check`
fails when the committed file is stale, and `--verify` compiles and runs every
program. `<language>` is `typescript`, `python`, `go`, `php`, `dotnet` or `rust`.
