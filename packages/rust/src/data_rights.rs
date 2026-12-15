//! Team GDPR and LGPD data rights resource.
use crate::{
    models::DataEnvelope,
    transport::{encode, HttpTransport},
    ApiResponse, RequestOptions, Result,
};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDeletionAccepted {
    pub command_id: String,
    pub operation_id: String,
    pub status: String,
    pub connections_queued: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateDataExportRequest {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub locale: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateDataRightsRequest {
    pub request_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub jurisdiction: Option<String>,
    pub details: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub locale: Option<String>,
}

pub struct DataRightsResource<'a>(pub(crate) &'a HttpTransport);

impl DataRightsResource<'_> {
    pub async fn get_inventory(
        &self,
        locale: Option<&str>,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Value>>> {
        let query: Vec<(&str, String)> = locale
            .map(|value| vec![("locale", value.to_string())])
            .unwrap_or_default();
        self.0
            .request::<_, ()>(
                Method::GET,
                "/platform/data/inventory",
                &query,
                None,
                options,
            )
            .await
    }

    pub async fn list_exports(
        &self,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Value>>> {
        self.0.get("/platform/data/exports", options).await
    }

    pub async fn create_export(
        &self,
        body: &CreateDataExportRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Value>>> {
        self.0
            .request(
                Method::POST,
                "/platform/data/exports",
                &[],
                Some(body),
                options,
            )
            .await
    }

    pub async fn get_export(
        &self,
        export_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Value>>> {
        let path = format!("/platform/data/exports/{}", encode(export_id));
        self.0.get(&path, options).await
    }

    pub async fn issue_download_link(
        &self,
        export_id: &str,
        part_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Value>>> {
        let path = format!(
            "/platform/data/exports/{}/parts/{}/download-link",
            encode(export_id),
            encode(part_id)
        );
        self.0
            .request::<_, ()>(Method::POST, &path, &[], None, options)
            .await
    }

    pub async fn download_part(
        &self,
        export_id: &str,
        part_id: &str,
        token: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<Vec<u8>>> {
        let path = format!(
            "/platform/data/exports/{}/parts/{}/download",
            encode(export_id),
            encode(part_id),
        );
        let query = [("token", token.to_string())];
        let (response, metadata) = self
            .0
            .open(
                Method::GET,
                &path,
                &query,
                None,
                &options,
                "application/zip, application/octet-stream",
            )
            .await?;
        let bytes = response.bytes().await.map_err(|err| {
            crate::Error::local(
                crate::ErrorKind::Connection,
                format!("Failed to read export archive bytes: {err}"),
                "connection_error",
            )
        })?;
        Ok(ApiResponse {
            data: bytes.to_vec(),
            metadata,
        })
    }

    pub async fn list_requests(
        &self,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Value>>> {
        self.0.get("/platform/data/requests", options).await
    }

    pub async fn create_request(
        &self,
        body: &CreateDataRightsRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Value>>> {
        self.0
            .request(
                Method::POST,
                "/platform/data/requests",
                &[],
                Some(body),
                options,
            )
            .await
    }
}
