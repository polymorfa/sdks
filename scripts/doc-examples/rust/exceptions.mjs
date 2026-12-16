// Every operation whose SDK method does not follow the general rules, in one table.
//
//   method     the Rust method, when the coverage ledger names something else
//   names      the case field an argument takes, when the argument has another name
//   given      an argument the SDK needs and the request does not carry
//   implied    query fields the SDK always sends itself
//   arguments  the expression for an argument that is not a plain request value
//   output     how to read a response that is not a JSON model
//   helper     a function of its own, for a program that is more than one call
//   response   a recorded response that the contract's schema cannot describe
//   data       changes to the recorded response where the SDK checks more than the schema says
//   requests   how many requests the program makes, when it is not one
//   omit       why the published crate cannot make the request
import { Mismatch, quote } from "./values.mjs";

// The SDK keeps voice audio inside one project and checks that the response belongs to it.
const voiceProject = { given: { project_id: "{{projectId}}" } };

/** The SDK takes the decoded SHA-256 of the encrypted file. */
const fileHash = (context) => {
  const { request, imports, lets } = context;
  context.otherErrors = true;
  imports.add("base64::engine::general_purpose::STANDARD");
  imports.add("base64::Engine");
  lets.push(
    "let mut file_hash = [0; 32];",
    `STANDARD.decode_slice(${quote(request.takeField("fileEncSha256"))}, &mut file_hash)?;`,
  );
  return "&file_hash";
};

const saveDownload = {
  output: (context) => {
    context.otherErrors = true;
    context.imports.add("futures_util::TryStreamExt");
    context.imports.add("std::fs::File");
    context.imports.add("std::io::Write");
    return {
      binding: "mut download",
      lines: [
        'let mut file = File::create("attachment")?;',
        "while let Some(chunk) = download.body.try_next().await? { file.write_all(&chunk)?; }",
        'let content_type = download.content_type.as_deref().unwrap_or("unknown type");',
        'println!("Saved attachment ({content_type})");',
      ],
    };
  },
};
const saveCsv = (file, field) => ({
  output: (context) => {
    context.otherErrors = true;
    return {
      binding: "response",
      lines: [
        `std::fs::write("${file}", &response.data.${field})?;`,
        `println!("Saved ${file}");`,
        'if let Some(cursor) = &response.data.next_cursor { println!("Next cursor: {cursor}"); }',
      ],
    };
  },
});
const printMetrics = {
  output: () => ({
    binding: "response",
    lines: ['print!("{}", response.data);'],
  }),
};

// The query string signs the URL, so a program prints the address without it.
const signedUrl = (what) => ({
  output: () => ({
    binding: "response",
    lines: [
      "let url = &response.data.data;",
      "// The query string signs the URL. Keep it out of logs.",
      "let address = url.split_once('?').map_or(url.as_str(), |(address, _)| address);",
      `println!("${what}: {address}");`,
    ],
  }),
});

const PRIVACY = {
  groupadd: ["GroupAdd"],
  last: ["LastSeen"],
  status: ["Status"],
  profile: ["Profile"],
  readreceipts: ["ReadReceipts", { all: true, none: false }],
  online: ["OnlineMatchLastSeen", { match_last_seen: true, all: false }],
  calladd: ["CallsKnownOnly", { known: true, all: false }],
  messages: ["MessagesContactsOnly", { contacts: true, all: false }],
  defense: ["Defense", { on_standard: true, off: false }],
  stickers: ["Stickers", "StickerPrivacy"],
};
const pascal = (text) =>
  text.replace(/(?:^|_)(\w)/g, (_, char) => char.toUpperCase());

const ENDPOINT = `for (region, endpoint) in [("EU", &response.data.eu), ("Brazil", &response.data.br)] {
match endpoint {
SipEndpoint::Hosted { host, .. } => println!("{region}: {host}"),
SipEndpoint::NotHosted => println!("{region}: not available"),
_ => println!("{region}: unknown status"),
}
}`;

