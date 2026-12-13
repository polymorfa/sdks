import { AnalyticsResource } from "./platform/analytics.js";
import { FlowsResource } from "./platform/flows.js";
import { FunctionsResource } from "./platform/functions.js";
import { ConnectionConfigurationResource } from "./platform/connection-configuration.js";
import {
  assertServerRuntime,
  validateClientCredential,
  type ClientOptions,
  type TeamClientOptions,
  type ProjectScopedClientOptions,
} from "./credentials.js";
import { PolymorfaConfigurationError } from "./errors.js";
import {
  ConfinedProjectRawClient,
  RawClient,
  type ProjectScopedRawClient,
} from "./raw.js";
import { HttpTransport } from "./transport/http.js";
import { apiHostOptions } from "./transport/hosts.js";
import { ApiKeysResource } from "./platform/api-keys.js";
import { AudiencesResource } from "./platform/audiences.js";
import { AuditLogsResource } from "./platform/audit-logs.js";
import { BillingResource } from "./platform/billing.js";
import { BanSafeResource } from "./platform/bansafe.js";
import {
  CallOptOutsResource,
  CallPolicyResource,
} from "./platform/call-consent.js";
import { PlatformCallsResource } from "./platform/calls.js";
import { CallRetentionResource } from "./platform/call-retention.js";
import { AudienceSegmentsResource } from "./platform/audience-segments.js";
import { CampaignsResource } from "./platform/campaigns.js";
import { ProjectCampaignsResource } from "./platform/project-campaigns.js";
import { AudienceProfilesResource } from "./platform/audience-profiles.js";
import { FeatureTermsResource } from "./platform/feature-terms.js";
import { SignalCustodyResource } from "./platform/signal-custody.js";
import { CustomersResource } from "./platform/customers.js";
import {
  EventsResource,
  OperationsResource,
  WebhookDeliveriesResource,
  WebhooksResource,
} from "./platform/developer-resources.js";
import type { ClientOwner } from "./platform/developer-types.js";
import { MediaResource } from "./platform/media.js";
import { MembersResource } from "./platform/members.js";
import { OptOutsResource } from "./platform/opt-outs.js";
import { TeamsResource } from "./platform/teams.js";
import { ProjectTokensResource } from "./platform/project-tokens.js";
import { ProjectsResource } from "./platform/projects.js";
import { QuickLinkSettingsResource } from "./platform/quicklink-settings.js";
import { SecurityIncidentsResource } from "./platform/security-incidents.js";
import { ConnectionBansResource } from "./platform/connection-bans.js";
import { PlatformConnectionsResource } from "./platform/connections.js";
import { SipTrunksResource } from "./platform/sip-trunks.js";
import { VoiceResource } from "./platform/voice.js";
import { UsageResource } from "./platform/usage.js";
import { RequestLogsResource } from "./platform/request-logs.js";

export type EventsResourceFor<O extends ClientOwner> = EventsResource<O>;
export type WebhooksResourceFor<O extends ClientOwner> = WebhooksResource<O>;
export type WebhookDeliveriesResourceFor<O extends ClientOwner> =
  WebhookDeliveriesResource<O>;
export type RawResourceFor<O extends ClientOwner> = O extends "project"
  ? ProjectScopedRawClient
  : RawClient;

export interface ClientBase<O extends ClientOwner> {
  readonly owner: O;
  readonly projectId: O extends "project" ? string : null;
  readonly events: EventsResourceFor<O>;
  readonly webhooks: WebhooksResourceFor<O>;
  readonly webhookDeliveries: WebhookDeliveriesResourceFor<O>;
  readonly operations: OperationsResource<O>;
  readonly connectionConfiguration: ConnectionConfigurationResource;
  readonly quickLinkSettings: QuickLinkSettingsResource<O>;
  readonly sipTrunks: SipTrunksResource<O>;
  /** Voice Automation (beta): audio library and provider credentials. */
  readonly voice: VoiceResource<O>;
  /** Metered usage and usage gates. */
  readonly usage: UsageResource;
  /** A project's API request log (`logs:read`). */
  readonly requestLogs: RequestLogsResource;
  readonly analytics: AnalyticsResource;
  readonly calls: PlatformCallsResource<O>;
  readonly callRetention: CallRetentionResource;
  readonly raw: RawResourceFor<O>;
  project(projectId: string): Client<"project">;
}

