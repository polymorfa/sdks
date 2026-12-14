# Documentation examples

Complete SDK programs for every API operation the SDKs cover, and for every
request the customer guides make. The docs site and the Console show them.

| File              | Contents                                                                |
| ----------------- | ----------------------------------------------------------------------- |
| `requests.json`   | One realistic request for each operation. Edit by hand.                 |
| `guides.json`     | The requests in the customer guides, taken from their cURL blocks.      |
| `cases.json`      | Generated from both. Each language generator reads only this file.      |
| `<language>.json` | Generated programs, keyed by case `id`, with the request each one sent. |

Rebuild with `node scripts/doc-examples-cases.mjs`, then run each language
generator in `scripts/doc-examples/<language>/`.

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

It installs the published `0.1.0` package from its public registry. Every program
compiles, or passes the strictest standard type checker for the language, and is
then run against a local recording server. The recorded method, path, query, body
and idempotency key equal the case.

## Output format

`contracts/doc-examples/<language>.json`:

```json
{
  "language": "go",
  "package": "github.com/polymorfa/sdks/packages/go",
  "version": "0.1.0",
  "install": "go get github.com/polymorfa/sdks/packages/go@v0.1.0",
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
  "omitted": { "someOperation": "Why the published package cannot make this request." }
}
```

`request` is what the recording server received, with placeholders decoded.
`examples` and `omitted` together hold every case. Keys are sorted.
`node scripts/doc-examples/<language>/generate.mjs` writes the file, `--check`
fails when the committed file is stale, and `--verify` compiles and runs every
program. `<language>` is `typescript`, `python`, `go`, `php`, `dotnet` or `rust`.