const STREAM = (
  call,
  params,
) => `async fn follow(client: &ProjectClient) -> Result<()> {
let options = ${params};
let mut events = ${call}?.into_stream().take(10);
while let Some(item) = events.try_next().await? {
println!("{}: {}", item.event.event_type, item.event.id);
let received = EventStreamAcknowledgement { cursor: item.cursor, sequence: item.sequence };
client.events().acknowledge_stream(&item.stream_id, &received, RequestOptions::default()).await?;
}
Ok(())
}`;

// A reply flow needs two nodes with their own IDs.
const replyFlow = {
  data: (body) => {
    const node = (id, edges) => ({
      id,
      send: { kind: "text", text: id },
      edges,
    });
    body.data.definition = {
      entryNodeId: "welcome",
      nodes: [
        node("welcome", [
          { match: { kind: "keyword", value: "menu" }, to: "menu" },
        ]),
        node("menu", []),
      ],
    };
    return body;
  },
};
const uuidCursor = {
  data: (body) => {
    body.page.nextCursor = "3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35";
    return body;
  },
};

export const EXCEPTIONS = {
  createCampaignReplyFlow: replyFlow,
  createPlatformCampaignReplyFlow: replyFlow,
  getCampaignReplyFlow: replyFlow,
  getPlatformCampaignReplyFlow: replyFlow,
  listAudienceProfiles: uuidCursor,
  listAudienceProfileConsent: uuidCursor,
  listProjectEvents: {
    data: (body) => {
      Object.assign(body.page, { nextOffset: "1300", highWatermark: "1400" });
      return body;
    },
  },
  listVoiceProviderCredentials: {
    method: "TeamClient.voice.provider_credentials.list",
  },
  listPlatformConnections: { method: "TeamClient.connections.list" },
  startPlatformConnection: { method: "TeamClient.connections.start" },
  stopPlatformConnection: { method: "TeamClient.connections.stop" },
  // A project's own defaults are on the project client. The team client has the team's.
  getConnectionConfigurationDefaults: {
    projectMethod: "ProjectClient.connection_configuration.retrieve",
  },
  updateConnectionConfigurationDefaults: {
    projectMethod: "ProjectClient.connection_configuration.update",
  },
  getQuickLinkSettings: {
    projectMethod: "ProjectClient.quick_link_settings.retrieve",
  },
  updateQuickLinkSettings: {
    projectMethod: "ProjectClient.quick_link_settings.update",
  },
  getQRCode: { implied: ["format"] },
  checkContacts: {
    arguments: {
      phones: ({ request }) =>
        `&[${[request.takeField("phone")]
          .flat()
          .map((phone) => `${quote(phone)}.into()`)
          .join(", ")}]`,
    },
  },
  getBusinessProduct: { names: { business_id: "id" } },
  deleteVoiceAudio: voiceProject,
  listVoiceAudio: voiceProject,
  getVoiceAudio: voiceProject,
  getVoiceAudioPreview: voiceProject,
  updateVoiceAudio: voiceProject,
  createVoiceAudioUpload: voiceProject,
  completeVoiceAudioUpload: voiceProject,
  synthesizeVoiceAudio: voiceProject,

  getBillingPriorities: {
    arguments: {
      params: ({ request, imports }) => {
        const name = imports.named("BillingReadParameters");
        const scope = request.takeField("scope");
        if (scope && scope !== "project")
          throw new Mismatch(`no billing scope ${scope}`);
        return scope
          ? `&${name} { project_scope: true, ..Default::default() }`
          : `&${name}::default()`;
      },
    },
  },
  setPrivacySetting: {
    arguments: {
      mutation: ({ request, imports }) => {
        const [variant, values] = PRIVACY[request.takePath("setting")];
        const value = request.takeField("value");
        const name = imports.named("PrivacyMutation");
        if (typeof values === "object")
          return `&${name}::${variant}(${values[value]})`;
        const audience = imports.named(values ?? "StandardPrivacyAudience");
        return `&${name}::${variant}(${audience}::${pascal(value)})`;
      },
    },
  },
  setOfficialGroupPicture: {
    arguments: {
      jpeg: (context) => {
        context.otherErrors = true;
        context.lets.push('let picture = std::fs::read("group-picture.jpg")?;');
        return "&picture";
      },
    },
  },
  createMediaUploadGrant: {
    names: { kind: "type" },
    arguments: { hash: fileHash },
    output: () => ({
      binding: "grant",
      lines: [
        'println!("Hosts: {}", grant.hosts.join(", "));',
        'println!("Expires at: {}", grant.expires_at);',
      ],
    }),
    response: (entry) => {
      const hash = entry.body.fileEncSha256
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replace(/=+$/, "");
      return {
        body: JSON.stringify({
          success: true,
          data: {
            host: "mmg.whatsapp.net",
            fallbackHosts: ["media.fra1-1.cdn.whatsapp.net"],
            uploadUrl: `https://mmg.whatsapp.net/mms/${entry.body.type}/${hash}?auth=example&token=${hash}`,
            expiresAt: 4102444800,
          },
        }),
      };
    },
  },
  uploadEncryptedMedia: {
    names: { kind: "type" },
    arguments: {
      hash: fileHash,
      body: (context) => {
        context.lets.push('let encrypted = std::fs::read("photo.enc")?;');
        context.lets.push("let length = encrypted.len() as u64;");
        return "encrypted.into()";
      },
      length: () => "length",
    },
  },
  downloadTeamDataExportPart: {
    output: (context) => {
      context.otherErrors = true;
      return {
        binding: "response",
        lines: [
          'std::fs::write("export-part.zip", &response.data)?;',
          'println!("Saved export-part.zip ({} bytes)", response.data.len());',
        ],
      };
    },
  },
  getChatMessageMedia: saveDownload,
  downloadMedia: saveDownload,
  exportCampaignRecipients: saveCsv("recipients.csv", "csv"),
  exportProjectCampaignRecipients: saveCsv("recipients.csv", "csv"),
  exportCallRecords: saveCsv("calls.csv", "body"),
  exportWhatsAppAnalyticsMetrics: printMetrics,
  exportProjectWhatsAppAnalyticsMetrics: printMetrics,
  getMediaUrl: signedUrl("Media URL"),
  createMediaUploadUrl: signedUrl("Upload URL"),
  createAudienceUploadUrl: signedUrl("Upload URL"),
  getSipEndpoint: {
    output: ({ imports }) => {
      imports.named("SipEndpoint");
      return { binding: "response", lines: [ENDPOINT] };
    },
  },
  streamProjectEvents: {
    arguments: { params: () => "options" },
    helper: ({ entry, request, imports }, call) => {
      for (const path of [
        "futures_util::StreamExt",
        "futures_util::TryStreamExt",
      ])
        imports.add(path);
      for (const type of [
        "EventStreamOptions",
        "EventStreamAcknowledgement",
        "RequestOptions",
      ])
        imports.named(type);
      if (entry.query.ack !== "manual")
        throw new Mismatch("the program acknowledges events itself");
      const types = entry.query.types
        .split(",")
        .map((type) => `${quote(type)}.into()`)
        .join(", ");
      return {
        name: "follow",
        code: STREAM(
          call,
          `EventStreamOptions { types: vec![${types}], manual_acknowledgements: true, ..Default::default() }`,
        ),
      };
    },
    implied: ["types", "ack"],
    requests: 11,
    response: () => ({
      headers: { "content-type": "text/event-stream" },
      body: Array.from({ length: 10 }, (_, index) => {
        const event = {
          id: `evt_${index + 1}`,
          teamId: "team-1",
          projectId: null,
          type: "message.received",
          source: "messaging",
          environment: "production",
          createdAt: "2027-01-15T09:00:00Z",
          payloadAvailability: "unavailable",
          payload: null,
          replayableUntil: null,
          metadataExpiresAt: "2027-02-15T09:00:00Z",
        };
        const frame = {
          type: "event",
          event,
          cursor: `cursor-${index + 1}`,
          streamId: "stream-1",
          sequence: index + 1,
        };
        return `event: event\ndata: ${JSON.stringify(frame)}\n\n`;
      }).join(""),
      next: {
        status: 200,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          success: true,
          data: {
            streamId: "stream-1",
            acknowledgedCursor: "cursor-1",
            sequence: 1,
            replayed: false,
          },
        }),
      },
    }),
  },
};
