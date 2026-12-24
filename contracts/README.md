# Pinned API contracts

This directory records the API contract the SDKs implement. Every file is
checked by `node scripts/sync-contract.mjs --check`.

| File                          | Content                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `source.json`                 | The API commit and the hash of each specification                               |
| `openapi.messaging.json`      | The Messaging API specification at that commit                                  |
| `openapi.platform.json`       | The Platform API specification at that commit                                   |
| `routes.json`                 | Routes the Platform API serves. The Messaging API serves every other route      |
| `coverage.json`               | Each operation and the SDK method that calls it, in all six languages           |
| `reconciliation.json`         | Hashes of the feature files below, checked against the pinned commit's history  |
| `fixtures/`                   | Wire fixtures shared by the language test suites                                |
| `functions/`                  | The Functions operations, pinned separately. Run `npm run check:functions`      |
| `doc-examples/`               | A checked program for every operation. See [its README](doc-examples/README.md) |
| `machine-credentials.v1.json` | Credential fixtures from the API. Run `npm run check:machine-credentials`       |
| `usernames.candidate.json`    | WhatsApp username operations from an API commit that is not on `main` yet       |
| Other `*.json` files          | Schemas and examples for one feature, read by that feature's tests              |

`cloud-api-supplements.json` covers the typed Graph subset. Full Graph API
coverage is outside the ledger.

## Move to a newer API commit

1. Run `node scripts/sync-contract.mjs --api <polymorfa checkout> --commit <sha>`.
   The commit must be on the API repository's `main` branch.
2. The command lists added, removed and changed operations. It marks a changed
   operation `partial` in every language until someone updates it. Changes to
   prose or error lists alone keep their coverage.
3. Update each SDK and its tests.
4. Record the result. TypeScript rows are edited in `coverage.json`. Every other
   language edits `packages/<language>/coverage.json`; then run
   `node scripts/sync-contract.mjs --fold`.
5. Run `node scripts/sync-contract.mjs --check` and
   `node scripts/check-native-coverage.mjs`. A covered row must name a method
   that exists in the package source and in the named test.

A row is `covered`, `partial`, `missing` or `excluded`. Every row that is not
covered states a reason. Exclude an operation only when an SDK credential cannot
call it, or when another operation replaces it.

## Usernames, until the API commit merges

`usernames.candidate.json` holds the username operations, schemas, events and
error codes that the pinned contract does not have. It is not an accepted
contract and does not count as coverage. The TypeScript, Python and Rust tests read it
beside the pinned files. When its commit is on the API's `main` branch:

1. Move the pin with `scripts/sync-contract.mjs`.
2. Copy the method names in `counterparts` into the coverage files.
3. Add the doc examples for the six operations.
4. Delete the file and the lines that read it in the tests.

## Release rules

Every release needs a contract from the API's `main` branch. A nightly may contain
gaps, and its provenance lists them. A stable release needs complete coverage in
all six languages and a production acceptance receipt for the same commit. See
[releasing](../docs/releasing.md) for the one exception.

Coverage is a mapping to a tested method. It does not show that a feature is
available in an environment or enabled for a team.
