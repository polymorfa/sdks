"""Explicit immutable team and project clients."""

from __future__ import annotations

from dataclasses import dataclass

from typing_extensions import Self, Unpack

from . import messaging, platform
from .analytics import Analytics
from .audience_segments import AudienceSegments
from .bansafe import BanSafe
from .bansafe_observations import BanSafeObservations
from .billing import Billing
from .business import Business
from .call_policy import CallOptOuts, CallPolicies, CallRetentions
from .call_records import CallRecords
from .campaign_contract_resources import ProjectCampaigns, SignalCustody
from .campaign_profiles import AudienceProfiles
from .campaigns import Audiences, Campaigns, MessagingCampaigns
from .channels import Channels
from .client_tokens import ClientTokens
from .cloud_graph import CloudCatalogs, CloudMarketing, FlowEncryption
from .customers import Customers
from .direct_media import HistorySync, WhatsAppMedia
from .errors import ConfigurationError
from .data_rights import DataRights
from .feature_terms import FeatureTerms
from .flows import Flows
from .functions import Functions
from .groups import Groups
from .observations import Identities, Labels, Privacy
from .official_groups import OfficialGroups
from .official_round2 import Catalogs
from .onboarding import CloudOnboarding
from .passkeys import Passkeys
from .platform_media import Media as PlatformMedia
from .policies import ConnectionConfigurations, HybridLink, ObservationPolicies
from .quick_replies import QuickReplies, Users
from .request_logs import RequestLogs
from .settings import OptOuts, QuickLinkConfiguration
from .sip import SipTrunks
from .stickers import Stickers
from .team import (
    ApiKeys,
    AuditLogs,
    ConnectionBans,
    Members,
    ProjectTokens,
    SecurityIncidents,
    Teams,
)
from .templates import CloudTemplates, Templates
from .testing import Testing
from .transport import ClientOptions, Credential, Transport
from .usage import Usage
from .voice import Voice


@dataclass(frozen=True, init=False)
class AsyncMessagingClient:
    _transport: Transport
    whatsapp_media: WhatsAppMedia
    history_sync: HistorySync
    campaigns: MessagingCampaigns
    official_groups: OfficialGroups
    passkeys: Passkeys
    catalogs: Catalogs
    cloud_onboarding: CloudOnboarding
    testing: Testing
    observation_policies: ObservationPolicies
    hybrid_link: HybridLink
    templates: Templates
    cloud_templates: CloudTemplates
    cloud_catalogs: CloudCatalogs
    cloud_marketing: CloudMarketing
    flow_encryption: FlowEncryption
    ban_safe: BanSafe
    channels: Channels
    quick_replies: QuickReplies
    stickers: Stickers
    users: Users
    business: Business
    client_tokens: ClientTokens
    identities: Identities
    labels: Labels
    privacy: Privacy
    groups: Groups
    messages: messaging.Messages
    connections: messaging.Connections
    quick_links: messaging.QuickLinks
    webhooks: messaging.Webhooks
    chats: messaging.Chats
    media: messaging.Media
    contacts: messaging.Contacts
    profile: messaging.Profiles
    presence: messaging.Presence
    calls: messaging.ConnectionCalls
    voip: messaging.Voip
    raw: platform.Raw

    def __init__(self, credential: Credential, **options: Unpack[ClientOptions]) -> None:
        transport = Transport(credential, **options)
        object.__setattr__(self, "_transport", transport)
        object.__setattr__(self, "whatsapp_media", WhatsAppMedia(transport, credential.kind))
        object.__setattr__(self, "history_sync", HistorySync(transport, credential.kind))
        for name, resource in (
            ("campaigns", MessagingCampaigns),
            ("official_groups", OfficialGroups),
            ("passkeys", Passkeys),
            ("catalogs", Catalogs),
            ("cloud_onboarding", CloudOnboarding),
            ("testing", Testing),
            ("observation_policies", ObservationPolicies),
            ("hybrid_link", HybridLink),
            ("templates", Templates),
            ("cloud_templates", CloudTemplates),
            ("cloud_catalogs", CloudCatalogs),
            ("cloud_marketing", CloudMarketing),
            ("flow_encryption", FlowEncryption),
            ("ban_safe", BanSafe),
            ("channels", Channels),
            ("quick_replies", QuickReplies),
            ("stickers", Stickers),
            ("users", Users),
            ("business", Business),
            ("client_tokens", ClientTokens),
            ("identities", Identities),
            ("labels", Labels),
            ("privacy", Privacy),
            ("groups", Groups),
            ("messages", messaging.Messages),
            ("connections", messaging.Connections),
            ("quick_links", messaging.QuickLinks),
            ("webhooks", messaging.Webhooks),
            ("chats", messaging.Chats),
            ("media", messaging.Media),
            ("contacts", messaging.Contacts),
            ("profile", messaging.Profiles),
            ("presence", messaging.Presence),
            ("calls", messaging.ConnectionCalls),
            ("voip", messaging.Voip),
        ):
            object.__setattr__(self, name, resource(transport, credential.kind))
        object.__setattr__(self, "raw", platform.Raw(transport))

    async def close(self) -> None:
        await self._transport.close()

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *args: object) -> None:
        await self.close()


