use crate::{
    models::*,
    transport::{encode, DownloadStream, HttpTransport},
    usernames::validate_conversation,
    ApiResponse, ClientOptions, Credential, RequestOptions, Result,
};
use reqwest::Method;

#[derive(Clone)]
pub struct MessagingClient {
    pub(crate) http: HttpTransport,
}
impl MessagingClient {
    pub fn passkeys(&self) -> crate::passkeys::Passkeys<'_> {
        crate::passkeys::Passkeys(&self.http)
    }

    pub fn new(credential: Credential, options: ClientOptions) -> Result<Self> {
        Ok(Self {
            http: HttpTransport::new(credential, options)?,
        })
    }
    pub fn campaigns(&self) -> crate::campaigns::MessagingCampaigns<'_> {
        crate::campaigns::MessagingCampaigns(&self.http)
    }
    pub fn business(&self) -> crate::business::Business<'_> {
        crate::business::Business(&self.http)
    }
    pub fn cloud_catalogs(&self) -> crate::cloud_graph::CloudCatalogs<'_> {
        crate::cloud_graph::CloudCatalogs(&self.http)
    }
    pub fn cloud_marketing(&self) -> crate::cloud_graph::CloudMarketing<'_> {
        crate::cloud_graph::CloudMarketing(&self.http)
    }
    pub fn flow_encryption(&self) -> crate::cloud_graph::FlowEncryption<'_> {
        crate::cloud_graph::FlowEncryption(&self.http)
    }
    pub fn catalogs(&self) -> crate::official_api::Catalogs<'_> {
        crate::official_api::Catalogs(&self.http)
    }
    pub fn official_groups(&self) -> crate::official_groups::OfficialGroups<'_> {
        crate::official_groups::OfficialGroups(&self.http)
    }
    pub fn templates(&self) -> crate::templates::Templates<'_> {
        crate::templates::Templates(&self.http)
    }
    pub fn cloud_templates(&self) -> crate::templates::CloudTemplates<'_> {
        crate::templates::CloudTemplates(&self.http)
    }
    pub fn cloud_onboarding(&self) -> crate::onboarding::CloudOnboarding<'_> {
        crate::onboarding::CloudOnboarding(&self.http)
    }
    pub fn testing(&self) -> crate::testing::Testing<'_> {
        crate::testing::Testing(&self.http)
    }
    pub fn observation_policies(&self) -> crate::observation::ObservationPolicies<'_> {
        crate::observation::ObservationPolicies(&self.http)
    }
    pub fn ban_safe(&self) -> crate::policies::MessagingBanSafe<'_> {
        crate::policies::MessagingBanSafe(&self.http)
    }
    pub fn connections(&self) -> Connections<'_> {
        Connections(&self.http)
    }
    pub fn channels(&self) -> crate::channels::Channels<'_> {
        crate::channels::Channels(&self.http)
    }
    pub fn groups(&self) -> crate::groups::Groups<'_> {
        crate::groups::Groups(&self.http)
    }
    pub fn chats(&self) -> crate::history::Chats<'_> {
        crate::history::Chats(&self.http)
    }
    pub fn messages(&self) -> Messages<'_> {
        Messages(&self.http)
    }
    pub fn stickers(&self) -> crate::stickers::Stickers<'_> {
        crate::stickers::Stickers(&self.http)
    }
    pub fn quick_links(&self) -> QuickLinks<'_> {
        QuickLinks(&self.http)
    }
    pub fn webhooks(&self) -> Webhooks<'_> {
        Webhooks(&self.http)
    }
    pub fn whatsapp_media(&self) -> crate::direct_media::WhatsAppMediaResource<'_> {
        crate::direct_media::WhatsAppMediaResource(&self.http)
    }
    pub fn history_sync(&self) -> crate::direct_media::HistorySyncResource<'_> {
        crate::direct_media::HistorySyncResource(&self.http)
    }
    pub fn media(&self) -> Media<'_> {
        Media(&self.http)
    }
    pub fn contacts(&self) -> crate::account::Contacts<'_> {
        crate::account::Contacts(&self.http)
    }
    pub fn profile(&self) -> crate::account::Profile<'_> {
        crate::account::Profile(&self.http)
    }
    pub fn privacy(&self) -> crate::account::Privacy<'_> {
        crate::account::Privacy(&self.http)
    }
    pub fn presence(&self) -> crate::account::Presence<'_> {
        crate::account::Presence(&self.http)
    }
    pub fn identities(&self) -> crate::account::Identities<'_> {
        crate::account::Identities(&self.http)
    }
    pub fn users(&self) -> crate::account::Users<'_> {
        crate::account::Users(&self.http)
    }
    pub fn labels(&self) -> crate::account::Labels<'_> {
        crate::account::Labels(&self.http)
    }
    pub fn quick_replies(&self) -> crate::account::QuickReplies<'_> {
        crate::account::QuickReplies(&self.http)
    }
    pub fn calls(&self) -> crate::calls::Calls<'_> {
        crate::calls::Calls::new(&self.http)
    }
    pub fn voip(&self) -> crate::voip::Voip<'_> {
        crate::voip::Voip(&self.http)
    }
    pub fn hybrid_link(&self) -> crate::connections::HybridLink<'_> {
        crate::connections::HybridLink(&self.http)
    }
    pub fn client_tokens(&self) -> crate::connections::ClientTokens<'_> {
        crate::connections::ClientTokens(&self.http)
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
    /// Call a route this SDK does not have a method for. For a route newer than
    /// this SDK, set `RequestOptions::service`.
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
pub struct Connections<'a>(pub(crate) &'a HttpTransport);
impl Connections<'_> {
    pub async fn update(
        &self,
        connection: &str,
        body: &crate::configuration::UpdateConnectionRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Connection>>> {
        let options = body.configuration.options(options);
        self.0.server()?;
        self.0
            .request(
                Method::PUT,
                &connection_path(connection),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn list(
        &self,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Vec<PlatformConnection>>>> {
        self.0.server()?;
        self.0.get("/platform/connections", options).await
    }
    pub async fn retrieve(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Connection>>> {
        self.0.server()?;
        self.0.get(&connection_path(connection), options).await
    }
    pub async fn delete(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<ConnectionRemoveResult>>> {
        self.0.server()?;
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &connection_path(connection),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn start(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<ConnectionStartResult>>> {
        self.0.server()?;
        self.0
            .request::<_, ()>(
                Method::POST,
                &format!("{}/start", connection_path(connection)),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn stop(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<ConnectionStopResult>>> {
        self.0.server()?;
        self.0
            .request::<_, ()>(
                Method::POST,
                &format!("{}/stop", connection_path(connection)),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn restart(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<OperationAccepted>> {
        self.0.server()?;
        self.0
            .request::<_, ()>(
                Method::POST,
                &format!("{}/restart", connection_path(connection)),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn logout(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<OperationAccepted>> {
        self.0.server()?;
        self.0
            .request::<_, ()>(
                Method::POST,
                &format!("{}/logout", connection_path(connection)),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn account(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<WhatsAppAccount>>> {
        self.0.server()?;
        self.0
            .get(&format!("{}/me", connection_path(connection)), options)
            .await
    }
    pub async fn qr(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<QrCode>>> {
        self.0
            .request::<_, ()>(
                Method::GET,
                &format!("/messaging/{}/pair/qr", encode(connection)),
                &[("format", "json".into())],
                None,
                options,
            )
            .await
    }
    pub async fn request_pairing_code(
        &self,
        connection: &str,
        body: &PairCodeRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<PairCode>>> {
        self.0
            .request(
                Method::POST,
                &format!("/messaging/{}/pair/code", encode(connection)),
                &[],
                Some(body),
                options,
            )
            .await
    }
}
fn connection_path(connection: &str) -> String {
    format!("/platform/connections/{}", encode(connection))
}

pub struct Messages<'a>(&'a HttpTransport);
impl Messages<'_> {
    pub async fn send(
        &self,
        connection: &str,
        body: &SendMessageRequest,
        mut options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<MessageResponse>>> {
        body.content.validate_interactive()?;
        validate_conversation(&body.conversation)?;
        if let Some((descriptor, kind)) = body.content.descriptor_kind() {
            descriptor.validate(kind)?;
            if options.api_version.is_none() {
                options.api_version = Some(crate::direct_media::CUSTOMER_OWNED_API_VERSION.into());
            }
        }
        match &body.content {
            MessageContent::OrderDetails { order_details } => {
                let payment = &order_details.payment_settings;
                if payment.pix_dynamic_code.is_none()
                    && payment.payment_link.is_none()
                    && payment.boleto.is_none()
                {
                    return Err(crate::transport::configuration(
                        "content.orderDetails.paymentSettings",
                    ));
                }
                if order_details.order.is_none() && order_details.header_image_url.is_some() {
                    return Err(crate::transport::configuration(
                        "content.orderDetails.headerImageUrl",
                    ));
                }
            }
            MessageContent::OrderStatus { order_status }
                if order_status.order.is_none() && order_status.payment.is_none() =>
            {
                return Err(crate::transport::configuration("content.orderStatus"));
            }
            _ => {}
        }
        self.0
            .request(
                Method::POST,
                &message_path(connection, "send"),
                &[],
                Some(body),
                options.idempotent(),
            )
            .await
    }
    pub async fn mark_seen(
        &self,
        connection: &str,
        body: &SeenRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<StatusResult>>> {
        validate_conversation(&body.conversation)?;
        self.0
            .request(
                Method::POST,
                &message_path(connection, "seen"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn set_typing(
        &self,
        connection: &str,
        body: &TypingRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<StatusResult>>> {
        validate_conversation(&body.conversation)?;
        self.0
            .request(
                Method::POST,
                &message_path(connection, "typing"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn react(
        &self,
        connection: &str,
        body: &ReactRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<MessageReceipt>>> {
        validate_conversation(&body.conversation)?;
        self.0
            .request(
                Method::POST,
                &message_path(connection, "react"),
                &[],
                Some(body),
                options.idempotent(),
            )
            .await
    }
    pub async fn star(
        &self,
        connection: &str,
        body: &StarRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<StatusResult>>> {
        validate_conversation(&body.conversation)?;
        self.0
            .request(
                Method::POST,
                &message_path(connection, "star"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn operation_status(
        &self,
        connection: &str,
        operation_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<MessageOperation>>> {
        self.0.server()?;
        self.0
            .get(
                &format!(
                    "/messaging/{}/operations/{}",
                    encode(connection),
                    encode(operation_id)
                ),
                options,
            )
            .await
    }
}
fn message_path(connection: &str, action: &str) -> String {
    format!("/messaging/{}/messages/{action}", encode(connection))
}

pub struct QuickLinks<'a>(&'a HttpTransport);
impl QuickLinks<'_> {
    pub async fn create(
        &self,
        body: &CreateQuickLinkRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<QuickLink>>> {
        self.0.server()?;
        if let Some(testing) = body
            .configuration
            .as_ref()
            .and_then(|c| c.testing.as_ref())
            .and_then(|t| t.configuration.as_ref())
        {
            crate::business_account_modes::validate(
                testing.account_type.as_ref(),
                testing.primary_platform.as_ref(),
            )?;
        }
        let supplementary = matches!(body.purpose, Some(CreateQuickLinkPurpose::AddMethod));
        if supplementary {
            if body.connection.as_ref().is_none_or(|s| s.is_empty())
                || body.add_method.is_none()
                || body.customer_id.is_some()
                || body.external_id.is_some()
                || body.billing_controls.is_some()
                || body.signal_mode.is_some()
                || matches!(body.connection_goal, Some(ConnectionGoal::Single))
            {
                return Err(crate::transport::configuration("supplementaryQuickLink"));
            }
        } else if body.connection.is_some() || body.add_method.is_some() {
            return Err(crate::transport::configuration("initialQuickLink"));
        }
        let new_intent = body.signal_mode.is_some()
            || body
                .configuration
                .as_ref()
                .and_then(|c| c.history_sync.as_ref())
                .is_some_and(|h| h.delivery.is_some());
        let mut options = options;
        if new_intent && options.api_version.is_none() {
            options.api_version = Some(crate::direct_media::CUSTOMER_OWNED_API_VERSION.into());
        }
        if let Some(controls) = &body.billing_controls {
            if controls.priority > 1_000_000
                || controls.limit_credits.is_some_and(|v| {
                    !v.is_finite()
                        || !(0.0..=1_000_000.0).contains(&v)
                        || (v * 1_000_000.0).fract() != 0.0
                })
                || matches!(body.purpose, Some(CreateQuickLinkPurpose::AddMethod))
                || body
                    .configuration
                    .as_ref()
                    .is_some_and(|configuration| configuration.testing.is_some())
            {
                return Err(crate::transport::configuration("billingControls"));
            }
        }
        self.0
            .request(
                Method::POST,
                "/platform/quicklinks",
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn retrieve(
        &self,
        id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<QuickLinkStatus>>> {
        self.0.server()?;
        self.0
            .get(&format!("/platform/quicklinks/{}", encode(id)), options)
            .await
    }
    pub async fn cancel(
        &self,
        id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0.server()?;
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &format!("/platform/quicklinks/{}", encode(id)),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn availability(
        &self,
        project_id: &str,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<HybridQuickLinkAvailability>>> {
        self.0.server()?;
        self.0
            .request::<_, ()>(
                Method::GET,
                "/platform/quicklinks/availability",
                &[
                    ("projectId", project_id.into()),
                    ("connection", connection.into()),
                ],
                None,
                options,
            )
            .await
    }
}
pub struct Webhooks<'a>(&'a HttpTransport);
impl Webhooks<'_> {
    pub async fn list(
        &self,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Vec<Webhook>>>> {
        self.0.get("/messaging/webhooks", options).await
    }
    pub async fn create(
        &self,
        body: &CreateWebhookRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Webhook>>> {
        self.0
            .request(
                Method::POST,
                "/messaging/webhooks",
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn retrieve(
        &self,
        id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Webhook>>> {
        self.0
            .get(&format!("/messaging/webhooks/{}", encode(id)), options)
            .await
    }
    pub async fn update(
        &self,
        id: &str,
        body: &UpdateWebhookRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Webhook>>> {
        self.0
            .request(
                Method::PUT,
                &format!("/messaging/webhooks/{}", encode(id)),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn delete(
        &self,
        id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &format!("/messaging/webhooks/{}", encode(id)),
                &[],
                None,
                options,
            )
            .await
    }
}
pub struct Media<'a>(&'a HttpTransport);
impl Media<'_> {
    pub async fn retrieve(
        &self,
        media_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<MessagingMediaInfo>>> {
        self.0
            .get(
                &format!("/messaging/media/{}/info", encode(media_id)),
                options,
            )
            .await
    }
    pub async fn persist(
        &self,
        media_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request::<_, ()>(
                Method::POST,
                &format!("/messaging/media/{}/download-and-save", encode(media_id)),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn download_url(
        &self,
        media_id: &str,
        options: RequestOptions,
    ) -> Result<crate::transport::DownloadLocation> {
        self.0
            .download_location(&format!("/messaging/media/{}", encode(media_id)), options)
            .await
    }
    pub async fn download_from_whatsapp(
        &self,
        descriptor: &crate::media::MediaDescriptor,
        options: crate::media::MediaDownloadOptions,
    ) -> Result<crate::media::MediaDownload> {
        crate::media::download(descriptor, options).await
    }
    pub async fn download_from_whatsapp_stream(
        &self,
        input: &crate::media::WhatsAppMediaInput,
        options: crate::media::MediaDownloadOptions,
    ) -> Result<crate::media::MediaDownloadStream> {
        crate::media::download_stream_input(input, options).await
    }
    pub async fn download_from_whatsapp_message(
        &self,
        message: &crate::media::WhatsAppMediaMessage,
        options: crate::media::MediaDownloadOptions,
    ) -> Result<crate::media::MediaDownload> {
        crate::media::download(&message.descriptor()?, options).await
    }
    pub async fn download_stream(
        &self,
        media_id: &str,
        options: RequestOptions,
    ) -> Result<DownloadStream> {
        self.0
            .download(&format!("/messaging/media/{}", encode(media_id)), options)
            .await
    }
    pub async fn download(
        &self,
        media_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<Vec<u8>>> {
        use futures_util::StreamExt;
        let mut download = self.download_stream(media_id, options).await?;
        let mut bytes = Vec::new();
        while let Some(chunk) = download.body.next().await {
            bytes.extend_from_slice(&chunk?);
        }
        Ok(ApiResponse {
            data: bytes,
            metadata: download.metadata,
        })
    }
}
