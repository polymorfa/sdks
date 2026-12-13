# Package releases from main

SDK PRs target `main`. The preserved SDK `dev` branch is no longer a publication
trigger.

The daily nightly runs at 02:00 UTC and publishes under npm's `dev` tag. It
skips a source fingerprint already published on that channel. Stable releases
use manual dispatch with an explicit `x.y.z` and the protected `npm-stable`
environment. The workflow filename remains `publish-dev.yml` to preserve the
existing trusted-publisher binding.

## Acceptance gates

Before packing, the workflow checks `contracts/source.json`, both local spec
hashes and `NATIVE_API_VERSION` against an API acceptance artifact from
`polymorfa/polymorfa`'s `api-contract-acceptance.yml` workflow. Nightlies require
staging acceptance; stable releases require production acceptance. Both run from
monorepo `main`. A merged PR, passing build or healthy container
cannot substitute for authenticated route acceptance.

The artifact must bind the exact API commit, contract date, hashes, successful
scenarios, deployed commit and trusted workflow run. Missing, expired or
mismatched evidence blocks publication. A historical source pin without this
evidence stays blocked until the contract is deliberately reconciled and
accepted. Repinning alone does not establish SDK coverage. Feature contract pins, including
`contracts/analytics-device-signals.json`, must match the global release source
and Platform hash before publication. A newer intermediate feature pin blocks
a nightly against an older acceptance record.

## Preview publication

Manual dispatch also offers `channel: preview`. It publishes source-verified
prereleases without deployed API acceptance. The gate still verifies the baseline
spec hashes and coverage inventory. It records each feature contract's original
source and hold metadata, lists incomplete operations in all six SDK languages,
and writes `acceptance: null` with `apiAcceptance: not-verified`. Guest-call
acceptance is not a prerequisite for this channel. Preview publication does not
enable an API feature or establish its deployed availability.

Preview versions use `<base>-preview.<UTC YYYYMMDDHHmmss>` and npm's `preview`
tag. Supply the same explicit preview version to the npm and native dispatches
when publishing one coordinated release; leaving the version empty generates it.
The workflow accepts previews only through manual dispatch from merged `main`.
Nightly and stable acceptance rules remain unchanged, including guest-call holds.
Preview provenance cannot authorize either accepted channel, and preview
publication emits no accepted-feature rollout events.

`Polymorfa-Version` advances for each published API contract batch. Nightly
package timestamps do not change that date. Compatibility notes, upgrade
instructions and customer changelogs belong to the corresponding contract
release and its actual availability.

## Packages and provenance

Public workspaces publish in dependency order at one exact version. Private
`@polymorfa/calls` continues to ship inside `@polymorfa/sdk/calls`. Internal
package dependencies and peer dependencies pin the same exact version.

Every tarball contains `dist/release-contract.json` with the SDK source commit,
source fingerprint and either the matching API acceptance receipt or explicit
preview limitations. The CLI uses this file
to pin an accepted SDK version. A retry verifies registry integrity before
accepting an existing version; conflicting contents fail. Publication receipts
also include feature-to-Linear stage events for a later posting bot. The bot
must deduplicate event IDs and must not infer production availability from a
nightly or source merge.

Nightlies use `<base>-dev.<UTC YYYYMMDDHHmmss>`; stable packages use the requested
`x.y.z`. Install `@polymorfa/sdk@dev` for the latest accepted nightly or pin an
exact version for reproducible builds. Stable packages use `latest`.

## First publication and readiness

Run `node scripts/registry-readiness.mjs` before any release. It reads public
registry pages and GitHub environments, and lists every package or environment
that is still missing. It changes nothing.

Trusted publishing cannot create an npm package. `publish-release.mjs` checks
that every package exists before the first upload and stops without publishing
when one is missing. To create a package, publish one prerelease of it from an
owner account.

Each npm package then needs two trusted publishers, both for repository
`polymorfa/sdks` and workflow `publish-dev.yml`: one with environment `npm-dev`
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

- Keep the existing `npm-dev` trusted publishers for `publish-dev.yml`.
- `npm-stable` allows only `main` and requires an owner's approval for each
  release. Add it to every package's trusted publisher. An `NPM_TOKEN` fallback is optional.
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