@dataclass(frozen=True, init=False)
class AsyncProjectClient:
    _transport: Transport
    _owns_transport: bool
    _credential: Credential
    project_id: str
    request_logs: RequestLogs
    analytics: Analytics
    calls: CallRecords
    usage: Usage
    voice: Voice
    functions: Functions
    flows: Flows
    sip_trunks: SipTrunks
    quick_link_settings: QuickLinkConfiguration
    connection_configuration: ConnectionConfigurations
    call_retention: CallRetentions
    events: platform.Events
    webhooks: platform.PlatformWebhooks
    webhook_deliveries: platform.WebhookDeliveries
    operations: platform.Operations
    campaigns: ProjectCampaigns
    signal_custody: SignalCustody
    raw: platform.Raw

    def __init__(
        self,
        credential: Credential,
        project_id: str,
        *,
        _transport: Transport | None = None,
        **options: Unpack[ClientOptions],
    ) -> None:
        if credential.kind == "client_token" or not project_id.strip():
            raise ConfigurationError("project_id")
        transport = _transport or Transport(credential, **options)
        object.__setattr__(self, "_transport", transport)
        object.__setattr__(self, "_owns_transport", _transport is None)
        object.__setattr__(self, "_credential", credential)
        object.__setattr__(self, "project_id", project_id)
        object.__setattr__(self, "request_logs", RequestLogs(transport, project_id))
        object.__setattr__(self, "analytics", Analytics(transport, project_id))
        object.__setattr__(self, "calls", CallRecords(transport, project_id))
        object.__setattr__(self, "usage", Usage(transport, project_id))
        object.__setattr__(self, "voice", Voice(transport, project_id))
        object.__setattr__(self, "functions", Functions(transport, project_id))
        object.__setattr__(self, "flows", Flows(transport, project_id))
        object.__setattr__(self, "campaigns", ProjectCampaigns(transport, project_id))
        object.__setattr__(self, "signal_custody", SignalCustody(transport, project_id))
        prefix = f"/platform/projects/{messaging.segment(project_id)}"
        for name, resource in (
            ("events", platform.Events),
            ("webhooks", platform.PlatformWebhooks),
            ("webhook_deliveries", platform.WebhookDeliveries),
            ("operations", platform.Operations),
        ):
            object.__setattr__(self, name, resource(transport, prefix))
        object.__setattr__(self, "sip_trunks", SipTrunks(transport, prefix))
        object.__setattr__(self, "quick_link_settings", QuickLinkConfiguration(transport, prefix))
        object.__setattr__(
            self, "connection_configuration", ConnectionConfigurations(transport, prefix)
        )
        object.__setattr__(self, "call_retention", CallRetentions(transport, prefix))
        object.__setattr__(self, "raw", platform.Raw(transport, project_id))

    def project(self, project_id: str) -> AsyncProjectClient:
        if project_id != self.project_id:
            raise ConfigurationError("project_id")
        return self

    async def close(self) -> None:
        if self._owns_transport:
            await self._transport.close()

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *args: object) -> None:
        await self.close()


