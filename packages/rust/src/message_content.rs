//! Sticker, interactive, commerce and payment message content.
use crate::{media_descriptor::MediaSendDescriptor, models::MediaSource, stickers::StickerType};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct PhoneNumberRequest {}
/// The sticker file: uploaded by you, at a public URL, or as base64 bytes.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum StickerSource {
    Descriptor {
        descriptor: Box<MediaSendDescriptor>,
    },
    Url {
        url: String,
    },
    Base64 {
        base64: String,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickerContent {
    #[serde(flatten)]
    pub source: StickerSource,
    /// Up to 10 emojis.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub emojis: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accessibility_label: Option<String>,
}
impl From<StickerSource> for StickerContent {
    fn from(source: StickerSource) -> Self {
        Self {
            source,
            emojis: None,
            accessibility_label: None,
        }
    }
}
impl From<MediaSendDescriptor> for StickerContent {
    fn from(descriptor: MediaSendDescriptor) -> Self {
        StickerSource::Descriptor {
            descriptor: Box::new(descriptor),
        }
        .into()
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageStickerPackItem {
    #[serde(flatten)]
    pub source: MediaSource,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub emojis: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accessibility_label: Option<String>,
}
/// A pack Polymorfa builds from 1 to 100 images.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageStickerPack {
    pub id: String,
    pub name: String,
    pub publisher: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
    pub items: Vec<ImageStickerPackItem>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tray_icon: Option<MediaSource>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadedStickerPackItem {
    pub file_name: String,
    pub sticker_type: StickerType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub emojis: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accessibility_label: Option<String>,
}
/// A pack you encrypted and uploaded as one `application/zip` file.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadedStickerPack {
    pub id: String,
    pub name: String,
    pub publisher: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
    pub items: Vec<UploadedStickerPackItem>,
    pub descriptor: MediaSendDescriptor,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tray_icon_file_name: Option<String>,
    /// An uploaded `image/png` preview.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thumbnail_descriptor: Option<MediaSendDescriptor>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum StickerPackContent {
    Uploaded(Box<UploadedStickerPack>),
    Images(ImageStickerPack),
    /// Forward a received pack with the `media` value from its message.
    Forward {
        #[serde(rename = "forwardMedia")]
        forward_media: String,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MessageTemplateSend {
    pub name: String,
    pub language: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub components: Option<Vec<serde_json::Value>>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductMessageMedia {
    #[serde(flatten)]
    pub source: MediaSource,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mime_type: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductMessageContent {
    pub business_owner_id: String,
    pub id: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub currency_code: String,
    pub price_amount1000: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sale_price_amount1000: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retailer_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image_count: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<ProductMessageMedia>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub body: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub footer: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductListMessageSection {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub product_ids: Vec<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductListMessageContent {
    pub business_owner_id: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub button_text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub footer: Option<String>,
    pub sections: Vec<ProductListMessageSection>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum OrderMessageStatus {
    Inquiry,
    Accepted,
    Declined,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderMessageContent {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail_base64: Option<String>,
    pub item_count: u32,
    pub status: OrderMessageStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub seller_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub token: Option<String>,
    pub total_amount1000: f64,
    pub total_currency_code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub catalog_type: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ListMessageRow {
    pub id: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ListMessageSection {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub rows: Vec<ListMessageRow>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListMessageContent {
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub button_text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub footer: Option<String>,
    pub sections: Vec<ListMessageSection>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
#[non_exhaustive]
pub enum MessageButton {
    Url {
        text: String,
        url: String,
    },
    Call {
        text: String,
        phone_number: String,
    },
    Reply {
        text: String,
        id: String,
    },
    Copy {
        text: String,
        copy_code: String,
    },
    Catalog {
        text: String,
        business_phone_number: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        catalog_product_id: Option<String>,
    },
    /// A variant newer than this SDK.
    #[serde(untagged)]
    Unrecognized(serde_json::Value),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum InteractiveMediaSource {
    Url {
        url: String,
        #[serde(rename = "mimeType", skip_serializing_if = "Option::is_none")]
        mime_type: Option<String>,
    },
    Base64 {
        base64: String,
        #[serde(rename = "mimeType", skip_serializing_if = "Option::is_none")]
        mime_type: Option<String>,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ButtonsMedia {
    Image {
        #[serde(flatten)]
        source: InteractiveMediaSource,
    },
    Video {
        #[serde(flatten)]
        source: InteractiveMediaSource,
        #[serde(skip_serializing_if = "Option::is_none")]
        thumbnail: Option<String>,
    },
    Document {
        #[serde(flatten)]
        source: InteractiveMediaSource,
        #[serde(skip_serializing_if = "Option::is_none")]
        filename: Option<String>,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CarouselVideo {
    #[serde(flatten)]
    pub source: InteractiveMediaSource,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum CarouselCard {
    Image {
        body: String,
        buttons: Vec<MessageButton>,
        image: InteractiveMediaSource,
    },
    Video {
        body: String,
        buttons: Vec<MessageButton>,
        video: CarouselVideo,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CarouselMessageContent {
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub footer: Option<String>,
    pub cards: Vec<CarouselCard>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ButtonsMessageContent {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub media: Option<ButtonsMedia>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub footer: Option<String>,
    pub buttons: Vec<MessageButton>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddressMessageContent {
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub button_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub footer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub country: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(
    tag = "action",
    rename_all = "snake_case",
    rename_all_fields = "camelCase"
)]
pub enum FlowMessageContent {
    Navigate {
        body: String,
        button_text: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        footer: Option<String>,
        id: String,
        token: String,
        screen: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        data_json: Option<String>,
    },
    DataExchange {
        body: String,
        button_text: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        footer: Option<String>,
        id: String,
        token: String,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CallPermissionRequestMessageContent {
    pub body: String,
}
/// BRL centavos, with the contract's fixed offset of 100.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(try_from = "AmountWire", into = "AmountWire")]
pub struct PaymentOrderAmount {
    pub value: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
struct AmountWire {
    value: f64,
    offset: u32,
}
impl TryFrom<AmountWire> for PaymentOrderAmount {
    type Error = &'static str;
    fn try_from(value: AmountWire) -> Result<Self, Self::Error> {
        if value.offset != 100 {
            return Err("BRL payment amount offset must be 100");
        }
        Ok(Self { value: value.value })
    }
}
impl From<PaymentOrderAmount> for AmountWire {
    fn from(value: PaymentOrderAmount) -> Self {
        Self {
            value: value.value,
            offset: 100,
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[non_exhaustive]
pub enum PixKeyType {
    CPF,
    CNPJ,
    EMAIL,
    PHONE,
    EVP,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PixDynamicCodePayment {
    pub code: String,
    pub merchant_name: String,
    pub key: String,
    pub key_type: PixKeyType,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PaymentLink {
    pub uri: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoletoPayment {
    pub digitable_line: String,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderPaymentSettings {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pix_dynamic_code: Option<PixDynamicCodePayment>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payment_link: Option<PaymentLink>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub boleto: Option<BoletoPayment>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OrderExpiration {
    pub timestamp: i64,
    pub description: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderDetailsItem {
    pub retailer_id: String,
    pub name: String,
    pub amount: PaymentOrderAmount,
    pub quantity: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sale_amount: Option<PaymentOrderAmount>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DescribedPaymentAmount {
    #[serde(flatten)]
    pub amount: PaymentOrderAmount,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscountPaymentAmount {
    #[serde(flatten)]
    pub amount: PaymentOrderAmount,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub program_name: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderDetailsItemization {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub catalog_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expiration: Option<OrderExpiration>,
    pub items: Vec<OrderDetailsItem>,
    pub subtotal: PaymentOrderAmount,
    pub tax: DescribedPaymentAmount,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shipping: Option<DescribedPaymentAmount>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub discount: Option<DiscountPaymentAmount>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
#[non_exhaustive]
pub enum PaymentOrderType {
    DigitalGoods,
    PhysicalGoods,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[non_exhaustive]
pub enum PaymentCurrency {
    BRL,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderDetailsMessageContent {
    pub reference_id: String,
    #[serde(rename = "type")]
    pub order_type: PaymentOrderType,
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub footer: Option<String>,
    pub currency: PaymentCurrency,
    pub total_amount: PaymentOrderAmount,
    pub payment_settings: OrderPaymentSettings,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub order: Option<OrderDetailsItemization>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub header_image_url: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum OrderStatus {
    Pending,
    Processing,
    PartiallyShipped,
    Shipped,
    Completed,
    Canceled,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum OrderPaymentStatus {
    Pending,
    Captured,
    Failed,
    /// A value newer than this SDK.
    #[serde(untagged)]
    Unrecognized(String),
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OrderStatusUpdate {
    pub status: OrderStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OrderPaymentUpdate {
    pub status: OrderPaymentStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub timestamp: Option<i64>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderStatusMessageContent {
    pub reference_id: String,
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub footer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub order: Option<OrderStatusUpdate>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payment: Option<OrderPaymentUpdate>,
}

impl crate::models::MessageContent {
    pub(crate) fn validate_interactive(&self) -> crate::Result<()> {
        match self {
            Self::Buttons { buttons } if buttons.title.is_some() && buttons.media.is_some() => Err(
                crate::transport::configuration("A button media header cannot have a title."),
            ),
            Self::Carousel { carousel } if !(2..=10).contains(&carousel.cards.len()) => Err(
                crate::transport::configuration("A carousel requires 2 to 10 cards."),
            ),
            Self::Sticker { sticker } => {
                let valid = match &sticker.source {
                    StickerSource::Descriptor { .. } => true,
                    StickerSource::Url { url } => !url.is_empty() && url.len() <= 4096,
                    StickerSource::Base64 { base64 } => {
                        !base64.is_empty() && base64.len() <= 28_000_000
                    }
                };
                let emojis = sticker.emojis.as_deref().unwrap_or_default();
                if valid && emojis.len() <= 10 && emojis.iter().all(|emoji| !emoji.is_empty()) {
                    Ok(())
                } else {
                    Err(crate::transport::configuration("sticker"))
                }
            }
            _ => Ok(()),
        }
    }
}
