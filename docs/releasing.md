# Package releases from main

`main` is the only branch. Every pull request targets it, and only tested,
reviewed work merges. GitHub therefore holds every accepted commit, and npm holds
two kinds of release built from it:

| Channel   | npm tag   | Version                          | Trigger                                |
| --------- | --------- | -------------------------------- | -------------------------------------- |
| `nightly` | `nightly` | `x.y.z-nightly.<YYYYMMDDHHmmss>` | Daily at 02:00 UTC, or manual dispatch |
| `stable`  | `latest`  | `x.y.z`                          | Pushing the tag `vx.y.z`               |

There is no `dev` or `preview` channel. A nightly is skipped when the same source
is already published.

## Release a stable version

1. On `main`, the version in `packages/typescript/package.json`, without its
   `-dev` suffix, must be the one to release.
2. Tag a commit that is already merged, and push the tag:

   ```shell
   git fetch origin
   git tag -a v0.2.0 origin/main -m "v0.2.0"
   git push origin v0.2.0
   ```

3. `publish.yml` checks, packs and publishes that commit. Nobody has to start or
   approve it, so push a tag only when the release is meant to go out.
4. Raise the package versions, so later nightlies sort after the release.
5. When all six registries serve the release, set its version in every
   `scripts/doc-examples` generator, run them, and merge the result. The docs show
   that version as the one their samples were tested with. Then run
   `sync-sdk-examples.mjs` for the docs and the Console.

The workflow stops before publishing when the commit is not in `main` or the tag
differs from the package version. If a run fails partway, re-run its failed jobs.
Do not move or reuse a tag. Go module tags (`packages/go/v…`) do not start it.

## Release gates

Before packing, the workflow checks that the source is clean, merged into `main`
and reconciled with the pinned API contract in `contracts/source.json`. It then
runs the test suite. Stable also needs complete coverage in all six languages.

The workflow looks for an API acceptance receipt from `polymorfa/polymorfa`'s
`api-contract-acceptance.yml` that matches the exact API commit, contract date
and specification hashes: staging for a nightly, production for stable.

- A nightly publishes with or without a receipt.
- A stable release needs a production receipt. The exceptions are `0.1.0`,
  `0.2.0` and `0.3.0`, which the owner chose to release before production existed. They are
  listed in `unverifiedStableVersions` in `scripts/release-policy.mjs`.

A package without a receipt says so: its `release-contract.json` has
`acceptance: null` and an `unverified` record naming the API commit, the coverage
counts and the workflow run. A receipt that exists but does not match, or a lookup
that fails, still stops the release. Never write a receipt by hand.

`Polymorfa-Version` advances for each published API contract batch. Nightly
package timestamps do not change that date. Compatibility notes, upgrade
instructions and customer changelogs belong to the corresponding contract
release and its actual availability.

## Packages and provenance

Public workspaces publish in dependency order at one exact version. Private
`@polymorfa/calls` continues to ship inside `@polymorfa/sdk/calls`. Internal
package dependencies and peer dependencies pin the same exact version.

Every tarball contains `dist/release-contract.json` with the SDK source commit,
source fingerprint and either the matching API acceptance receipt or the
unverified record. The CLI uses this file
to pin an accepted SDK version. A retry verifies registry integrity before
accepting an existing version; conflicting contents fail. Publication receipts
also include feature-to-Linear stage events for a later posting bot. The bot
must deduplicate event IDs and must not infer production availability from a
nightly or source merge.

Install `@polymorfa/sdk` for the latest stable version or `@polymorfa/sdk@nightly`
for the latest nightly. Pin an exact version for reproducible builds.

## First publication and readiness

Run `node scripts/registry-readiness.mjs` before any release. It reads public
registry pages and GitHub environments, and lists every package or environment
that is still missing. It changes nothing.

Trusted publishing cannot create an npm package. `publish-release.mjs` checks
that every package exists before the first upload and stops without publishing
when one is missing. To create a package, download the `release-sdk-packs`
artifact from that run and publish its tarball from an owner account. Then re-run
the failed job, which skips it.

Each npm package then needs two trusted publishers, both for repository
`polymorfa/sdks` and workflow `publish.yml`: one with environment `npm-nightly`
and one with `npm-stable`. Allow `npm publish` on both; new configurations allow
only staged publishing by default. A new configuration
expires after two days without a successful publish. Delete an expired one and
create it again. Add the `npm-stable` publisher shortly before the first stable
release.

npm can take minutes to serve an accepted upload. The publisher waits up to ten
minutes per package. If it still times out, re-run the failed job: it resumes at
the first unconfirmed package and never uploads an existing version again.

`@polymorfa/ui-kit` imports `@polymorfa/sdk/calls/internal` and accepts any
compatible SDK in its range. An SDK patch or minor release must keep that entry
compatible with the published UI Kit.

## Operator configuration

- `npm-stable` allows only `v*` tags and `npm-nightly` allows only `main`. Neither
  asks for approval. Anyone who can push a `v*` tag can release. An `NPM_TOKEN`
  fallback is optional.
- The existing SDK coverage GitHub App needs Contents and Actions read access
  to `polymorfa/polymorfa` for private acceptance artifacts. Set its existing
  `SDK_COVERAGE_CLIENT_ID` and `SDK_COVERAGE_APP_PRIVATE_KEY` in the SDK repo.
- API staging and production acceptance each require their own dedicated API
  fixture key and deployed application identity; see the monorepo release
  catalog. No fixture or provider credential belongs in a receipt or tarball.
- Linear coverage uses `LINEAR_API_KEY` and the existing team's `LINEAR_TEAM_ID`.
  Without these, the coverage report is saved and tracker reconciliation reports
  a blocker. It does not create substitute GitHub issues or close feature tickets.

The feature registry in the monorepo links Notion definitions to specific
Linear identifiers. Add existing identifiers after reconciliation; do not invent
new tickets when the tracker cannot be read. Coverage synchronization saves
feature-to-ticket mappings as a workflow artifact for the cycle coordinator.

## Local verification

Use a disposable worktree under `~/.polymorfa-agent-work/`. Run `npm ci`, the CI
checks, `node --test scripts/release-gate.test.mjs scripts/sync-linear-coverage.test.mjs`
and `npm run build:workspaces`. Packing additionally requires a verified
`--provenance` file and edits package manifests and compiled version constants
in that disposable checkout. Local packing is not registry publication or
hosted API acceptance.

The native Rust check builds and verifies `polymorfa-storage-core` before
`polymorfa-sdk`, retaining both archives under `packages/rust/target/package`.
For unpublished source, Cargo 1.85 resolves the SDK's dependency through a
command-line patch to the extracted, verified core archive. That paired-archive
check does not prove an unpatched registry installation: the packaged lock file
contains a local core entry without its eventual registry checksum. Under
separate publication authority, publish and verify the exact core version first,
then repeat SDK packaging and a fresh consumer installation without that patch.
Do not publish the CI archive as proof that this registry gate has passed.

Roll back an unusable package channel to a previously verified version through
an authorized release action. Never overwrite a published version or roll back
applied API migrations. API, SDK and CLI rollback decisions must use the same
contract and availability evidence.
