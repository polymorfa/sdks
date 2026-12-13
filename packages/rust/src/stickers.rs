//! Recent and favorite stickers of a Linked Devices Connection.
use crate::{
    models::SuccessEnvelope,
    transport::{encode, HttpTransport},
    ApiResponse, RequestOptions, Result,
};
use reqwest::Method;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[non_exhaustive]
pub enum StickerCollection {
    Recent,
    Favorite,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[non_exhaustive]
pub enum StickerType {
    /// `image/webp`.
    Static,
    /// Animated `image/webp`.
    Animated,
    /// `application/was`.
    Lottie,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
/// WhatsApp media reference for a sticker file.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickerDescriptor {
    pub direct_path: String,
    pub media_key: String,
    pub file_sha256: String,
    pub file_enc_sha256: String,
    /// `image/webp`, or `application/was` with `StickerType::Lottie`.
    pub mime_type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file_length: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sticker_type: Option<StickerType>,
}
impl std::fmt::Debug for StickerDescriptor {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("StickerDescriptor(redacted)")
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredSticker {
    /// Base64 SHA-256 of the sticker file. Identifies it in every other call.
    pub file_sha256: String,
    pub favorite: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_sticker_sent_ts: Option<f64>,
    /// Media reference, when the file can still be downloaded.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub media: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub descriptor: Option<StickerDescriptor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sticker_type: Option<StickerType>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub emojis: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accessibility_label: Option<String>,
}
#[derive(Clone, Debug, Default)]
pub struct ListStickersParams {
    /// Defaults to recent stickers.
    pub collection: Option<StickerCollection>,
    /// 1 to 100. Defaults to 50.
    pub limit: Option<u32>,
    /// `next_cursor` from the previous page.
    pub cursor: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickerPage {
    pub success: bool,
    pub data: Vec<StoredSticker>,
    pub next_cursor: Option<String>,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetStickerFavoriteRequest {
    file_sha256: String,
    favorite: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    descriptor: Option<StickerDescriptor>,
}
impl SetStickerFavoriteRequest {
    /// Add a favorite. WhatsApp needs the sticker's media reference.
    pub fn add(file_sha256: impl Into<String>, descriptor: StickerDescriptor) -> Self {
        Self {
            file_sha256: file_sha256.into(),
            favorite: true,
            descriptor: Some(descriptor),
        }
    }
    pub fn remove(file_sha256: impl Into<String>) -> Self {
        Self {
            file_sha256: file_sha256.into(),
            favorite: false,
            descriptor: None,
        }
    }
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveRecentStickerRequest {
    pub file_sha256: String,
    /// The value returned with the sticker.
    pub last_sticker_sent_ts: f64,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestStickerReuploadRequest {
    /// 1 to 100 sticker hashes.
    pub file_sha256s: Vec<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StickerChange {
    pub status: String,
}
/// WhatsApp accepted the request. Results arrive later as events.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickerRequest {
    pub status: String,
    pub request_id: String,
}

pub struct Stickers<'a>(pub(crate) &'a HttpTransport);
impl Stickers<'_> {
    /// List stored stickers. Needs HMS, `messages:read` and `media:read`.
    pub async fn list(
        &self,
        connection: &str,
        params: &ListStickersParams,
        options: RequestOptions,
    ) -> Result<ApiResponse<StickerPage>> {
        let collection = match &params.collection {
            None => None,
            Some(StickerCollection::Recent) => Some("recent".to_owned()),
            Some(StickerCollection::Favorite) => Some("favorite".to_owned()),
            Some(StickerCollection::Unrecognized(value)) => Some(value.clone()),
        };
        let query: Vec<_> = [
            ("collection", collection),
            ("limit", params.limit.map(|n| n.to_string())),
            ("cursor", params.cursor.clone()),
        ]
        .into_iter()
        .filter_map(|(key, value)| Some((key, value?)))
        .collect();
        self.0
            .request::<_, ()>(Method::GET, &path(connection), &query, None, options)
            .await
    }
    /// Add or remove a favorite.
    pub async fn set_favorite(
        &self,
        connection: &str,
        body: &SetStickerFavoriteRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<StickerChange>>> {
        let path = format!("{}/favorite", path(connection));
        self.0
            .request(Method::PUT, &path, &[], Some(body), options)
            .await
    }
    /// Remove a recent sticker.
    pub async fn remove_recent(
        &self,
        connection: &str,
        body: &RemoveRecentStickerRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<StickerChange>>> {
        let path = format!("{}/recents/remove", path(connection));
        self.0
            .request(Method::POST, &path, &[], Some(body), options)
            .await
    }
    /// Ask the phone to upload up to 100 stickers again. Results arrive as
    /// `sticker.update` events.
    pub async fn request_reupload(
        &self,
        connection: &str,
        body: &RequestStickerReuploadRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<StickerRequest>>> {
        let path = format!("{}/reuploads", path(connection));
        self.0
            .request(Method::POST, &path, &[], Some(body), options)
            .await
    }
    /// Ask the phone for its recent stickers. They arrive with `history.sync`.
    pub async fn request_recents(
        &self,
        connection: &str,
        options: RequestOptions,
    ) -> Result<ApiResponse<SuccessEnvelope<StickerRequest>>> {
        let path = format!("{}/recents/bootstrap", path(connection));
        self.0
            .request::<_, ()>(Method::POST, &path, &[], None, options)
            .await
    }
}
fn path(connection: &str) -> String {
    format!("/messaging/{}/stickers", encode(connection))
}
