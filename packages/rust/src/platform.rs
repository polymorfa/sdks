use crate::{
    models::*,
    transport::{configuration, encode, HttpTransport},
    ApiResponse, ClientOptions, Credential, RequestOptions, Result,
};
use reqwest::Method;

#[derive(Clone)]
pub struct TeamClient {
    pub(crate) http: HttpTransport,
}
impl TeamClient {
    pub fn feature_terms(&self) -> crate::feature_terms::FeatureTermsResource<'_> {
        crate::feature_terms::FeatureTermsResource(&self.http)
    }
    pub fn data(&self) -> crate::data_rights::DataRightsResource<'_> {
        crate::data_rights::DataRightsResource(&self.http)
    }
    pub fn request_logs(&self) -> crate::request_logs::RequestLogs {
        crate::request_logs::RequestLogs {
            http: self.http.clone(),
            project_id: None,
        }
    }

    pub fn new(credential: Credential, options: ClientOptions) -> Result<Self> {
        if !matches!(credential, Credential::TeamApiKey(_)) {
            return Err(configuration("credential: team key required"));
        }
        Ok(Self {
            http: HttpTransport::new(credential, options)?,
        })
    }
    pub fn sip_trunks(&self) -> crate::sip::TeamSipTrunks<'_> {
        crate::sip::TeamSipTrunks(crate::sip::SipTrunks {
            http: &self.http,
            project_id: None,
        })
    }
    pub fn call_policy(&self) -> crate::call_consent::CallPolicyResource<'_> {
        crate::call_consent::CallPolicyResource(&self.http)
    }
    pub fn call_opt_outs(&self) -> crate::call_consent::CallOptOuts<'_> {
        crate::call_consent::CallOptOuts(&self.http)
    }
    pub fn customers(&self) -> crate::customers::Customers<'_> {
        crate::customers::Customers(&self.http)
    }
    pub fn audiences(&self) -> crate::audiences::Audiences<'_> {
        crate::audiences::Audiences(&self.http)
    }
    pub fn opt_outs(&self) -> crate::team_controls::OptOuts<'_> {
        crate::team_controls::OptOuts(&self.http)
    }
    pub fn media(&self) -> crate::team_controls::PlatformMedia<'_> {
        crate::team_controls::PlatformMedia(&self.http)
    }
    pub fn analytics(&self) -> crate::analytics::Analytics<'_> {
        crate::analytics::Analytics {
            http: &self.http,
            project_id: None,
        }
    }
    pub fn calls(&self) -> crate::call_records::CallRecords<'_> {
        crate::call_records::CallRecords {
            http: &self.http,
            project_id: None,
        }
    }
    pub fn voice(&self) -> crate::voice::TeamVoice<'_> {
        crate::voice::TeamVoice(&self.http)
    }
    pub fn ban_safe(&self) -> crate::bansafe::BanSafe<'_> {
        crate::bansafe::BanSafe(&self.http)
    }
    pub fn connection_bans(&self) -> crate::team_controls::ConnectionBans<'_> {
        crate::team_controls::ConnectionBans(&self.http)
    }
    pub fn campaigns(&self) -> crate::campaigns::PlatformCampaigns<'_> {
        crate::campaigns::PlatformCampaigns(&self.http)
    }
    pub fn teams(&self) -> crate::team::Teams<'_> {
        crate::team::Teams(&self.http)
    }
    pub fn members(&self) -> crate::team::Members<'_> {
        crate::team::Members(&self.http)
    }
    pub fn audit_logs(&self) -> crate::team::AuditLogs<'_> {
        crate::team::AuditLogs(&self.http)
    }
    pub fn security_incidents(&self) -> crate::team::SecurityIncidents<'_> {
        crate::team::SecurityIncidents(&self.http)
    }
    pub fn billing(&self) -> crate::billing::Billing<'_> {
        crate::billing::Billing(&self.http)
    }
    pub fn project(&self, project_id: impl Into<String>) -> Result<ProjectClient> {
        ProjectClient::from_transport(self.http.clone(), project_id.into())
    }
    pub fn connections(&self) -> crate::platform_connections::PlatformConnections<'_> {
        crate::platform_connections::PlatformConnections(&self.http)
    }
    pub fn projects(&self) -> Projects<'_> {
        Projects(&self.http)
    }
    pub fn connection_configuration(&self) -> crate::settings::ConnectionDefaults<'_> {
        crate::settings::ConnectionDefaults {
            http: &self.http,
            project_id: None,
        }
    }
    pub fn quick_link_settings(&self) -> crate::settings::QuickLinkDefaults<'_> {
        crate::settings::QuickLinkDefaults {
            http: &self.http,
            project_id: None,
        }
    }
    pub fn usage(&self) -> crate::usage::Usage<'_> {
        crate::usage::Usage {
            http: &self.http,
            project_id: None,
        }
    }
    pub fn call_retention(&self) -> crate::settings::CallRetentionResource<'_> {
        crate::settings::CallRetentionResource(&self.http)
    }
    pub fn operations(&self) -> crate::operations::Operations<'_> {
        crate::operations::Operations {
            http: &self.http,
            prefix: "/platform".into(),
        }
    }
    pub fn webhooks(&self) -> crate::developer::PlatformWebhooks<'_> {
        crate::developer::PlatformWebhooks {
            http: &self.http,
            prefix: "/platform".into(),
        }
    }
    pub fn webhook_deliveries(&self) -> crate::developer::WebhookDeliveries<'_> {
        crate::developer::WebhookDeliveries {
            http: &self.http,
            prefix: "/platform".into(),
        }
    }
    pub fn events(&self) -> Events<'_> {
        Events {
            http: &self.http,
            prefix: "/platform".into(),
            project_id: None,
        }
    }
    /// Paginate a raw request with a caller-defined response decoder.
    pub async fn raw_paginate<T, F>(
        &self,
        request: crate::raw::RawRequest,
        decode: F,
        cursor_parameter: Option<&str>,
    ) -> Result<crate::raw::RawCursorPage<T>>
    where
        F: Fn(
                &serde_json::Value,
                &crate::ResponseMetadata,
            ) -> Result<crate::raw::DecodedRawPage<T>>
            + Send
            + Sync
            + 'static,
    {
        crate::raw::RawCursorPage::load(self.http.clone(), request, decode, cursor_parameter).await
    }
    pub async fn raw<T: serde::de::DeserializeOwned>(
        &self,
        method: Method,
        path: &str,
        query: &Query,
        body: Option<&serde_json::Value>,
        options: RequestOptions,
    ) -> Result<ApiResponse<T>> {
        let pairs = query_pairs(query)?;
        self.http.request(method, path, &pairs, body, options).await
    }
}
#[derive(Clone)]
pub struct ProjectClient {
    pub(crate) http: HttpTransport,
    project_id: String,
}
impl ProjectClient {
    pub fn request_logs(&self) -> crate::request_logs::RequestLogs {
        crate::request_logs::RequestLogs {
            http: self.http.clone(),
            project_id: Some(self.project_id.clone()),
        }
    }

