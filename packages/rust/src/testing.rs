//! Controls for Test Connections. Every call names the project and one of its Test
//! Connections. A real Connection returns `resource_not_found`.
use crate::{
    business_account_modes::{validate, TestingAccountMode, TestingAccountModeRequest},
    transport::{encode, HttpTransport},
    ApiResponse, Error, ErrorKind, RequestOptions, Result,
};
use reqwest::Method;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingHistoryMessage {
    pub id: String,
    pub sender_phone: String,
    pub text: String,
    pub timestamp: u64,
    pub from_me: bool,
}
#[derive(Clone, Debug, Serialize)]
pub struct CreateHistoryFixtureRequest {
    pub messages: Vec<TestingHistoryMessage>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryFixtureCreated {
    pub fixture_id: String,
}
macro_rules! wire_enum{($name:ident{$($variant:ident=$wire:literal),*$(,)?})=>{#[derive(Clone,Debug,PartialEq,Eq,Deserialize,Serialize)]#[non_exhaustive] pub enum $name {$(#[serde(rename=$wire)]$variant,)+ #[doc="A value newer than this SDK."] #[serde(untagged)] Unrecognized(String)}}}
wire_enum!(TestEventFixture{MessageReceived="message.received",MessageAck="message.ack",MessageFailed="message.failed",CallReceived="call.received",CallMissed="call.missed",CallEnded="call.ended",ConnectionStatus="connection.status",ConnectionRestrictionUpdated="connection.restriction_updated",TemplateStatus="template.status"});
wire_enum!(TestMediaType{Image="image",Video="video",Audio="audio",Document="document",Sticker="sticker"});
wire_enum!(TestAckStatus{Delivered="delivered",Read="read",Played="played",Error="error"});
wire_enum!(TestFailureReason{InvalidRecipient="invalid_recipient",ConnectionNotConnected="connection_not_connected",AckTimeout="ack_timeout",SendFailed="send_failed",BlockedBySafety="blocked_by_safety"});
wire_enum!(TestCallEndReason{UserHangup="user_hangup",Timeout="timeout",LostConnection="lost_connection",Rejected="rejected",CallRestricted="call_restricted"});
wire_enum!(TestConnectionStatus{Connecting="CONNECTING",Connected="CONNECTED",Disconnected="DISCONNECTED"});
wire_enum!(TestStatusReason{ScanQr="SCAN_QR",AutoReconnect="AUTO_RECONNECT",Failed="FAILED",ManualStop="MANUAL_STOP",QrTimeout="QR_TIMEOUT",LoggedOut="LOGGED_OUT",TemporaryBan="TEMPORARY_BAN",StreamError="STREAM_ERROR"});
wire_enum!(TestTemplateStatus{Approved="APPROVED",Rejected="REJECTED"});
wire_enum!(TestDelivery{Generated="generated",Simulated="simulated"});
wire_enum!(TestEventSource{Test="test",Runtime="runtime"});
wire_enum!(TestOverrideField{Text="text",From="from",PushName="pushName",MediaType="mediaType",Caption="caption",AckStatus="ackStatus",MessageId="messageId",FailureReason="failureReason",Video="video",DurationSeconds="durationSeconds",CallEndReason="callEndReason",RestrictionActive="restrictionActive",Status="status",StatusReason="statusReason",TemplateName="templateName",TemplateStatus="templateStatus",Reason="reason"});
macro_rules! overrides{($($field:ident:$ty:ty),*$(,)?)=>{#[derive(Clone,Debug,Default,Serialize,Deserialize)]#[serde(rename_all="camelCase")]pub struct TestEventOverrides{$(#[serde(skip_serializing_if="Option::is_none")]pub $field:Option<$ty>),*}}}
overrides!(text:String,from:String,push_name:String,media_type:TestMediaType,caption:String,ack_status:TestAckStatus,message_id:String,failure_reason:TestFailureReason,video:bool,duration_seconds:f64,call_end_reason:TestCallEndReason,restriction_active:bool,status:TestConnectionStatus,status_reason:TestStatusReason,template_name:String,template_status:TestTemplateStatus,reason:String);
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TriggerTestEventRequest {
    pub event: TestEventFixture,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub overrides: Option<TestEventOverrides>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from_connection: Option<String>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TriggerTestEventResponse {
    pub event: TestEventFixture,
    pub connection: String,
    pub delivery: TestDelivery,
    pub event_id: Option<String>,
    pub source: TestEventSource,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct TestEventFixtureInfo {
    pub name: TestEventFixture,
    pub description: String,
    pub overrides: Vec<TestOverrideField>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct TestEventFixtures {
    pub fixtures: Vec<TestEventFixtureInfo>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingPhoneDevice {
    pub device_id: u8,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct TestingPhone {
    pub connection: String,
    pub phone: String,
    pub online: bool,
    pub devices: Vec<TestingPhoneDevice>,
}
#[derive(Clone, Debug, Serialize)]
pub struct SendTestingPhoneMessageRequest {
    pub to: String,
    pub text: String,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SendTestingPhoneMessageResponse {
    pub connection: String,
    pub to: String,
    pub message_id: Option<String>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnlinkTestingPhoneDeviceResponse {
    pub connection: String,
    pub device_id: u8,
    pub unlinked: bool,
}
fn testing_response<T>(
    response: ApiResponse<T>,
    status: u16,
    valid: bool,
) -> Result<ApiResponse<T>> {
    if response.metadata.status != status || !valid {
        return Err(Error::local(
            ErrorKind::Server,
            "Invalid testing-phone response",
            "invalid_response",
        )
        .with_metadata(response.metadata));
    }
    Ok(response)
}
wire_enum!(TestingMethod{LinkedDevice="linked_device",CloudApi="cloud_api",Hybrid="hybrid"});
wire_enum!(TestingTier{Standard="standard",Pro="pro"});
wire_enum!(TestingAction{PhoneRead="phone.read",PhoneSend="phone.send",PhoneUnlink="phone.unlink",PhoneAccountMode="phone.account_mode",CloudRead="cloud.read",CloudInbound="cloud.inbound",CloudMessagesRead="cloud.messages.read",CloudOutboundRead="cloud.outbound.read",CloudStatus="cloud.status",CloudOverride="cloud.override",EventsTrigger="events.trigger",HistoryFixture="history.fixture"});
wire_enum!(TestingCloudHandler{LinkedDevice="linked_device",CloudApi="cloud_api"});
wire_enum!(TestingCloudOutcome{Hold="hold",Fail="fail"});
wire_enum!(TestingCloudOutboundStatus{Sent="sent",Held="held",Delivered="delivered",Read="read",Failed="failed"});
wire_enum!(TestingCloudInboundStatus{Pending="pending",Received="received",Read="read",Failed="failed"});
wire_enum!(TestingCloudStatus{Delivered="delivered",Read="read",Failed="failed"});
/// A Test Connection's method, tier and the Testing calls it accepts.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct TestingConnection {
    pub connection: String,
    pub method: TestingMethod,
    pub tier: TestingTier,
    pub actions: Vec<TestingAction>,
}
/// A Meta error code a Test Connection can return: 131026, 131047, 131049, 131051 or 130472.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub struct TestingCloudError {
    pub code: u32,
    /// Present on failed messages. Leave it empty in requests.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
}
impl TestingCloudError {
    pub fn code(code: u32) -> Self {
        Self { code, title: None }
    }
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingCloudDeliveryOverride {
    pub override_id: String,
    pub to: String,
    pub outcome: TestingCloudOutcome,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<TestingCloudError>,
    pub expires_at: String,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingCloudOutboundMessage {
    pub message_id: String,
    pub to: String,
    #[serde(rename = "type")]
    pub message_type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    pub status: TestingCloudOutboundStatus,
    pub handled_by: TestingCloudHandler,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub override_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<TestingCloudError>,
    pub created_at: String,
    pub updated_at: String,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingCloudInboundMessage {
    pub message_id: String,
    pub from: String,
    #[serde(rename = "type")]
    pub message_type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    pub status: TestingCloudInboundStatus,
    pub handled_by: TestingCloudHandler,
    pub created_at: String,
    pub updated_at: String,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(tag = "direction", rename_all = "lowercase")]
#[non_exhaustive]
pub enum TestingCloudMessage {
    Outbound(TestingCloudOutboundMessage),
    Inbound(TestingCloudInboundMessage),
    /// A direction newer than this SDK.
    #[serde(untagged)]
    Unrecognized(serde_json::Value),
}
/// The simulated Cloud API side of a Test Connection.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingCloud {
    pub connection: String,
    pub business_number: String,
    pub method: TestingMethod,
    pub overrides: Vec<TestingCloudDeliveryOverride>,
    pub messages: Vec<TestingCloudOutboundMessage>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub failure_codes: Option<Vec<TestingCloudError>>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingCloudPage<T> {
    pub data: Vec<T>,
    pub next_cursor: Option<String>,
}
#[derive(Clone, Debug, Default)]
pub struct TestingCloudPageParams {
    /// `next_cursor` from the previous page.
    pub after: Option<String>,
    pub limit: Option<u32>,
}
#[derive(Clone, Debug, Default)]
pub struct TestingCloudMessagesParams {
    /// Only messages with this customer, in E.164 format.
    pub customer: Option<String>,
    /// `next_cursor` from the previous page.
    pub after: Option<String>,
    pub limit: Option<u32>,
}
#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
#[non_exhaustive]
pub enum TestingCloudInboundContent {
    Text { text: String },
}
#[derive(Clone, Debug, Serialize)]
pub struct TestingCloudInboundRequest {
    /// The simulated customer, in E.164 format.
    pub from: String,
    pub message: TestingCloudInboundContent,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingCloudInbound {
    pub message_id: String,
    pub accepted_at: String,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestingCloudDeliveryOverrideRequest {
    pub to: String,
    /// `Hold` keeps messages at `sent`. `Fail` rejects them with `error`.
    pub outcome: TestingCloudOutcome,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<TestingCloudError>,
    /// 1 to 3600.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expires_in_seconds: Option<u32>,
}
#[derive(Clone, Debug, Serialize)]
pub struct TestingCloudStatusRequest {
    pub status: TestingCloudStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<TestingCloudError>,
}

fn project_path(project: &str) -> String {
    format!("/messaging/testing/projects/{}", encode(project))
}
fn connection_path(project: &str, connection: &str) -> String {
    format!(
        "{}/connections/{}",
        project_path(project),
        encode(connection)
    )
}
fn phone_path(project: &str, connection: &str) -> String {
    format!("{}/phone", connection_path(project, connection))
}
fn cloud_path(project: &str, connection: &str) -> String {
    format!("{}/cloud", connection_path(project, connection))
}
fn page_query(
    customer: &Option<String>,
    after: &Option<String>,
    limit: Option<u32>,
) -> Vec<(&'static str, String)> {
    [
        ("customer", customer.clone()),
        ("after", after.clone()),
        ("limit", limit.map(|n| n.to_string())),
    ]
    .into_iter()
    .filter_map(|(key, value)| Some((key, value?)))
    .collect()
}

pub struct Testing<'a>(pub(crate) &'a HttpTransport);
impl Testing<'_> {
    async fn call<T: serde::de::DeserializeOwned, B: Serialize + ?Sized>(
        &self,
        method: Method,
        path: &str,
        query: &[(&str, String)],
        body: Option<&B>,
        options: RequestOptions,
    ) -> Result<ApiResponse<T>> {
        self.0.server()?;
        self.0.request(method, path, query, body, options).await
    }
    /// Read a Test Connection's method, tier and the calls it accepts.
    pub async fn get_connection(
        &self,
        project_id: &str,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestingConnection>> {
        self.call(
            Method::GET,
            &connection_path(project_id, connection),
            &[],
            None::<&()>,
            options,
        )
        .await
    }
    /// Store simulated history that a Test Connection can deliver when it links.
    pub async fn create_history_fixture(
        &self,
        project_id: &str,
        body: &CreateHistoryFixtureRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<HistoryFixtureCreated>> {
        self.call(
            Method::POST,
            &format!("{}/scenarios/history-fixtures", project_path(project_id)),
            &[],
            Some(body),
            options,
        )
        .await
    }
    /// Send a named, signed test event. Set an idempotency key to make retries safe.
    pub async fn trigger_event(
        &self,
        project_id: &str,
        connection: &str,
        body: &TriggerTestEventRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<TriggerTestEventResponse>> {
        self.call(
            Method::POST,
            &format!("{}/events", connection_path(project_id, connection)),
            &[],
            Some(body),
            options,
        )
        .await
    }
    /// List test events and the overrides each one accepts.
    pub async fn list_event_fixtures(
        &self,
        project_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestEventFixtures>> {
        self.call(
            Method::GET,
            &format!("{}/scenarios/event-fixtures", project_path(project_id)),
            &[],
            None::<&()>,
            options,
        )
        .await
    }
    /// Read the simulated phone: whether it is online and its linked devices.
    pub async fn get_phone(
        &self,
        project_id: &str,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestingPhone>> {
        let path = phone_path(project_id, connection);
        let response = self
            .call(Method::GET, &path, &[], None::<&()>, options)
            .await?;
        testing_response(response, 200, true)
    }
    /// Send a text from the simulated phone to another connected Test Connection in the project.
    pub async fn send_phone_message(
        &self,
        project_id: &str,
        connection: &str,
        body: &SendTestingPhoneMessageRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SendTestingPhoneMessageResponse>> {
        let path = format!("{}/messages", phone_path(project_id, connection));
        let response = self
            .call(Method::POST, &path, &[], Some(body), options)
            .await?;
        testing_response(response, 202, true)
    }
    /// Change a Test Connection's account mode. A change unlinks every linked device.
    pub async fn set_account_mode(
        &self,
        project_id: &str,
        connection: &str,
        body: &TestingAccountModeRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestingAccountMode>> {
        crate::campaign_contract_validation::text(connection, 1, 256, "connection")?;
        validate(Some(&body.account_type), body.primary_platform.as_ref())?;
        let path = format!("{}/account-mode", phone_path(project_id, connection));
        let response = self
            .call(Method::PUT, &path, &[], Some(body), options)
            .await?;
        testing_response(response, 200, true)
    }
    /// Unlink a device, as a person would from Linked devices. `device_id` is 1 to 99.
    pub async fn unlink_phone_device(
        &self,
        project_id: &str,
        connection: &str,
        device_id: u8,
        options: RequestOptions,
    ) -> Result<ApiResponse<UnlinkTestingPhoneDeviceResponse>> {
        self.0.server()?;
        if !(1..=99).contains(&device_id) {
            return Err(Error::local(
                ErrorKind::Validation,
                "device_id must be a linked device ID from 1 to 99",
                "invalid_device_id",
            ));
        }
        let path = format!(
            "{}/devices/{device_id}/unlink",
            phone_path(project_id, connection)
        );
        let response: ApiResponse<UnlinkTestingPhoneDeviceResponse> = self
            .call(Method::POST, &path, &[], None::<&()>, options)
            .await?;
        let valid = response.data.unlinked;
        testing_response(response, 200, valid)
    }
    /// Read the simulated Cloud API: recent messages and delivery overrides.
    pub async fn get_cloud(
        &self,
        project_id: &str,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestingCloud>> {
        self.call(
            Method::GET,
            &cloud_path(project_id, connection),
            &[],
            None::<&()>,
            options,
        )
        .await
    }
    /// List messages in both directions.
    pub async fn list_cloud_messages(
        &self,
        project_id: &str,
        connection: &str,
        params: &TestingCloudMessagesParams,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestingCloudPage<TestingCloudMessage>>> {
        self.call(
            Method::GET,
            &format!("{}/messages", cloud_path(project_id, connection)),
            &page_query(&params.customer, &params.after, params.limit),
            None::<&()>,
            options,
        )
        .await
    }
    /// List messages the Test Connection sent.
    pub async fn list_cloud_outbound(
        &self,
        project_id: &str,
        connection: &str,
        params: &TestingCloudPageParams,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestingCloudPage<TestingCloudOutboundMessage>>> {
        self.call(
            Method::GET,
            &format!("{}/outbound", cloud_path(project_id, connection)),
            &page_query(&None, &params.after, params.limit),
            None::<&()>,
            options,
        )
        .await
    }
    /// Read one message the Test Connection sent.
    pub async fn get_cloud_outbound(
        &self,
        project_id: &str,
        connection: &str,
        message_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestingCloudOutboundMessage>> {
        self.call(
            Method::GET,
            &format!(
                "{}/outbound/{}",
                cloud_path(project_id, connection),
                encode(message_id)
            ),
            &[],
            None::<&()>,
            options,
        )
        .await
    }
    /// Move a message forward to `delivered` or `read`, or a held one to `failed`.
    pub async fn set_cloud_outbound_status(
        &self,
        project_id: &str,
        connection: &str,
        message_id: &str,
        body: &TestingCloudStatusRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestingCloudOutboundMessage>> {
        self.call(
            Method::POST,
            &format!(
                "{}/outbound/{}/status",
                cloud_path(project_id, connection),
                encode(message_id)
            ),
            &[],
            Some(body),
            options,
        )
        .await
    }
    /// Send a message from a simulated customer to the Test Connection.
    pub async fn send_cloud_inbound(
        &self,
        project_id: &str,
        connection: &str,
        body: &TestingCloudInboundRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestingCloudInbound>> {
        self.call(
            Method::POST,
            &format!("{}/inbound", cloud_path(project_id, connection)),
            &[],
            Some(body),
            options,
        )
        .await
    }
    /// Hold or fail future messages to one number.
    pub async fn create_cloud_delivery_override(
        &self,
        project_id: &str,
        connection: &str,
        body: &TestingCloudDeliveryOverrideRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<TestingCloudDeliveryOverride>> {
        self.call(
            Method::POST,
            &format!("{}/delivery-overrides", cloud_path(project_id, connection)),
            &[],
            Some(body),
            options,
        )
        .await
    }
    /// Remove a delivery override.
    pub async fn delete_cloud_delivery_override(
        &self,
        project_id: &str,
        connection: &str,
        override_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<()>> {
        self.call(
            Method::DELETE,
            &format!(
                "{}/delivery-overrides/{}",
                cloud_path(project_id, connection),
                encode(override_id)
            ),
            &[],
            None::<&()>,
            options,
        )
        .await
    }
}
