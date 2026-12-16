//! Team suppression, media upload metadata and connection ban evidence.
use crate::{
    models::DataEnvelope,
    transport::{encode, HttpTransport},
    ApiResponse, RequestOptions, Result,
};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
/// An open JSON object for team resources without a fixed shape.
pub type PlatformPayload = BTreeMap<String, serde_json::Value>;
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptOutSettings {
    pub enabled: bool,
    pub opt_out_keywords: Vec<String>,
    pub opt_in_keywords: Vec<String>,
    pub updated_at: Option<u64>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateOptOutSettingsRequest {
    pub enabled: bool,
    pub opt_out_keywords: Vec<String>,
    pub opt_in_keywords: Vec<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
#[non_exhaustive]
pub enum ConnectionBanStatus {
    Active,
    Lifted,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionBan {
    pub id: String,
    pub connection_name: String,
    pub ban_code: Option<u32>,
    pub ban_reason: Option<String>,
    pub ban_expires_at: Option<u64>,
    pub occurred_at: u64,
    pub status: ConnectionBanStatus,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct CreateOptOutRequest {
    /// Phone number in international format.
    pub phone: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct CreateOptOutsRequest {
    /// At most 1,000 phone numbers.
    pub phones: Vec<String>,
}
pub struct OptOuts<'a>(pub(crate) &'a HttpTransport);
pub struct PlatformMedia<'a>(pub(crate) &'a HttpTransport);
pub struct ConnectionBans<'a>(pub(crate) &'a HttpTransport);
impl OptOuts<'_> {
    /// Every opted-out phone number in the team, newest first.
    pub async fn list(
        &self,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Vec<PlatformPayload>>>> {
        self.0.get("/platform/optouts", options).await
    }
    pub async fn create(
        &self,
        body: &CreateOptOutRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<PlatformPayload>>> {
        self.0
            .request(Method::POST, "/platform/optouts", &[], Some(body), options)
            .await
    }
    pub async fn create_batch(
        &self,
        body: &CreateOptOutsRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<PlatformPayload>>> {
        self.0
            .request(
                Method::POST,
                "/platform/optouts/batch",
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn delete(
        &self,
        phone: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<PlatformPayload>>> {
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &format!("/platform/optouts/{}", encode(phone)),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn get_settings(
        &self,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<OptOutSettings>>> {
        self.0.get("/platform/optouts/settings", options).await
    }
    pub async fn update_settings(
        &self,
        body: &UpdateOptOutSettingsRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<OptOutSettings>>> {
        self.0
            .request(
                Method::PUT,
                "/platform/optouts/settings",
                &[],
                Some(body),
                options,
            )
            .await
    }
}
impl PlatformMedia<'_> {
    /// Returns a URL to download the stored file.
    pub async fn retrieve(
        &self,
        id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<String>>> {
        self.0
            .get(&format!("/platform/media/{}", encode(id)), options)
            .await
    }
    pub async fn delete(
        &self,
        id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<PlatformPayload>>> {
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &format!("/platform/media/{}", encode(id)),
                &[],
                None,
                options,
            )
            .await
    }
    /// Returns the URL to upload a file to.
    pub async fn create_upload(
        &self,
        body: Option<&PlatformPayload>,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<String>>> {
        self.0
            .request(Method::POST, "/platform/media/uploads", &[], body, options)
            .await
    }
}
impl ConnectionBans<'_> {
    pub async fn list(
        &self,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Vec<ConnectionBan>>>> {
        self.0.get("/platform/bans", options).await
    }
    pub async fn list_active(
        &self,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Vec<ConnectionBan>>>> {
        self.0.get("/platform/bans/active", options).await
    }
}