    pub fn new(
        credential: Credential,
        project_id: impl Into<String>,
        options: ClientOptions,
    ) -> Result<Self> {
        credential.server()?;
        Self::from_transport(HttpTransport::new(credential, options)?, project_id.into())
    }
    fn from_transport(http: HttpTransport, project_id: String) -> Result<Self> {
        if project_id.trim().is_empty() {
            return Err(configuration("project_id"));
        }
        Ok(Self { http, project_id })
    }
    pub fn sip_trunks(&self) -> crate::sip::ProjectSipTrunks<'_> {
        crate::sip::ProjectSipTrunks(crate::sip::SipTrunks {
            http: &self.http,
            project_id: Some(&self.project_id),
        })
    }
    pub fn project_id(&self) -> &str {
        &self.project_id
    }
    pub fn connection_configuration(&self) -> crate::settings::ConnectionDefaults<'_> {
        crate::settings::ConnectionDefaults {
            http: &self.http,
            project_id: Some(&self.project_id),
        }
    }
    pub fn quick_link_settings(&self) -> crate::settings::QuickLinkDefaults<'_> {
        crate::settings::QuickLinkDefaults {
            http: &self.http,
            project_id: Some(&self.project_id),
        }
    }
    pub fn usage(&self) -> crate::usage::Usage<'_> {
        crate::usage::Usage {
            http: &self.http,
            project_id: Some(&self.project_id),
        }
    }
    pub fn call_retention(&self) -> crate::settings::CallRetentionResource<'_> {
        crate::settings::CallRetentionResource(&self.http)
    }
    pub fn analytics(&self) -> crate::analytics::Analytics<'_> {
        crate::analytics::Analytics {
            http: &self.http,
            project_id: Some(&self.project_id),
        }
    }
    pub fn calls(&self) -> crate::call_records::CallRecords<'_> {
        crate::call_records::CallRecords {
            http: &self.http,
            project_id: Some(&self.project_id),
        }
    }
    pub fn voice(&self) -> crate::voice::ProjectVoice<'_> {
        crate::voice::ProjectVoice {
            http: &self.http,
            project_id: &self.project_id,
        }
    }
    pub fn flows(&self) -> crate::flows::Flows<'_> {
        crate::flows::Flows {
            http: &self.http,
            project_id: &self.project_id,
        }
    }
    pub fn functions(&self) -> crate::functions::Functions<'_> {
        crate::functions::Functions {
            http: &self.http,
            project_id: &self.project_id,
        }
    }
    pub fn operations(&self) -> crate::operations::Operations<'_> {
        crate::operations::Operations {
            http: &self.http,
            prefix: self.prefix(),
        }
    }
    pub fn webhooks(&self) -> crate::developer::PlatformWebhooks<'_> {
        crate::developer::PlatformWebhooks {
            http: &self.http,
            prefix: self.prefix(),
        }
    }
    pub fn webhook_deliveries(&self) -> crate::developer::WebhookDeliveries<'_> {
        crate::developer::WebhookDeliveries {
            http: &self.http,
            prefix: self.prefix(),
        }
    }
    pub fn project(&self, project_id: impl Into<String>) -> Result<Self> {
        let project_id = project_id.into();
        if matches!(self.http.credential, Some(Credential::ProjectToken(_)))
            && self.project_id != project_id
        {
            return Err(configuration("project_id: project token cannot be rebound"));
        }
        Self::from_transport(self.http.clone(), project_id)
    }
    pub fn events(&self) -> Events<'_> {
        Events {
            http: &self.http,
            prefix: self.prefix(),
            project_id: Some(self.project_id.clone()),
        }
    }
    pub(crate) fn prefix(&self) -> String {
        format!("/platform/projects/{}", encode(&self.project_id))
    }
    /// Paginate a raw request with a caller-defined response decoder.
    pub async fn raw_paginate<T, F>(
        &self,
        mut request: crate::raw::RawRequest,
        decode: F,
        cursor_parameter: Option<&str>,
    ) -> Result<crate::raw::RawCursorPage<T>>
    where
        F: Fn(
                &serde_json::Value,
                &crate::ResponseMetadata,
            ) -> Result<crate::raw::DecodedRawPage<T>>
            + Send
            + Sync
            + 'static,
    {
        crate::transport::validate_path(&request.path)?;
        if percent_encoding::percent_decode_str(&request.path)
            .decode_utf8_lossy()
            .starts_with("/platform/projects/")
        {
            return Err(configuration("project-relative path"));
        }
        request.path = format!("{}{}", self.prefix(), request.path);
        crate::raw::RawCursorPage::load(self.http.clone(), request, decode, cursor_parameter).await
    }
    pub async fn raw<T: serde::de::DeserializeOwned>(
        &self,
        method: Method,
        relative_path: &str,
        query: &Query,
        body: Option<&serde_json::Value>,
        options: RequestOptions,
    ) -> Result<ApiResponse<T>> {
        crate::transport::validate_path(relative_path)?;
        if percent_encoding::percent_decode_str(relative_path)
            .decode_utf8_lossy()
            .starts_with("/platform/projects/")
        {
            return Err(configuration("project-relative path"));
        }
        let pairs = query_pairs(query)?;
        self.http
            .request(
                method,
                &format!("{}{relative_path}", self.prefix()),
                &pairs,
                body,
                options,
            )
            .await
    }
}
pub struct Projects<'a>(pub(crate) &'a HttpTransport);
impl Projects<'_> {
    pub async fn list(
        &self,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Vec<ProjectWithStats>>>> {
        self.0.get("/platform/projects", options).await
    }
    pub async fn create(
        &self,
        body: &CreateProjectRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<CreatedProject>>> {
        self.0
            .request(Method::POST, "/platform/projects", &[], Some(body), options)
            .await
    }
    pub async fn delete(
        &self,
        project_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<crate::data_rights::ProjectDeletionAccepted>>> {
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &format!("/platform/projects/{}", encode(project_id)),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn request_production_enrollment(
        &self,
        project_id: &str,
        body: &ProductionEnrollmentRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<ProductionEnrollmentResult>>> {
        self.0
            .request(
                Method::POST,
                &format!("/platform/projects/{}/promote", encode(project_id)),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn approve_production_enrollment(
        &self,
        project_id: &str,
        operation_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<ProductionEnrollmentCommandResult>>> {
        self.0
            .request::<_, ()>(
                Method::POST,
                &format!(
                    "/platform/projects/{}/production-enrollments/{}/approve",
                    encode(project_id),
                    encode(operation_id)
                ),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn cancel_production_enrollment(
        &self,
        project_id: &str,
        operation_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<ProductionEnrollmentCommandResult>>> {
        self.0
            .request::<_, ()>(
                Method::POST,
                &format!(
                    "/platform/projects/{}/production-enrollments/{}/cancel",
                    encode(project_id),
                    encode(operation_id)
                ),
                &[],
                None,
                options,
            )
            .await
    }
}
pub struct Events<'a> {
    http: &'a HttpTransport,
    prefix: String,
    project_id: Option<String>,
}
impl Events<'_> {
    pub async fn retrieve(
        &self,
        id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<EventRecord>> {
        let response: ApiResponse<DataEnvelope<EventRecord>> = self
            .http
            .get(&format!("{}/events/{}", self.prefix, encode(id)), options)
            .await?;
        Ok(ApiResponse {
            data: response.data.data,
            metadata: response.metadata,
        })
    }
    pub async fn list(
        &self,
        parameters: &EventListParameters,
        options: RequestOptions,
    ) -> Result<crate::pagination::CursorPage<EventRecord>> {
        crate::pagination::CursorPage::load(
            self.http.clone(),
            format!("{}/events", self.prefix),
            parameters.query()?,
            options,
        )
        .await
    }
    pub async fn retrieve_with_payload(
        &self,
        id: &str,
        include_payload: bool,
        options: RequestOptions,
    ) -> Result<ApiResponse<EventRecord>> {
        let response: ApiResponse<DataEnvelope<EventRecord>> = self
            .http
            .request::<_, ()>(
                Method::GET,
                &format!("{}/events/{}", self.prefix, encode(id)),
                &[("includePayload", include_payload.to_string())],
                None,
                options,
            )
            .await?;
        Ok(ApiResponse {
            data: response.data.data,
            metadata: response.metadata,
        })
    }
    pub async fn replay(
        &self,
        id: &str,
        body: &ReplayEventRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<EventReplayReceipt>> {
        let response: ApiResponse<DataEnvelope<EventReplayReceipt>> = self
            .http
            .request(
                Method::POST,
                &format!("{}/events/{}/replays", self.prefix, encode(id)),
                &[],
                Some(body),
                options.idempotent(),
            )
            .await?;
        Ok(ApiResponse {
            data: response.data.data,
            metadata: response.metadata,
        })
    }
    pub fn stream(
        &self,
        mut params: crate::stream::EventStreamOptions,
    ) -> Result<crate::stream::EventStream> {
        let project_id = self
            .project_id
            .clone()
            .or(params.project_id.take())
            .ok_or_else(|| configuration("project_id"))?;
        Ok(crate::stream::EventStream::new(
            self.http.clone(),
            format!("/platform/projects/{}/events/stream", encode(&project_id)),
            params,
        ))
    }
    pub fn live_source(
        &self,
        params: crate::stream::EventStreamOptions,
    ) -> Result<crate::stream::EventStreamSource> {
        Ok(self.stream(params)?.live_source())
    }
    pub async fn acknowledge_stream(
        &self,
        stream_id: &str,
        body: &EventStreamAcknowledgement,
        options: RequestOptions,
    ) -> Result<ApiResponse<EventStreamAcknowledgementReceipt>> {
        let project_id = self
            .project_id
            .as_ref()
            .ok_or_else(|| configuration("project_id: acknowledge via the bound project view"))?;
        let response: ApiResponse<DataEnvelope<EventStreamAcknowledgementReceipt>> = self
            .http
            .request(
                Method::POST,
                &format!(
                    "/platform/projects/{}/events/stream/{}/ack",
                    encode(project_id),
                    encode(stream_id)
                ),
                &[],
                Some(body),
                options,
            )
            .await?;
        Ok(ApiResponse {
            data: response.data.data,
            metadata: response.metadata,
        })
    }
}
