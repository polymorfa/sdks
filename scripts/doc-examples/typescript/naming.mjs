// Names for the values a program reads, taken from the SDK method it calls:
// `campaigns.create` returns a `campaign`, `contacts.getPicture` a `picture`.

const VERBS =
  /^(accept|acknowledge|add|appeal|approve|archive|block|bootstrap|cancel|check|complete|confirm|control|create|delete|demote|deprecate|discard|download|duplicate|edit|enable|enroll|export|follow|get|import|issue|join|launch|leave|list|logout|mark|mint|mute|pause|pin|place|preview|promote|publish|put|quote|react|reauthorize|record|reject|release|remove|reorder|replay|report|request|requeue|reschedule|reset|resolve|restart|restore|resume|retract|retrieve|retry|revoke|ring|rotate|save|send|set|star|start|stop|stream|submit|subscribe|sync|synthesize|test|transfer|trigger|unarchive|unblock|unfollow|unlink|unmute|update|upload|verify|withdraw)(?=[A-Z]|$)/;

// The resource name is not always the thing it returns.
const RESOURCES = {
  audio: "asset",
  voip: "call",
  media: "media",
  billing: "billing",
  usage: "usage",
  analytics: "analytics",
  presence: "presence",
  privacy: "privacy",
  business: "business",
  testing: "test",
  voice: "audio",
  users: "user",
  raw: "response",
};

// Methods whose name does not say what they return.
const METHODS = {
  "audienceProfiles.imports.cancel": "importJob",
  "audienceProfiles.imports.create": "importJob",
  "audienceProfiles.imports.retrieve": "importJob",
  "audienceSegments.previewRules": "preview",
  "audienceSegments.preview": "preview",
  "banSafe.listCollection": "connection",
  "banSafe.listHealth": "connection",
  "billing.listPricing": "price",
  "billing.retrieve": "balance",
  "campaigns.enroll": "enrollment",
  "campaigns.testSend": "testSend",
  "channels.reactToMessage": "reaction",
  "cloudOnboarding.advance": "signup",
  "connectionBans.listActive": "connectionBan",
  "hybridLink.setPaused": "hybridLink",
  "connections.deleteMany": "result",
  "connections.qr": "qrCode",
  "connections.stopMany": "result",
  "events.acknowledgeStream": "receipt",
  "events.replay": "receipt",
  "flows.endpoint": "endpointState",
  "flows.setEndpoint": "endpointState",
  "groups.getJoinInfo": "group",
  "contacts.info": "user",
  "functions.deployments.promote": "function",
  "hybridLink.state": "hybridLink",
  "labels.replaceForChat": "label",
  "media.persist": "media",
  "quickReplies.replace": "quickReply",
  "signalCustody.retrieveCustomer": "signalCustody",
  "signalCustody.updateCustomer": "signalCustody",
  "stickers.removeRecent": "sticker",
  "stickers.requestRecents": "request",
  "stickers.requestReupload": "request",
  "stickers.setFavorite": "sticker",
  "voip.end": "call",
  "voip.moderateWaitingRoom": "waitingRoom",
  "voice.audio.previewUrl": "preview",
  "webhookDeliveries.retry": "retry",
  "webhooks.rotateSecret": "rotation",
  "webhooks.test": "receipt",
};

const UNCOUNTABLE =
  /(analytics|business|status|media|news|sms|access|address|settings|capabilities|controls|limits|terms|credentials|rules|stats|defaults|priorities|accounts)$/i;

export const singular = (word) => {
  if (/(analytics|business|status|media|sms|access|address|ss)$/i.test(word))
    return word;
  if (word.endsWith("ies")) return word.replace(/ies$/, "y");
  if (/(ch|sh|x|ss)es$/.test(word)) return word.replace(/es$/, "");
  return word.replace(/s$/, "");
};
const lower = (word) => word[0].toLowerCase() + word.slice(1);

/** A camelCase name for what one SDK method returns. */
export function nounFor(sdkPath) {
  const parts = sdkPath.replace("project(projectId).", "").split(".").slice(1);
  if (METHODS[parts.join(".")]) return METHODS[parts.join(".")];
  const method = parts.at(-1);
  const owner = parts.at(-2);
  if (!owner) return method;
  const resource =
    RESOURCES[owner] ?? (/settings$/i.test(owner) ? owner : singular(owner));
  const verb = method.match(VERBS)?.[0];
  if (verb === undefined) return method === "wait" ? resource : method;
  const object = method
    .slice(verb.length)
    .replace(/(From|For|By|To)[A-Z].*$/, "");
  if (!object) return resource;
  if (verb === "list") return lower(singular(object));
  return lower(UNCOUNTABLE.test(object) ? object : singular(object));
}

/** `createdAt` becomes `created at`, `operationId` becomes `operation ID`. */
export const words = (name) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/(per)(\d)/g, "$1 $2")
    .split(/[\s_]+/)
    .filter(Boolean)
    .map((word) =>
      /^(id|url|qr|sip|api|jid|csv|lid|pin|otp|sha|bsuid|waba|iso|eu|br|ux|ok|utc|ip|e2ee|dtmf|tts|ai|ws|uri|mime|rp)$/i.test(
        word,
      )
        ? word.toUpperCase()
        : /^ids$/i.test(word)
          ? "IDs"
          : word.toLowerCase(),
    )
    .join(" ");
export const title = (text) => text[0].toUpperCase() + text.slice(1);

/** Values a program must never print. */
export const isSecret = (name) =>
  /(secret|token|password|apikey|mediakey|privatekey|credential$|authorization|signature|paircode|pairingcode)/i.test(
    name.replaceAll("_", ""),
  ) && !/(count|type|id|last4|expires|expiry|status|at)$/i.test(name);

const PREFERRED = [
  "id",
  "_id",
  "name",
  "status",
  "state",
  "operationId",
  "createdAt",
  "total",
  "count",
  "enabled",
];
/** The fields worth printing when the case names none that the model has. */
export const pickFields = (names) => {
  // `_creationTime` is milliseconds, and a URL can be signed.
  const open = names.filter(
    (name) => !isSecret(name) && !/^_(?!id$)|url$|^success$/i.test(name),
  );
  return [
    ...PREFERRED.filter((name) => open.includes(name)),
    ...open.filter((name) => !PREFERRED.includes(name)),
  ].slice(0, 3);
};