export interface TeamControlPlaneResources {
  readonly audienceProfiles: AudienceProfilesResource;
  readonly apiKeys: ApiKeysResource;
  readonly audiences: AudiencesResource;
  readonly auditLogs: AuditLogsResource;
  readonly billing: BillingResource;
  readonly banSafe: BanSafeResource;
  /** Team-wide blocked country codes for calls. */
  readonly callPolicy: CallPolicyResource;
  /** The team's do-not-call list. */
  readonly callOptOuts: CallOptOutsResource;
  readonly campaigns: CampaignsResource;
  readonly audienceSegments: AudienceSegmentsResource;
  readonly customers: CustomersResource;
  /** Terms that some features require before they can be turned on. */
  readonly featureTerms: FeatureTermsResource;
  readonly members: MembersResource;
  readonly teams: TeamsResource;
  readonly media: MediaResource;
  readonly optOuts: OptOutsResource;
  readonly projects: ProjectsResource;
  readonly projectTokens: ProjectTokensResource;
  readonly securityIncidents: SecurityIncidentsResource;
  readonly connectionBans: ConnectionBansResource;
  readonly connections: PlatformConnectionsResource;
}

export interface ProjectControlPlaneResources {
  readonly campaigns: ProjectCampaignsResource;
  readonly signalCustody: SignalCustodyResource;
  readonly flows: FlowsResource;
  readonly functions: FunctionsResource;
}

export type Client<O extends ClientOwner = "team"> = ClientBase<O> &
  (O extends "team" ? TeamControlPlaneResources : ProjectControlPlaneResources);

export interface ClientConstructor {
  new (options: TeamClientOptions): Client<"team">;
  new (options: ProjectScopedClientOptions): Client<"project">;
}

class ClientImplementation implements ClientBase<ClientOwner> {
  /** Installed only for project instances; the public conditional type reflects that. */
  declare readonly functions: FunctionsResource;
  declare readonly flows: FlowsResource;
  declare readonly campaigns: CampaignsResource | ProjectCampaignsResource;
  declare readonly signalCustody: SignalCustodyResource;
  readonly owner: ClientOwner;
  readonly projectId: string | null;
  readonly events: EventsResource<ClientOwner>;
  readonly webhooks: WebhooksResource<ClientOwner>;
  readonly webhookDeliveries: WebhookDeliveriesResource<ClientOwner>;
  readonly operations: OperationsResource<ClientOwner>;
  readonly connectionConfiguration: ConnectionConfigurationResource;
  readonly quickLinkSettings: QuickLinkSettingsResource<ClientOwner>;
  readonly sipTrunks: SipTrunksResource<ClientOwner>;
  readonly voice: VoiceResource<ClientOwner>;
  readonly usage: UsageResource;
  readonly requestLogs: RequestLogsResource;
  readonly analytics: AnalyticsResource;
  readonly calls: PlatformCallsResource<ClientOwner>;
  readonly callRetention: CallRetentionResource;
  readonly raw: RawClient | ProjectScopedRawClient;
  readonly #transport: HttpTransport;
  readonly #credential: ClientOptions["credential"];

