//! Account modes of Test Connections and the encryption state of contacts.
pub use crate::webhook_payloads::WhatsAppAccountType;
use crate::Result;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum TestingPrimaryPlatform {
    Android,
    Ios,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum ContactEncryption {
    EndToEnd,
    Hybrid,
    NotEndToEnd,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingAccountModeRequest {
    pub account_type: WhatsAppAccountType,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub primary_platform: Option<TestingPrimaryPlatform>,
}
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingAccountMode {
    pub connection: String,
    pub account_type: WhatsAppAccountType,
    #[serde(deserialize_with = "crate::campaign_contracts::required_nullable")]
    pub primary_platform: Option<TestingPrimaryPlatform>,
    pub changed: bool,
    pub unlinked_devices: Vec<i64>,
}
pub(crate) fn validate(
    account: Option<&WhatsAppAccountType>,
    platform: Option<&TestingPrimaryPlatform>,
) -> Result<()> {
    if matches!(account, Some(WhatsAppAccountType::MetaCloud)) && platform.is_some() {
        return Err(crate::transport::configuration("primaryPlatform"));
    }
    Ok(())
}
