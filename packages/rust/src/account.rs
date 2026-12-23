//! Linked Devices profile, presence, contacts, privacy, labels and quick replies.
use crate::{
    models::*,
    transport::{encode, HttpTransport},
    usernames::{validate_key, validate_username, UsernameKey},
    ApiResponse, RequestOptions, Result,
};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Contact {
    pub id: String,
    pub bsuid: Option<String>,
    pub phone_number: Option<String>,
    pub username: Option<String>,
    pub name: String,
    pub push_name: String,
    pub business_name: Option<String>,
    pub profile_url: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckContactResult {
    pub exists: bool,
    pub bsuid: Option<String>,
    pub phone_number: Option<String>,
    pub id: Option<String>,
    pub username: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ContactBlocklist {
    pub hash: String,
    pub contacts: Vec<ConversationReference>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ContactProfilePicture {
    pub url: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactUserInfo {
    pub id: String,
    pub bsuid: Option<String>,
    pub status: String,
    pub picture_id: String,
    pub verified_name: String,
    pub devices: Vec<UserDevice>,
    pub phone_number: Option<String>,
    pub username: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct UserDevice {
    #[serde(flatten)]
    pub identity: ConversationReference,
    pub device: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BusinessProfileCategory {
    pub id: String,
    pub name: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BusinessProfileHours {
    pub day_of_week: String,
    pub mode: String,
    pub open_time: String,
    pub close_time: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BusinessProfile {
    #[serde(flatten)]
    pub identity: ConversationReference,
    pub address: String,
    pub email: String,
    pub description: String,
    pub websites: Vec<String>,
    pub cover_photo_id: String,
    pub categories: Vec<BusinessProfileCategory>,
    pub options: BTreeMap<String, String>,
    pub hours_time_zone: String,
    pub hours: Vec<BusinessProfileHours>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub encryption: Option<crate::business_account_modes::ContactEncryption>,
}
pub struct Contacts<'a>(pub(crate) &'a HttpTransport);
impl Contacts<'_> {
    pub async fn list(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Vec<Contact>>>> {
        self.0.get(&path(connection, "contacts"), options).await
    }
    pub async fn check(
        &self,
        connection: &str,
        phones: &[String],
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Vec<CheckContactResult>>>> {
        self.0
            .request::<_, ()>(
                Method::GET,
                &path(connection, "contacts/check"),
                &[("phone", phones.join(","))],
                None,
                options,
            )
            .await
    }
    pub async fn blocklist(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<ContactBlocklist>>> {
        self.0
            .get(&path(connection, "contacts/blocked"), options)
            .await
    }
    pub async fn retrieve(
        &self,
        connection: &str,
        contact_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Contact>>> {
        self.0
            .get(&contact_path(connection, contact_id), options)
            .await
    }
    pub async fn picture(
        &self,
        connection: &str,
        contact_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<ContactProfilePicture>>> {
        self.0
            .get(
                &format!("{}/picture", contact_path(connection, contact_id)),
                options,
            )
            .await
    }
    pub async fn info(
        &self,
        connection: &str,
        contact_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<ContactUserInfo>>> {
        self.0
            .get(
                &format!("{}/info", contact_path(connection, contact_id)),
                options,
            )
            .await
    }
    pub async fn devices(
        &self,
        connection: &str,
        contact_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Vec<UserDevice>>>> {
        self.0
            .get(
                &format!("{}/devices", contact_path(connection, contact_id)),
                options,
            )
            .await
    }
    pub async fn business_profile(
        &self,
        connection: &str,
        contact_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<BusinessProfile>>> {
        self.0
            .get(
                &format!("{}/business-profile", contact_path(connection, contact_id)),
                options,
            )
            .await
    }
    pub async fn block(
        &self,
        connection: &str,
        contact_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request::<_, ()>(
                Method::POST,
                &format!("{}/block", contact_path(connection, contact_id)),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn unblock(
        &self,
        connection: &str,
        contact_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request::<_, ()>(
                Method::POST,
                &format!("{}/unblock", contact_path(connection, contact_id)),
                &[],
                None,
                options,
            )
            .await
    }
}
fn contact_path(connection: &str, id: &str) -> String {
    path(connection, &format!("contacts/{}", encode(id)))
}
fn path(connection: &str, suffix: &str) -> String {
    format!("/messaging/{}/{suffix}", encode(connection))
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileData {
    pub name: String,
    pub status: String,
    pub profile_pic_url: Option<String>,
    pub phone_platform: Option<String>,
    pub account_type: Option<String>,
    /// The Connection's own WhatsApp username, when it has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
}
/// The Connection's own username. The key itself is never returned.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OwnUsername {
    pub username: Option<String>,
    /// State reported by WhatsApp, such as `ACTIVE` or `RESERVED`.
    pub state: Option<String>,
    /// Whether people need a username key to find this Connection.
    pub has_key: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct UsernameAvailability {
    pub available: bool,
    /// Available alternatives suggested by WhatsApp.
    pub suggestions: Vec<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SetProfileUsernameRequest {
    /// 3 to 35 characters.
    pub username: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SetProfileUsernameKeyRequest {
    pub key: UsernameKey,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SetProfileNameRequest {
    pub name: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SetProfileStatusRequest {
    pub status: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct SetPictureRequest {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base64: Option<String>,
}
pub struct Profile<'a>(pub(crate) &'a HttpTransport);
impl Profile<'_> {
    pub async fn get(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<ProfileData>>> {
        self.0.get(&path(connection, "profile"), options).await
    }
    pub async fn set_name(
        &self,
        connection: &str,
        body: &SetProfileNameRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request(
                Method::PUT,
                &path(connection, "profile/name"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn set_status(
        &self,
        connection: &str,
        body: &SetProfileStatusRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request(
                Method::PUT,
                &path(connection, "profile/status"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn set_picture(
        &self,
        connection: &str,
        body: &SetPictureRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request(
                Method::PUT,
                &path(connection, "profile/picture"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn delete_picture(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &path(connection, "profile/picture"),
                &[],
                None,
                options,
            )
            .await
    }
    /// Read the Connection's own username.
    pub async fn get_username(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<OwnUsername>>> {
        self.0
            .get(&path(connection, "profile/username"), options)
            .await
    }
    /// Ask whether a username is free. This does not reserve it.
    pub async fn check_username(
        &self,
        connection: &str,
        username: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<UsernameAvailability>>> {
        validate_username(username, "username")?;
        self.0
            .request::<_, ()>(
                Method::GET,
                &path(connection, "profile/username/availability"),
                &[("username", username.to_owned())],
                None,
                options,
            )
            .await
    }
    /// Set the username. WhatsApp limits how often it can change.
    pub async fn set_username(
        &self,
        connection: &str,
        body: &SetProfileUsernameRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        validate_username(&body.username, "username")?;
        self.0
            .request(
                Method::PUT,
                &path(connection, "profile/username"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    /// Remove the username. WhatsApp removes its key too.
    pub async fn delete_username(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &path(connection, "profile/username"),
                &[],
                None,
                options,
            )
            .await
    }
    /// People then need this key to start a chat by username. Store it: the API
    /// never returns it.
    pub async fn set_username_key(
        &self,
        connection: &str,
        body: &SetProfileUsernameKeyRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        validate_key(body.key.expose(), "key")?;
        self.0
            .request(
                Method::PUT,
                &path(connection, "profile/username/key"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn delete_username_key(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &path(connection, "profile/username/key"),
                &[],
                None,
                options,
            )
            .await
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrivacySettings {
    pub group_add: String,
    pub last_seen: String,
    pub status: String,
    pub profile: String,
    pub read_receipts: String,
    pub online: String,
    pub call_add: String,
    pub messages: String,
    pub defense: String,
    pub stickers: String,
}
#[derive(Clone, Debug)]
pub enum StandardPrivacyAudience {
    All,
    Contacts,
    ContactBlacklist,
    None,
}
impl StandardPrivacyAudience {
    fn value(&self) -> &'static str {
        match self {
            Self::All => "all",
            Self::Contacts => "contacts",
            Self::ContactBlacklist => "contact_blacklist",
            Self::None => "none",
        }
    }
}
#[derive(Clone, Debug)]
pub enum PrivacyMutation {
    GroupAdd(StandardPrivacyAudience),
    LastSeen(StandardPrivacyAudience),
    Status(StandardPrivacyAudience),
    Profile(StandardPrivacyAudience),
    ReadReceipts(bool),
    OnlineMatchLastSeen(bool),
    CallsKnownOnly(bool),
    MessagesContactsOnly(bool),
    Defense(bool),
    Stickers(StickerPrivacy),
}
#[derive(Clone, Debug)]
pub enum StickerPrivacy {
    Contacts,
    ContactAllowlist,
    None,
}
impl PrivacyMutation {
    fn wire(&self) -> (&'static str, &'static str) {
        match self {
            Self::GroupAdd(v) => ("groupadd", v.value()),
            Self::LastSeen(v) => ("last", v.value()),
            Self::Status(v) => ("status", v.value()),
            Self::Profile(v) => ("profile", v.value()),
            Self::ReadReceipts(v) => ("readreceipts", if *v { "all" } else { "none" }),
            Self::OnlineMatchLastSeen(v) => ("online", if *v { "match_last_seen" } else { "all" }),
            Self::CallsKnownOnly(v) => ("calladd", if *v { "known" } else { "all" }),
            Self::MessagesContactsOnly(v) => ("messages", if *v { "contacts" } else { "all" }),
            Self::Defense(v) => ("defense", if *v { "on_standard" } else { "off" }),
            Self::Stickers(v) => (
                "stickers",
                match v {
                    StickerPrivacy::Contacts => "contacts",
                    StickerPrivacy::ContactAllowlist => "contact_allowlist",
                    StickerPrivacy::None => "none",
                },
            ),
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisappearingTimerRequest {
    pub duration_seconds: u32,
}
pub struct Privacy<'a>(pub(crate) &'a HttpTransport);
impl Privacy<'_> {
    pub async fn get(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<PrivacySettings>>> {
        self.0.get(&path(connection, "privacy"), options).await
    }
    pub async fn set(
        &self,
        connection: &str,
        mutation: &PrivacyMutation,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<PrivacySettings>>> {
        #[derive(Serialize)]
        struct Value<'a> {
            value: &'a str,
        }
        let (setting, value) = mutation.wire();
        self.0
            .request(
                Method::PUT,
                &path(connection, &format!("privacy/{setting}")),
                &[],
                Some(&Value { value }),
                options,
            )
            .await
    }
    pub async fn set_default_disappearing_timer(
        &self,
        connection: &str,
        body: &DisappearingTimerRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request(
                Method::PUT,
                &path(connection, "privacy/disappearing/default"),
                &[],
                Some(body),
                options,
            )
            .await
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SetPresenceRequest {
    pub presence: PresenceState,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum PresenceState {
    Available,
    Unavailable,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceData {
    pub desired: Option<PresenceState>,
    pub desired_at: Option<String>,
    pub last_sent: Option<PresenceState>,
    pub last_sent_at: Option<String>,
    pub authoritative: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPresenceData {
    pub policy: String,
    pub status: String,
    pub unknown_reason: Option<String>,
    pub available: Option<bool>,
    pub last_seen: Option<String>,
    pub observed_at: Option<String>,
    pub subscription_expires_at: Option<String>,
    pub stale: bool,
    pub typing_policy: String,
    pub typing_status: String,
    pub typing_unknown_reason: Option<String>,
    pub chat_state: Option<PresenceChatState>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceChatState {
    pub sender: String,
    pub state: String,
    pub media: Option<String>,
    pub observed_at: String,
    pub stale: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceSubscription {
    pub status: String,
    pub expires_at: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AsyncAccepted {
    pub request_id: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ActionResponse {
    Completed(SuccessEnvelope<StatusResult>),
    Accepted(SuccessEnvelope<AsyncAccepted>),
    Success(SuccessResponse),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum SubscribePresenceResponse {
    Completed(SuccessEnvelope<PresenceSubscription>),
    Accepted(SuccessEnvelope<AsyncAccepted>),
}
pub struct Presence<'a>(pub(crate) &'a HttpTransport);
impl Presence<'_> {
    pub async fn get(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<PresenceData>>> {
        self.0.get(&path(connection, "presence"), options).await
    }
    pub async fn set(
        &self,
        connection: &str,
        body: &SetPresenceRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<ActionResponse>> {
        self.0
            .request(
                Method::POST,
                &path(connection, "presence"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn get_for_chat(
        &self,
        connection: &str,
        chat_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<ChatPresenceData>>> {
        self.0
            .get(
                &path(connection, &format!("presence/{}", encode(chat_id))),
                options,
            )
            .await
    }
    pub async fn subscribe(
        &self,
        connection: &str,
        chat_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SubscribePresenceResponse>> {
        self.0
            .request::<_, ()>(
                Method::POST,
                &path(
                    connection,
                    &format!("presence/{}/subscribe", encode(chat_id)),
                ),
                &[],
                None,
                options,
            )
            .await
    }
}
#[derive(Clone, Debug)]
pub enum ResolveIdentityParams {
    PhoneNumber(String),
    Id(String),
    Username {
        username: String,
        /// 4 digits, or 6 uppercase letters and digits.
        key: Option<UsernameKey>,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolveIdentityResult {
    pub id: Option<String>,
    pub bsuid: Option<String>,
    pub phone_number: Option<String>,
    pub username: Option<String>,
    pub key_required: Option<bool>,
}
pub struct Identities<'a>(pub(crate) &'a HttpTransport);
impl Identities<'_> {
    pub async fn resolve(
        &self,
        connection: &str,
        params: &ResolveIdentityParams,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<ResolveIdentityResult>>> {
        let query = match params {
            ResolveIdentityParams::PhoneNumber(v) => vec![("phoneNumber", v.clone())],
            ResolveIdentityParams::Id(v) => vec![("id", v.clone())],
            ResolveIdentityParams::Username { username, key } => {
                validate_username(username, "username")?;
                let mut q = vec![("username", username.clone())];
                if let Some(key) = key {
                    validate_key(key.expose(), "usernameKey")?;
                    q.push(("usernameKey", key.expose().to_owned()));
                }
                q
            }
        };
        self.0
            .request::<_, ()>(
                Method::GET,
                &path(connection, "identities/resolve"),
                &query,
                None,
                options,
            )
            .await
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserSecurityCode {
    pub id: String,
    pub phone_number: Option<String>,
    pub username: Option<String>,
    pub numeric_code: String,
    pub qr_code: String,
}
pub struct Users<'a>(pub(crate) &'a HttpTransport);
impl Users<'_> {
    pub async fn get_security_code(
        &self,
        connection: &str,
        user_id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<UserSecurityCode>>> {
        self.0
            .get(
                &path(
                    connection,
                    &format!("users/{}/security-code", encode(user_id)),
                ),
                options,
            )
            .await
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Label {
    pub id: String,
    pub name: String,
    pub color: u32,
    pub order_index: Option<u32>,
    pub chat_count: Option<u64>,
    pub observed_at: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LabelCollection {
    pub policy: String,
    pub status: String,
    pub unknown_reason: Option<String>,
    pub observed_at: Option<String>,
    pub expires_at: Option<String>,
    pub labels: Vec<Label>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum LabelReadData {
    Labels(Vec<Label>),
    Collection(LabelCollection),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CreateLabelRequest {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<u32>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum UpdateLabelRequest {
    Name {
        name: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        color: Option<u32>,
    },
    Color {
        color: u32,
        #[serde(skip_serializing_if = "Option::is_none")]
        name: Option<String>,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ReplaceChatLabelsRequest {
    pub labels: Vec<String>,
}
pub struct Labels<'a>(pub(crate) &'a HttpTransport);
impl Labels<'_> {
    pub async fn list(
        &self,
        connection: &str,
        include_observation: Option<bool>,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<LabelReadData>>> {
        let query = include_observation
            .map(|v| vec![("includeObservation", v.to_string())])
            .unwrap_or_default();
        self.0
            .request::<_, ()>(
                Method::GET,
                &path(connection, "labels"),
                &query,
                None,
                options,
            )
            .await
    }
    pub async fn create(
        &self,
        connection: &str,
        body: &CreateLabelRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<Label>>> {
        self.0
            .request(
                Method::POST,
                &path(connection, "labels"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn update(
        &self,
        connection: &str,
        id: &str,
        body: &UpdateLabelRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request(
                Method::PUT,
                &path(connection, &format!("labels/{}", encode(id))),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn delete(
        &self,
        connection: &str,
        id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &path(connection, &format!("labels/{}", encode(id))),
                &[],
                None,
                options,
            )
            .await
    }
    pub async fn list_for_chat(
        &self,
        connection: &str,
        chat_id: &str,
        include_observation: Option<bool>,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<LabelReadData>>> {
        let query = include_observation
            .map(|v| vec![("includeObservation", v.to_string())])
            .unwrap_or_default();
        self.0
            .request::<_, ()>(
                Method::GET,
                &path(connection, &format!("labels/chats/{}", encode(chat_id))),
                &query,
                None,
                options,
            )
            .await
    }
    pub async fn replace_for_chat(
        &self,
        connection: &str,
        chat_id: &str,
        body: &ReplaceChatLabelsRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessResponse>> {
        self.0
            .request(
                Method::PUT,
                &path(connection, &format!("labels/chats/{}", encode(chat_id))),
                &[],
                Some(body),
                options,
            )
            .await
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BusinessQuickReplyMutation {
    pub shortcut: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub keywords: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub count: Option<u64>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BusinessQuickReply {
    pub id: String,
    #[serde(flatten)]
    pub reply: BusinessQuickReplyMutation,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BusinessQuickReplyObserved {
    #[serde(flatten)]
    pub reply: BusinessQuickReply,
    pub associated_label_ids: Vec<String>,
    pub observed_at: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BusinessQuickReplyCollection {
    pub policy: String,
    pub status: String,
    pub unknown_reason: Option<String>,
    pub observed_at: Option<String>,
    pub quick_replies: Vec<BusinessQuickReplyObserved>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DeletedBusinessQuickReply {
    pub id: String,
    pub status: String,
}
pub struct QuickReplies<'a>(pub(crate) &'a HttpTransport);
impl QuickReplies<'_> {
    pub async fn list(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<BusinessQuickReplyCollection>>> {
        self.0
            .get(&path(connection, "business/quick-replies"), options)
            .await
    }
    pub async fn create(
        &self,
        connection: &str,
        body: &BusinessQuickReplyMutation,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<BusinessQuickReply>>> {
        self.0
            .request(
                Method::POST,
                &path(connection, "business/quick-replies"),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn replace(
        &self,
        connection: &str,
        id: &str,
        body: &BusinessQuickReplyMutation,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<BusinessQuickReply>>> {
        self.0
            .request(
                Method::PUT,
                &path(
                    connection,
                    &format!("business/quick-replies/{}", encode(id)),
                ),
                &[],
                Some(body),
                options,
            )
            .await
    }
    pub async fn delete(
        &self,
        connection: &str,
        id: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<DeletedBusinessQuickReply>>> {
        self.0
            .request::<_, ()>(
                Method::DELETE,
                &path(
                    connection,
                    &format!("business/quick-replies/{}", encode(id)),
                ),
                &[],
                None,
                options,
            )
            .await
    }
}
