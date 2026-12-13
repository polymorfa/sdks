import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

import { describe, expect, it } from "vitest";

const repositoryRoot = new URL("../../../", import.meta.url).pathname;
const packageRoot = new URL("../", import.meta.url).pathname;

describe("npm package", () => {
  it("packs portable compression and imports without optional peers", () => {
    const directory = mkdtempSync(join(tmpdir(), "polymorfa-package-"));
    const environment = {
      ...process.env,
      npm_config_cache: join(directory, "npm-cache"),
    };
    const build = spawnSync("npm", ["run", "build"], {
      cwd: repositoryRoot,
      encoding: "utf8",
      env: environment,
    });
    expect(build.status, build.stderr).toBe(0);

    const packed = spawnSync(
      "npm",
      ["pack", "--json", "--ignore-scripts", "--pack-destination", directory],
      { cwd: packageRoot, encoding: "utf8", env: environment },
    );
    expect(packed.status, packed.stderr).toBe(0);
    const metadata = JSON.parse(packed.stdout) as Array<{
      readonly filename: string;
      readonly files: Array<{ readonly path: string }>;
    }>;
    const paths = metadata[0]?.files.map(({ path }) => path) ?? [];
    expect(paths).toContain("LICENSE");
    expect(paths).toContain("THIRD_PARTY_NOTICES");
    expect(paths).toContain("dist/history/inflate.js");
    expect(paths).toContain("README.md");
    expect(paths).toContain("dist/index.js");
    // The Calls client is compiled into this package, not a dependency.
    expect(paths).toContain("dist/calls/index.js");
    expect(paths).toContain("dist/calls/index.d.ts");
    expect(paths).toContain("dist/calls/internal.js");
    expect(paths).toContain("dist/node.js");
    expect(paths).toContain("dist/node.d.ts");
    expect(paths).toContain("dist/history/index.js");
    expect(paths).toContain("dist/history/gen/whatsapp_pb.js");
    expect(paths).toContain("dist/history/gen/whatsapp_pb.d.ts");
    expect(paths).toContain("dist/s3.js");
    expect(paths).toContain("dist/s3.d.ts");
    expect(paths).toContain("package.json");
    expect(
      paths.some((path) => path.includes("/src/") || path.includes("/test/")),
    ).toBe(false);

    const consumer = join(directory, "consumer.mjs");
    const initialize = spawnSync("npm", ["init", "-y"], {
      cwd: directory,
      encoding: "utf8",
      env: environment,
    });
    expect(initialize.status, initialize.stderr).toBe(0);
    const tarball = join(directory, metadata[0]?.filename ?? "missing.tgz");
    // Seed only the accepted runtime dependency, then install the SDK offline.
    const cached = spawnSync("npm", ["cache", "add", "pako@3.0.2"], {
      cwd: directory,
      encoding: "utf8",
      env: environment,
    });
    expect(cached.status, cached.stderr).toBe(0);
    const install = spawnSync(
      "npm",
      [
        "install",
        "--ignore-scripts",
        "--offline",
        "--legacy-peer-deps",
        "--no-audit",
        "--no-fund",
        tarball,
      ],
      {
        cwd: directory,
        encoding: "utf8",
        env: environment,
      },
    );
    expect(install.status, install.stderr).toBe(0);
    writeFileSync(
      consumer,
      [
        'import * as sdk from "@polymorfa/sdk";',
        'import assert from "node:assert/strict";',
        'import { createServer } from "node:http";',
        'let modeRequest; const server = createServer(async (req,res) => { let body=""; for await (const part of req) body += part; modeRequest={method:req.method,path:req.url,body:JSON.parse(body)}; res.writeHead(200,{"content-type":"application/json"}); res.end(JSON.stringify({connection:"demo/a",accountType:"business_app",primaryPlatform:"ios",changed:false,unlinkedDevices:[]})); });',
        'await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));',
        'try { const client = new sdk.MessagingClient({credential:{type:"apiKey",value:"pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k"},baseUrl:`http://127.0.0.1:${server.address().port}`}); const result=await client.testing.setAccountMode("project-a", "demo/a",{accountType:"business_app",primaryPlatform:"ios"}); assert.equal(result.data.changed,false); assert.deepEqual(modeRequest,{method:"PUT",path:"/messaging/testing/projects/project-a/connections/demo%2Fa/phone/account-mode",body:{accountType:"business_app",primaryPlatform:"ios"}}); } finally { await new Promise(resolve => server.close(resolve)); }',

        "const { MessagingClient, Client, SystemClient, BridgeClient, PRESENCE_STATES, PRIVACY_SETTING_VALUES, SDK_VERSION, webhooks } = sdk;",
        'const messaging = new MessagingClient({ credential: { type: "apiKey", value: "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k" } });',
        'const platform = new Client({ credential: { type: "teamApiKey", value: "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k" } });',
        'const project = platform.project("project_123");',
        "const system = new SystemClient();",
        'const bridge = new BridgeClient({ credential: { type: "projectToken", value: "pmfa_pt_AAECAwQFBgcICQoLDA0ODxAREhM73f-k" } });',
        "let listenerCredentialRejected = false;",
        'try { new Client({ credential: { type: "teamApiKey", value: "pmfa_ls_fixture" } }); } catch { listenerCredentialRejected = true; }',
        'console.log(JSON.stringify({ version: SDK_VERSION, messaging: !!messaging.raw, business: typeof messaging.business.getCatalog, calls: typeof messaging.calls.reject, campaigns: typeof messaging.campaigns.launch, messagingMedia: typeof messaging.media.download, chats: typeof messaging.chats.editMessage, channels: typeof messaging.channels.listMessageUpdates, contacts: typeof messaging.contacts.list, groups: typeof messaging.groups.list, labels: typeof messaging.labels.list, lids: typeof messaging.identities.resolve, observationPolicies: typeof messaging.observationPolicies.retrieveForProject, profile: typeof messaging.profile.get, privacy: typeof messaging.privacy.set, privacyValues: PRIVACY_SETTING_VALUES.defense, presence: typeof messaging.presence.getForChat, presenceStates: PRESENCE_STATES, quickReplies: typeof messaging.quickReplies.list, pairing: typeof messaging.connections.requestPairingCode, messagingOperations: typeof messaging.operations, templates: typeof messaging.templates.create, users: typeof messaging.users.getSecurityCode, systemStatus: typeof system.status, systemVersion: typeof system.version, systemHealth: typeof system.health, systemPing: typeof system.ping, bridgeRoutes: typeof bridge.routes.resolve, bridgeListen: typeof bridge.listen, platform: !!platform.raw, platformOwner: platform.owner, projectOwner: project.owner, projectId: project.projectId, apiKeys: typeof platform.apiKeys.deactivate, auditLogs: typeof platform.auditLogs.list, billing: typeof platform.billing.usage, members: typeof platform.members.list, events: typeof project.events.replay, webhooks: typeof project.webhooks.rotateSecret, webhookDeliveries: typeof project.webhookDeliveries.retrieveAttempt, operations: typeof project.operations.wait, projectTokens: typeof platform.projectTokens.list, securityIncidents: typeof platform.securityIncidents.acknowledge, connectionBans: typeof platform.connectionBans.listActive, connectionStart: typeof platform.connections.start, batchStop: typeof platform.connections.stopMany, quickLinkSettings: typeof project.quickLinkSettings.update, verifyWebhook: typeof webhooks.verify, createWebhookFixture: typeof webhooks.createFixture, listenerCredentialRejected, platformClientExported: "PlatformClient" in sdk, listenerApiExported: "eventStreams" in sdk, memberInvite: typeof platform.members.invite, teamUpdate: typeof platform.teams.update }));',
      ].join("\n"),
    );
    const imported = spawnSync(process.execPath, [consumer], {
      cwd: directory,
      encoding: "utf8",
    });
    expect(imported.status, imported.stderr).toBe(0);
    expect(JSON.parse(imported.stdout)).toEqual({
      version: "0.1.0-dev.0",
      messaging: true,
      business: "function",
      calls: "function",
      campaigns: "function",
      messagingMedia: "function",
      chats: "function",
      channels: "function",
      contacts: "function",
      groups: "function",
      labels: "function",
      lids: "function",
      observationPolicies: "function",
      profile: "function",
      privacy: "function",
      privacyValues: ["on_standard", "off"],
      presence: "function",
      presenceStates: ["available", "unavailable"],
      quickReplies: "function",
      pairing: "function",
      messagingOperations: "undefined",
      templates: "function",
      users: "function",
      systemStatus: "function",
      systemVersion: "function",
      systemHealth: "function",
      systemPing: "function",
      bridgeRoutes: "function",
      bridgeListen: "undefined",
      platform: true,
      platformOwner: "team",
      projectOwner: "project",
      projectId: "project_123",
      apiKeys: "function",
      auditLogs: "function",
      billing: "function",
      members: "function",
      events: "function",
      webhooks: "function",
      webhookDeliveries: "function",
      operations: "function",
      projectTokens: "function",
      securityIncidents: "function",
      connectionBans: "function",
      connectionStart: "function",
      batchStop: "function",
      quickLinkSettings: "function",
      verifyWebhook: "function",
      createWebhookFixture: "function",
      listenerCredentialRejected: true,
      platformClientExported: false,
      listenerApiExported: false,
      memberInvite: "undefined",
      teamUpdate: "undefined",
    });

    const nodeConsumer = join(directory, "node-consumer.mjs");
    writeFileSync(
      nodeConsumer,
      [
        'import * as node from "@polymorfa/sdk/node";',
        'import { MessagingClient, decodeWhatsAppMedia } from "@polymorfa/sdk";',
        'const messaging = new MessagingClient({ credential: { type: "apiKey", value: "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k" } });',
        "console.log(JSON.stringify({ exports: Object.keys(node).sort(), stream: typeof messaging.media.downloadStream, url: typeof messaging.media.downloadUrl, blob: typeof messaging.media.downloadBlob, whatsapp: typeof messaging.media.downloadFromWhatsApp, decode: typeof decodeWhatsAppMedia }));",
      ].join("\n"),
    );
    const nodeImported = spawnSync(process.execPath, [nodeConsumer], {
      cwd: directory,
      encoding: "utf8",
    });
    expect(nodeImported.status, nodeImported.stderr).toBe(0);
    expect(JSON.parse(nodeImported.stdout)).toEqual({
      exports: [
        "downloadMediaToFile",
        "downloadWhatsAppMediaToFile",
        "nodeMediaCrypto",
        "nodeMediaEncryptor",
        "whatsAppMediaFileSource",
        "writeStreamToFile",
      ],
      stream: "function",
      url: "function",
      blob: "function",
      whatsapp: "function",
      decode: "function",
    });

    const callsConsumer = join(directory, "calls-consumer.mjs");
    writeFileSync(
      callsConsumer,
      'import * as calls from "@polymorfa/sdk/calls"; console.log(JSON.stringify({ client: typeof calls.CallsClient, disabled: typeof calls.CallsDisabledError, sampleRate: typeof calls.DEFAULT_SAMPLE_RATE }));',
    );
    const importedCalls = spawnSync(process.execPath, [callsConsumer], {
      cwd: directory,
      encoding: "utf8",
    });
    expect(importedCalls.status, importedCalls.stderr).toBe(0);
    expect(JSON.parse(importedCalls.stdout)).toEqual({
      client: "function",
      disabled: "function",
      sampleRate: "number",
    });

    const installedManifest = JSON.parse(
      readFileSync(
        join(directory, "node_modules", "@polymorfa", "sdk", "package.json"),
        "utf8",
      ),
    ) as { readonly dependencies?: Readonly<Record<string, string>> };
    expect(installedManifest.dependencies).toEqual({ pako: "3.0.2" });
    expect(existsSync(join(directory, "node_modules/@bufbuild/protobuf"))).toBe(
      false,
    );
    expect(existsSync(join(directory, "node_modules/@aws-sdk/client-s3"))).toBe(
      false,
    );
    const notices = readFileSync(
      join(directory, "node_modules/@polymorfa/sdk/THIRD_PARTY_NOTICES"),
      "utf8",
    );
    expect(notices).toContain("Permission is hereby granted, free of charge");
    expect(notices).toContain("This notice may not be removed or altered");
  }, 30_000);
});
