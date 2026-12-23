//! Typed effective settings, source attribution, revisions and sparse patches.
use serde::{Deserialize, Serialize};
pub(crate) fn deserialize_present_option<'de, D, T>(
    deserializer: D,
) -> std::result::Result<Option<Option<T>>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::<T>::deserialize(deserializer).map(Some)
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum ObservationMode {
    Off,
    Events,
    Cache,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum LabelObservationMode {
    Off,
    Events,
    Cache,
    Project,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ObservationConfiguration {
    pub presence_mode: ObservationMode,
    pub typing_mode: ObservationMode,
    pub label_mode: LabelObservationMode,
    pub quick_reply_mode: ObservationMode,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ObservationConfigurationPatch {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub presence_mode: Option<ObservationMode>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub typing_mode: Option<ObservationMode>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label_mode: Option<LabelObservationMode>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quick_reply_mode: Option<ObservationMode>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum HistorySyncMode {
    MetadataOnly,
    Deliver,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum HistorySyncDelivery {
    Archive,
    Descriptor,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum HistorySyncDeliveryWrite {
    #[serde(rename = "descriptor")]
    Descriptor,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum HistorySyncDeliverySource {
    Platform,
    Team,
    Project,
    Connection,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistorySyncPolicy {
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::campaign_contracts::optional_nonnull"
    )]
    pub delivery: Option<HistorySyncDelivery>,
    pub mode: HistorySyncMode,
    pub request_full: bool,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistorySyncPolicyPatch {
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::campaign_contracts::optional_nonnull"
    )]
    pub delivery: Option<HistorySyncDeliveryWrite>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mode: Option<HistorySyncMode>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_full: Option<bool>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum HmsPolicy {
    Short,
    Standard,
    Extended,
    Compliance,
    EnterpriseArchive,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug)]
pub enum HmsConfiguration {
    Disabled,
    Enabled {
        region: String,
        policy: HmsPolicy,
        retention_days: Option<u32>,
        policy_version: Option<String>,
        legal_hold: Option<bool>,
    },
}
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HmsWire {
    enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    region: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    policy: Option<HmsPolicy>,
    #[serde(skip_serializing_if = "Option::is_none")]
    retention_days: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    policy_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    legal_hold: Option<bool>,
}
impl Serialize for HmsConfiguration {
    fn serialize<S: serde::Serializer>(
        &self,
        serializer: S,
    ) -> std::result::Result<S::Ok, S::Error> {
        let wire = match self {
            Self::Disabled => HmsWire {
                enabled: false,
                region: None,
                policy: None,
                retention_days: None,
                policy_version: None,
                legal_hold: None,
            },
            Self::Enabled {
                region,
                policy,
                retention_days,
                policy_version,
                legal_hold,
            } => HmsWire {
                enabled: true,
                region: Some(region.clone()),
                policy: Some(policy.clone()),
                retention_days: *retention_days,
                policy_version: policy_version.clone(),
                legal_hold: *legal_hold,
            },
        };
        wire.serialize(serializer)
    }
}
impl<'de> Deserialize<'de> for HmsConfiguration {
    fn deserialize<D: serde::Deserializer<'de>>(
        deserializer: D,
    ) -> std::result::Result<Self, D::Error> {
        let wire = HmsWire::deserialize(deserializer)?;
        if !wire.enabled {
            return Ok(Self::Disabled);
        }
        Ok(Self::Enabled {
            region: wire
                .region
                .ok_or_else(|| serde::de::Error::missing_field("region"))?,
            policy: wire
                .policy
                .ok_or_else(|| serde::de::Error::missing_field("policy"))?,
            retention_days: wire.retention_days,
            policy_version: wire.policy_version,
            legal_hold: wire.legal_hold,
        })
    }
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionConfigurationOverrides {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub observation: Option<ObservationConfigurationPatch>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub history_sync: Option<HistorySyncPolicyPatch>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hms: Option<HmsConfiguration>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectiveConnectionConfiguration {
    pub observation: ObservationConfiguration,
    pub history_sync: HistorySyncPolicy,
    pub hms: HmsConfiguration,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum ConfigurationSource {
    Platform,
    Team,
    Project,
    Connection,
    Consent,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ConfigurationSources {
    #[serde(
        rename = "historySync.delivery",
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "crate::campaign_contracts::optional_nonnull"
    )]
    pub history_sync_delivery: Option<HistorySyncDeliverySource>,
    #[serde(rename = "historySync.mode")]
    pub history_sync_mode: ConfigurationSource,
    #[serde(rename = "historySync.requestFull")]
    pub history_sync_request_full: ConfigurationSource,
    pub hms: ConfigurationSource,
    #[serde(rename = "observation.presenceMode")]
    pub presence_mode: ConfigurationSource,
    #[serde(rename = "observation.typingMode")]
    pub typing_mode: ConfigurationSource,
    #[serde(rename = "observation.labelMode")]
    pub label_mode: ConfigurationSource,
    #[serde(rename = "observation.quickReplyMode")]
    pub quick_reply_mode: ConfigurationSource,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ConfigurationRevisions {
    pub team: u64,
    pub project: u64,
    pub connection: u64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigurationApplication {
    pub desired_generation: u64,
    pub applied_generation: u64,
    pub status: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionConfigurationView {
    pub effective: EffectiveConnectionConfiguration,
    pub overrides: ConnectionConfigurationOverrides,
    pub sources: ConfigurationSources,
    pub requested_history: HistorySyncPolicy,
    pub history_consent: Option<String>,
    pub revisions: ConfigurationRevisions,
    pub application: Option<ConfigurationApplication>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[non_exhaustive]
pub enum ConnectionConfigurationReset {
    #[serde(rename = "historySync.delivery")]
    HistorySyncDelivery,
    #[serde(rename = "historySync")]
    HistorySync,
    #[serde(rename = "historySync.mode")]
    HistorySyncMode,
    #[serde(rename = "historySync.requestFull")]
    HistorySyncRequestFull,
    #[serde(rename = "hms")]
    Hms,
    #[serde(rename = "observation")]
    Observation,
    #[serde(rename = "observation.presenceMode")]
    PresenceMode,
    #[serde(rename = "observation.typingMode")]
    TypingMode,
    #[serde(rename = "observation.labelMode")]
    LabelMode,
    #[serde(rename = "observation.quickReplyMode")]
    QuickReplyMode,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct ConnectionConfigurationPatch {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub set: Option<ConnectionConfigurationOverrides>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reset: Option<Vec<ConnectionConfigurationReset>>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct UpdateConnectionRequest {
    pub configuration: ConnectionConfigurationPatch,
    pub revision: u64,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct TestingProfile {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
}
pub use crate::business_account_modes::TestingPrimaryPlatform;
/// Account type of a Test connection. Shares the Business account-mode enum.
pub type TestingAccountType = crate::business_account_modes::WhatsAppAccountType;
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingConfiguration {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile: Option<TestingProfile>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub account_type: Option<crate::business_account_modes::WhatsAppAccountType>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub primary_platform: Option<crate::business_account_modes::TestingPrimaryPlatform>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reply_behavior: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub failure_scenario: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub history_fixture_id: Option<String>,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct QuickLinkTestingConfiguration {
    /// How the test Connection reaches WhatsApp. `Hybrid` needs the `Pro` tier.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub method: Option<crate::testing::TestingMethod>,
    /// Defaults to `Standard`. Test Connections use no credits.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tier: Option<crate::platform_connections::ConnectionTier>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub country: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub configuration: Option<TestingConfiguration>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub editable: Option<Vec<String>>,
}
impl ConnectionConfigurationPatch {
    pub(crate) fn options(&self, mut options: crate::RequestOptions) -> crate::RequestOptions {
        let intent = self
            .set
            .as_ref()
            .and_then(|s| s.history_sync.as_ref())
            .is_some_and(|s| s.delivery.is_some())
            || self.reset.as_ref().is_some_and(|s| {
                s.iter()
                    .any(|r| matches!(r, ConnectionConfigurationReset::HistorySyncDelivery))
            });
        if intent && options.api_version.is_none() {
            options.api_version = Some(crate::direct_media::CUSTOMER_OWNED_API_VERSION.into());
        }
        options
    }
}
