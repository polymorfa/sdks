#[allow(dead_code)]
mod support;
use polymorfa_sdk::{message_content::*, models::*, stickers::*, ErrorKind, RequestOptions};
use serde_json::json;

const HASH: &str = "AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI=";

fn descriptor() -> StickerDescriptor {
    StickerDescriptor {
        direct_path: "/sticker.enc".into(),
        media_key: HASH.into(),
        file_sha256: HASH.into(),
        file_enc_sha256: HASH.into(),
        mime_type: "image/webp".into(),
        file_length: Some(10),
        width: Some(512),
        height: Some(512),
        sticker_type: Some(StickerType::Animated),
    }
}

#[tokio::test]
async fn sticker_collection_calls_use_the_native_routes() {
    let wire_descriptor = json!({"directPath":"/sticker.enc","mediaKey":HASH,"fileSha256":HASH,"fileEncSha256":HASH,"mimeType":"image/webp","fileLength":10,"width":512,"height":512,"stickerType":"animated"});
    wire_messaging!(
        client,
        "GET",
        "/messaging/s%20%2F/stickers?collection=favorite&limit=10&cursor=next%2Fpage",
        None,
        json!({"success":true,"data":[{"fileSha256":HASH,"favorite":true,"lastStickerSentTs":1.5,"descriptor":wire_descriptor,"stickerType":"later","emojis":["x"],"accessibilityLabel":"Wave"},{"fileSha256":HASH,"favorite":false}],"nextCursor":null}),
        client.stickers().list(
            "s /",
            &ListStickersParams {
                collection: Some(StickerCollection::Favorite),
                limit: Some(10),
                cursor: Some("next/page".into())
            },
            RequestOptions::default()
        )
    );
    wire_messaging!(
        client,
        "PUT",
        "/messaging/s/stickers/favorite",
        Some(json!({"fileSha256":HASH,"favorite":true,"descriptor":wire_descriptor})),
        json!({"success":true,"data":{"status":"updated"}}),
        client.stickers().set_favorite(
            "s",
            &SetStickerFavoriteRequest::add(HASH, descriptor()),
            RequestOptions::default()
        )
    );
    wire_messaging!(
        client,
        "PUT",
        "/messaging/s/stickers/favorite",
        Some(json!({"fileSha256":HASH,"favorite":false})),
        json!({"success":true,"data":{"status":"updated"}}),
        client.stickers().set_favorite(
            "s",
            &SetStickerFavoriteRequest::remove(HASH),
            RequestOptions::default()
        )
    );
    wire_messaging!(
        client,
        "POST",
        "/messaging/s/stickers/recents/remove",
        Some(json!({"fileSha256":HASH,"lastStickerSentTs":1.5})),
        json!({"success":true,"data":{"status":"updated"}}),
        client.stickers().remove_recent(
            "s",
            &RemoveRecentStickerRequest {
                file_sha256: HASH.into(),
                last_sticker_sent_ts: 1.5
            },
            RequestOptions::default()
        )
    );
    wire_messaging_status!(
        202,
        client,
        "POST",
        "/messaging/s/stickers/reuploads",
        Some(json!({"fileSha256s":[HASH]})),
        json!({"success":true,"data":{"status":"requested","requestId":"request"}}),
        client.stickers().request_reupload(
            "s",
            &RequestStickerReuploadRequest {
                file_sha256s: vec![HASH.into()]
            },
            RequestOptions::default()
        )
    );
    wire_messaging_status!(
        202,
        client,
        "POST",
        "/messaging/s/stickers/recents/bootstrap",
        None,
        json!({"success":true,"data":{"status":"requested","requestId":"request"}}),
        client
            .stickers()
            .request_recents("s", RequestOptions::default())
    );
    assert_eq!(format!("{:?}", descriptor()), "StickerDescriptor(redacted)");
}

fn sent(kind: &str) -> serde_json::Value {
    json!({"success":true,"data":{"id":"message","whatsapp_ids":{"linked_devices":"wa-id"},"conversation":{"id":"conversation"},"timestamp":"2026-10-14T00:00:00Z","status":"sent","type":kind,"hdMessageId":"hd"}})
}
fn request(content: MessageContent) -> SendMessageRequest {
    let mut body = SendMessageRequest::text(ConversationReference::id("recipient"), "unused");
    body.content = content;
    body
}
#[tokio::test]
async fn sticker_pack_and_media_options_match_the_wire() {
    let mut sticker: StickerContent = StickerSource::Url {
        url: "https://example.com/sticker.webp".into(),
    }
    .into();
    sticker.emojis = Some(vec!["x".into()]);
    sticker.accessibility_label = Some("Wave".into());
    for (kind, content, wire) in [
        (
            "sticker",
            MessageContent::Sticker { sticker },
            json!({"sticker":{"url":"https://example.com/sticker.webp","emojis":["x"],"accessibilityLabel":"Wave"}}),
        ),
        (
            "sticker",
            MessageContent::Sticker {
                sticker: StickerSource::Base64 {
                    base64: "AA==".into(),
                }
                .into(),
            },
            json!({"sticker":{"base64":"AA=="}}),
        ),
        (
            "sticker_pack",
            MessageContent::StickerPack {
                sticker_pack: StickerPackContent::Images(ImageStickerPack {
                    id: "pack".into(),
                    name: "Pack".into(),
                    publisher: "Publisher".into(),
                    description: None,
                    caption: None,
                    items: vec![ImageStickerPackItem {
                        source: MediaSource::Url {
                            url: "https://example.com/one.png".into(),
                        },
                        file_name: None,
                        emojis: None,
                        accessibility_label: None,
                    }],
                    tray_icon: None,
                }),
            },
            json!({"stickerPack":{"id":"pack","name":"Pack","publisher":"Publisher","items":[{"url":"https://example.com/one.png"}]}}),
        ),
        (
            "sticker_pack",
            MessageContent::StickerPack {
                sticker_pack: StickerPackContent::Forward {
                    forward_media: "media".into(),
                },
            },
            json!({"stickerPack":{"forwardMedia":"media"}}),
        ),
    ] {
        wire_messaging!(
            client,
            "POST",
            "/messaging/s/messages/send",
            Some(json!({"conversation":{"id":"recipient"},"content":wire})),
            sent(kind),
            client
                .messages()
                .send("s", &request(content), RequestOptions::default())
        );
    }
    let client = support::messaging("http://127.0.0.1:1".into());
    let mut sticker: StickerContent = StickerSource::Base64 {
        base64: "AA==".into(),
    }
    .into();
    sticker.emojis = Some(vec!["x".into(); 11]);
    let error = client
        .messages()
        .send(
            "s",
            &request(MessageContent::Sticker { sticker }),
            RequestOptions::default(),
        )
        .await
        .unwrap_err();
    assert_eq!(error.kind, ErrorKind::Configuration);
}
