import { PasskeysResource } from "./passkeys.js";
import { HybridLinkResource } from "./hybrid-link.js";
import { CloudOnboardingResource, TestingResource } from "./onboarding.js";
import {
  assertServerRuntime,
  validateMessagingCredential,
  type MessagingClientOptions,
} from "../credentials.js";
import { RawClient } from "../raw.js";
import { HttpTransport } from "../transport/http.js";
import { apiHostOptions } from "../transport/hosts.js";
import { ChatsResource } from "./chats.js";
import { MessagingBanSafeResource } from "./bansafe.js";
import { BusinessResource } from "./business.js";
import { CallsResource } from "./calls.js";
import { MessagingCampaignsResource } from "./campaigns.js";
import { ChannelsResource } from "./channels.js";
import { ClientTokensResource } from "./client-tokens.js";
import { ContactsResource } from "./contacts.js";
import { GroupsResource } from "./groups.js";
import { LabelsResource } from "./labels.js";
import { IdentitiesResource } from "./identities.js";
import { MessagingMediaResource } from "./media.js";
import { HistorySyncResource } from "./history-sync.js";
import { WhatsAppMediaResource } from "../media/upload.js";
import { MessagesResource } from "./messages.js";
import { ObservationPoliciesResource } from "./observation-policies.js";
import { ProfileResource } from "./profile.js";
import { PrivacyResource } from "./privacy.js";
import { PresenceResource } from "./presence.js";
import { QuickRepliesResource } from "./quick-replies.js";
import { QuickLinksResource } from "./quicklinks.js";
import { ConnectionsResource } from "./connections.js";
import { StickersResource } from "./stickers.js";
import { TemplatesResource } from "./templates.js";
import { CloudTemplatesResource } from "./cloud-templates.js";
import { OfficialGroupsResource } from "./official-groups.js";
import { CatalogsResource } from "./catalogs.js";
import { CloudCatalogsResource } from "./cloud-catalogs.js";
import { CloudMarketingResource } from "./cloud-marketing.js";
import { FlowEncryptionResource } from "./flow-encryption.js";
import { UsersResource } from "./users.js";
import { VoipResource } from "./voip.js";
import { WebhooksResource } from "./webhooks.js";

export class MessagingClient {
  readonly passkeys: PasskeysResource;
  readonly banSafe: MessagingBanSafeResource;
  readonly business: BusinessResource;
  readonly calls: CallsResource;
  readonly campaigns: MessagingCampaignsResource;
  readonly chats: ChatsResource;
  readonly channels: ChannelsResource;
  readonly clientTokens: ClientTokensResource;
  readonly contacts: ContactsResource;
  readonly groups: GroupsResource;
  readonly labels: LabelsResource;
  readonly identities: IdentitiesResource;
  readonly media: MessagingMediaResource;
  /** Encrypts media locally and uploads it to WhatsApp (direct media). */
  readonly whatsappMedia: WhatsAppMediaResource;
  /** Direct history commands: chunk retry and CDN deletion. */
  readonly historySync: HistorySyncResource;
  readonly observationPolicies: ObservationPoliciesResource;
  readonly connections: ConnectionsResource;
  readonly messages: MessagesResource;
  readonly hybridLink: HybridLinkResource;
  readonly profile: ProfileResource;
  readonly privacy: PrivacyResource;
  readonly presence: PresenceResource;
  readonly quickReplies: QuickRepliesResource;
  readonly cloudOnboarding: CloudOnboardingResource;
  readonly testing: TestingResource;
  readonly quickLinks: QuickLinksResource;
  /** Recent and favorite stickers. */
  readonly stickers: StickersResource;
  readonly templates: TemplatesResource;
  readonly cloudTemplates: CloudTemplatesResource;
  /** Beta: WhatsApp groups on an Official API connection (Groups API). */
  readonly officialGroups: OfficialGroupsResource;
  readonly catalogs: CatalogsResource;
  readonly cloudCatalogs: CloudCatalogsResource;
  readonly cloudMarketing: CloudMarketingResource;
  readonly flowEncryption: FlowEncryptionResource;
  readonly users: UsersResource;
  readonly voip: VoipResource;
  readonly webhooks: WebhooksResource;
  readonly raw: RawClient;

  constructor(options: MessagingClientOptions) {
    const credential = validateMessagingCredential(options.credential);
    if (credential.type !== "clientToken") assertServerRuntime();
    const transport = new HttpTransport({
      ...apiHostOptions(options),
      authorization: `Bearer ${credential.value}`,
      timeoutMs: options.timeoutMs ?? 30_000,
      maxNetworkRetries: options.maxNetworkRetries ?? 2,
      ...(options.apiVersion === undefined
        ? {}
        : { apiVersion: options.apiVersion }),
      ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    });
    this.banSafe = new MessagingBanSafeResource(transport, credential.type);
    this.business = new BusinessResource(transport);
    this.calls = new CallsResource(transport);
    this.campaigns = new MessagingCampaignsResource(transport, credential.type);
    this.chats = new ChatsResource(transport, credential.type);
    this.channels = new ChannelsResource(transport);
    this.clientTokens = new ClientTokensResource(transport, credential.type);
    this.contacts = new ContactsResource(transport);
    this.groups = new GroupsResource(transport);
    this.labels = new LabelsResource(transport);
    this.identities = new IdentitiesResource(transport);
    this.media = new MessagingMediaResource(transport);
    this.whatsappMedia = new WhatsAppMediaResource(transport, credential.type);
    this.historySync = new HistorySyncResource(transport, credential.type);
    this.observationPolicies = new ObservationPoliciesResource(transport);
    this.connections = new ConnectionsResource(transport, credential.type);
    this.hybridLink = new HybridLinkResource(transport, credential.type);
    this.messages = new MessagesResource(transport, credential.type);
    this.profile = new ProfileResource(transport);
    this.privacy = new PrivacyResource(transport);
    this.presence = new PresenceResource(transport);
    this.quickReplies = new QuickRepliesResource(transport);
    this.cloudOnboarding = new CloudOnboardingResource(
      transport,
      credential.type,
    );
    this.testing = new TestingResource(transport, credential.type);
    this.quickLinks = new QuickLinksResource(transport, credential.type);
    this.stickers = new StickersResource(transport);
    this.templates = new TemplatesResource(transport);
    this.cloudTemplates = new CloudTemplatesResource(
      transport,
      credential.type,
    );
    this.officialGroups = new OfficialGroupsResource(
      transport,
      credential.type,
    );
    this.passkeys = new PasskeysResource(transport, credential.type);
    this.catalogs = new CatalogsResource(transport, credential.type);
    this.cloudCatalogs = new CloudCatalogsResource(transport, credential.type);
    this.cloudMarketing = new CloudMarketingResource(
      transport,
      credential.type,
    );
    this.flowEncryption = new FlowEncryptionResource(
      transport,
      credential.type,
    );
    this.users = new UsersResource(transport);
    this.voip = new VoipResource(transport, credential.type);
    this.webhooks = new WebhooksResource(transport);
    this.raw = new RawClient(transport);
  }
}