  constructor(options: ClientOptions, transport?: HttpTransport) {
    const credential = validateClientCredential(options.credential);
    assertServerRuntime();
    const projectId =
      options.projectId === undefined
        ? null
        : validateProjectId(options.projectId);
    if (credential.type === "projectToken" && projectId === null) {
      throw new PolymorfaConfigurationError(
        "Project tokens require an explicit projectId.",
        "projectId",
      );
    }
    this.owner = projectId === null ? "team" : "project";
    this.projectId = projectId;
    this.#credential = credential;
    this.#transport =
      transport ??
      new HttpTransport({
        ...apiHostOptions(options),
        authorization: `Bearer ${credential.value}`,
        timeoutMs: options.timeoutMs ?? 30_000,
        maxNetworkRetries: options.maxNetworkRetries ?? 2,
        ...(options.apiVersion === undefined
          ? {}
          : { apiVersion: options.apiVersion }),
        ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      });
    const prefix =
      projectId === null
        ? "/platform"
        : `/platform/projects/${encodeURIComponent(projectId)}`;
    this.events = new EventsResource(this.#transport, prefix);
    this.webhooks = new WebhooksResource(this.#transport, prefix);
    this.webhookDeliveries = new WebhookDeliveriesResource(
      this.#transport,
      prefix,
    );
    this.operations = new OperationsResource(this.#transport, prefix);
    this.connectionConfiguration = new ConnectionConfigurationResource(
      this.#transport,
      projectId,
    );
    this.quickLinkSettings = new QuickLinkSettingsResource(
      this.#transport,
      projectId,
    );
    this.sipTrunks = new SipTrunksResource(
      this.#transport,
      projectId,
      projectId !== null && credential.type !== "projectToken",
    );
    this.voice = new VoiceResource(
      this.#transport,
      projectId,
      projectId !== null && credential.type !== "projectToken",
    );
    this.usage = new UsageResource(this.#transport, projectId);
    this.requestLogs = new RequestLogsResource(this.#transport, projectId);
    this.analytics = new AnalyticsResource(this.#transport, projectId);
    this.calls = new PlatformCallsResource(this.#transport, projectId);
    this.callRetention = new CallRetentionResource(this.#transport);
    this.raw =
      projectId === null
        ? new RawClient(this.#transport)
        : new ConfinedProjectRawClient(this.#transport, projectId);

    if (projectId !== null)
      Object.assign(this, {
        functions: new FunctionsResource(this.#transport, projectId),
        flows: new FlowsResource(this.#transport, projectId),
        campaigns: new ProjectCampaignsResource(this.#transport, projectId),
        signalCustody: new SignalCustodyResource(this.#transport, projectId),
      });

    if (this.owner === "team") {
      Object.assign(this, {
        apiKeys: new ApiKeysResource(this.#transport),
        audiences: new AudiencesResource(this.#transport),
        audienceProfiles: new AudienceProfilesResource(this.#transport),
        auditLogs: new AuditLogsResource(this.#transport),
        billing: new BillingResource(this.#transport),
        banSafe: new BanSafeResource(this.#transport),
        callPolicy: new CallPolicyResource(this.#transport),
        callOptOuts: new CallOptOutsResource(this.#transport),
        campaigns: new CampaignsResource(this.#transport),
        audienceSegments: new AudienceSegmentsResource(this.#transport),
        customers: new CustomersResource(this.#transport),
        featureTerms: new FeatureTermsResource(this.#transport),
        members: new MembersResource(this.#transport),
        teams: new TeamsResource(this.#transport),
        media: new MediaResource(this.#transport),
        optOuts: new OptOutsResource(this.#transport),
        projects: new ProjectsResource(this.#transport),
        projectTokens: new ProjectTokensResource(this.#transport),
        securityIncidents: new SecurityIncidentsResource(this.#transport),
        connectionBans: new ConnectionBansResource(this.#transport),
        connections: new PlatformConnectionsResource(this.#transport),
      });
    }
    Object.freeze(this);
  }

  project(projectId: string): Client<"project"> {
    const validated = validateProjectId(projectId);
    if (this.#credential.type === "projectToken") {
      if (this.projectId !== validated) {
        throw new PolymorfaConfigurationError(
          "A project token cannot be rebound to another project.",
          "projectId",
        );
      }
      return this as Client<"project">;
    }
    if (this.owner === "project" && this.projectId === validated) {
      return this as Client<"project">;
    }
    return new ClientImplementation(
      { credential: this.#credential, projectId: validated },
      this.#transport,
    ) as Client<"project">;
  }
}

function validateProjectId(projectId: unknown): string {
  if (typeof projectId !== "string" || projectId.trim().length === 0) {
    throw new PolymorfaConfigurationError(
      "A non-empty projectId is required for project-scoped clients.",
      "projectId",
    );
  }
  return projectId;
}

export const Client = ClientImplementation as unknown as ClientConstructor;