@dataclass(frozen=True, init=False)
class AsyncClient:
    _transport: Transport
    _credential: Credential
    request_logs: RequestLogs
    sip_trunks: SipTrunks
    quick_link_settings: QuickLinkConfiguration
    connection_configuration: ConnectionConfigurations
    call_retention: CallRetentions
    call_policy: CallPolicies
    call_opt_outs: CallOptOuts
    opt_outs: OptOuts
    customers: Customers
    feature_terms: FeatureTerms
    data: DataRights
    teams: Teams
    members: Members
    api_keys: ApiKeys
    project_tokens: ProjectTokens
    audit_logs: AuditLogs
    connection_bans: ConnectionBans
    security_incidents: SecurityIncidents
    ban_safe: BanSafeObservations
    media: PlatformMedia
    analytics: Analytics
    calls: CallRecords
    usage: Usage
    voice: Voice
    campaigns: Campaigns
    audience_profiles: AudienceProfiles
    audience_segments: AudienceSegments
    audiences: Audiences
    billing: Billing
    projects: platform.Projects
    connections: platform.PlatformConnections
    events: platform.Events
    webhooks: platform.PlatformWebhooks
    webhook_deliveries: platform.WebhookDeliveries
    operations: platform.Operations
    raw: platform.Raw

    def __init__(self, credential: Credential, **options: Unpack[ClientOptions]) -> None:
        if credential.kind != "team_api_key":
            raise ConfigurationError("credential")
        transport = Transport(credential, **options)
        object.__setattr__(self, "_transport", transport)
        object.__setattr__(self, "_credential", credential)
        object.__setattr__(self, "request_logs", RequestLogs(transport))
        object.__setattr__(self, "analytics", Analytics(transport))
        object.__setattr__(self, "calls", CallRecords(transport))
        object.__setattr__(self, "usage", Usage(transport))
        object.__setattr__(self, "voice", Voice(transport))
        object.__setattr__(self, "ban_safe", BanSafeObservations(transport))
        for name, resource in (
            ("opt_outs", OptOuts),
            ("teams", Teams),
            ("members", Members),
            ("api_keys", ApiKeys),
            ("project_tokens", ProjectTokens),
            ("audit_logs", AuditLogs),
            ("connection_bans", ConnectionBans),
            ("security_incidents", SecurityIncidents),
            ("media", PlatformMedia),
            ("campaigns", Campaigns),
            ("audience_profiles", AudienceProfiles),
            ("audience_segments", AudienceSegments),
            ("billing", Billing),
            ("projects", platform.Projects),
            ("connections", platform.PlatformConnections),
        ):
            object.__setattr__(self, name, resource(transport, credential.kind))
        for name, scoped in (
            ("sip_trunks", SipTrunks),
            ("quick_link_settings", QuickLinkConfiguration),
            ("connection_configuration", ConnectionConfigurations),
            ("audiences", Audiences),
            ("customers", Customers),
            ("feature_terms", FeatureTerms),
            ("data", DataRights),
            ("call_retention", CallRetentions),
            ("call_policy", CallPolicies),
            ("call_opt_outs", CallOptOuts),
            ("events", platform.Events),
            ("webhooks", platform.PlatformWebhooks),
            ("webhook_deliveries", platform.WebhookDeliveries),
            ("operations", platform.Operations),
        ):
            object.__setattr__(self, name, scoped(transport, "/platform"))
        object.__setattr__(self, "raw", platform.Raw(transport))

    def project(self, project_id: str) -> AsyncProjectClient:
        return AsyncProjectClient(self._credential, project_id, _transport=self._transport)

    async def close(self) -> None:
        await self._transport.close()

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *args: object) -> None:
        await self.close()
