//! Resolved project and Connection observation policies.
use crate::{
    configuration::{LabelObservationMode, ObservationMode},
    models::SuccessEnvelope,
    transport::{encode, HttpTransport},
    ApiResponse, RequestOptions, Result,
};
use serde::{Deserialize, Serialize};
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum ConnectionObservationMode {
    Off,
    Events,
    Cache,
    Inherit,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum ConnectionLabelObservationMode {
    Off,
    Events,
    Cache,
    Project,
    Inherit,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectObservationPolicy {
    pub project_id: String,
    pub presence_mode: ObservationMode,
    pub typing_mode: ObservationMode,
    pub label_mode: LabelObservationMode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quick_reply_mode: Option<ObservationMode>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObservationPolicyValues {
    pub presence_mode: ObservationMode,
    pub typing_mode: ObservationMode,
    pub label_mode: LabelObservationMode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quick_reply_mode: Option<ObservationMode>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObservationPolicyOverrides {
    pub presence_mode: ConnectionObservationMode,
    pub typing_mode: ConnectionObservationMode,
    pub label_mode: ConnectionLabelObservationMode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quick_reply_mode: Option<ConnectionObservationMode>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionObservationPolicy {
    pub connection_name: String,
    pub project_id: String,
    pub project: ObservationPolicyValues,
    pub r#override: ObservationPolicyOverrides,
    pub effective: ObservationPolicyValues,
}
pub struct ObservationPolicies<'a>(pub(crate) &'a HttpTransport);
impl ObservationPolicies<'_> {
    pub async fn retrieve_for_project(
        &self,
        project: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<ProjectObservationPolicy>>> {
        self.0
            .get(
                &format!("/messaging/projects/{}/observation-policy", encode(project)),
                options,
            )
            .await
    }
    pub async fn retrieve_for_connection(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<ConnectionObservationPolicy>>> {
        self.0
            .get(
                &format!("/messaging/{}/observation-policy", encode(connection)),
                options,
            )
            .await
    }
}
