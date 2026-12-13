//! Continue an issued QuickLink from your server with Meta embedded signup.
use crate::{transport::HttpTransport, ApiResponse, RequestOptions, Result};
use reqwest::Method;
use serde::{Deserialize, Serialize};
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmbeddedSignupRequest {
    pub quicklink_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<EmbeddedSignupResult>,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmbeddedSignupResult {
    pub code: String,
    pub waba_id: String,
    pub phone_number_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub coexistence: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub history_sync: Option<bool>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct EmbeddedSignupResponse {
    pub success: bool,
    pub data: EmbeddedSignupStage,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct EmbeddedSignupStage {
    pub stage: String,
}
pub struct CloudOnboarding<'a>(pub(crate) &'a HttpTransport);
impl CloudOnboarding<'_> {
    pub async fn advance(
        &self,
        body: &EmbeddedSignupRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<EmbeddedSignupResponse>> {
        self.0.server()?;
        self.0
            .request(
                Method::POST,
                "/messaging/cloud-api/embedded-signup",
                &[],
                Some(body),
                options,
            )
            .await
    }
}
