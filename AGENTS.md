# SDK maintenance guide

Start with `git status --short --branch` and preserve unrelated work. Inspect the
API contract, affected public SDK methods, callers, tests and existing PR before
editing. This repository's integration branch and PR base are `main`.

## A feature counterpart covers every supported SDK

When the user asks for an SDK counterpart to a feature, include TypeScript, Go,
Python, PHP, Rust and C# (.NET) in the same coordinated scope. Do not stop after
TypeScript or the language used by the first example. Implement sequentially in
dependency order unless the user explicitly authorizes another arrangement.

For each affected language:

- Update idiomatic public methods, typed requests/responses, validation,
  serialization, errors, pagination, webhooks/events and examples as applicable.
- Verify the same API source revision, credential boundaries, idempotency,
  cancellation and omission/null semantics through the language's native client.
  A raw request escape hatch or a TypeScript transport does not count as a native
  counterpart.
- Update `contracts/coverage.json` and the native package's `coverage.json` when
  the accepted contract changes. Keep separately pinned supplement inventories
  and their per-language wire evidence in sync. Do not mark unsupported methods
  covered or advance a release pin just to make a check pass.
- Run the affected language's `scripts/verify-native-sdk.mjs` workflow and the
  shared coverage checks. New or changed package surfaces also need a fresh
  physical-package consumer; source imports do not prove package contents.
- Update affected language documentation and examples in this cycle. Coordinate
  the customer docs and CLI against the same accepted dependency revision.

Track every language as implemented, explicitly excluded with contract/policy
reason, or blocked by a named dependency in the internal handoff. Browser-only
renderers and media are not automatically server-SDK features. Investigate that
boundary and record any exclusion. Do not call the counterpart complete while an
in-scope language remains unfinished, and do not silently defer it to a later
request. Fixes to an existing feature must revisit all six implementations.

Use `node scripts/check-native-coverage.mjs` and `npm run check:coverage` with the
matching contract revision. These check attribution and drift; passing them does
not replace native wire tests, package consumers or runtime acceptance. The API
drift workflow reports gaps; it does not generate or maintain handwritten SDKs.

On the shared Mac, run every Cargo command through MrBoxington's active Cargo
shim or `mbx <command>`. Let mbx manage the shared cache and toolchain isolation;
do not invoke toolchain Cargo directly or create separate task caches. The Rust
verifier omits debug symbols from its all-feature Clippy/test artifacts to fit
normal CI disks. It retains the full feature/test selection and debug assertions.

## Public PR descriptions

Keep public SDK and CLI PR descriptions short. State the behavior, useful
verification and material release limitation. Link demos when relevant. Do not
paste feature-impact or no-impact tables, internal dependency inventories or
session transcripts into the description. Keep the detailed assessment in the
owning internal handoff and link the evidence when reviewers need it. Use the
small template in `.github/pull_request_template.md` for SDK PRs.

Do not request automated reviews. Verify unsolicited findings against the current
source before acting. Keep implementation, local verification, CI, merge,
registry publication, deployment and customer availability as separate facts.
Never publish or claim installability from a local package build alone.

`main` is the only branch and the only release source (owner decision,
2026-12-14). Merge only tested, reviewed work. npm receives two channels built
from `main`: `latest` for stable versions and `nightly` for daily builds. Do not
add a `dev` branch, or a `dev` or `preview` channel.

Pushing a tag `vx.y.z` on a merged commit publishes that stable version without
further approval. Push one only when the owner has asked for that release.

A nightly may publish without a staging API acceptance receipt. A stable version
needs a production receipt, except `0.1.0`, `0.2.0` and `0.3.0`, which the owner chose to
release before production existed (owner decisions, 2026-12-14 and 2026-12-16). Do not add a version to that exception without a new
owner decision. A package without a receipt must record that its API is
unverified, and it does not establish that an API feature is deployed. Never
fabricate an acceptance receipt. See [releasing](docs/releasing.md).

## Documentation examples

`contracts/doc-examples/` holds a complete program for every operation and guide
request, in all six languages. The docs site and the Console copy them. Follow
[its README](contracts/doc-examples/README.md). When an operation, a request or a
released SDK method changes, edit `requests.json`, rebuild `cases.json`, run each
language's generator and commit the result. The programs use the published
packages, so an operation that no release covers yet goes in `omitted`. Tell the
docs owner to run `sync-sdk-examples.mjs` after the merge.
