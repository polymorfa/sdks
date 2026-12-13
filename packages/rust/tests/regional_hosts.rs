//! Each request reaches the service that answers it, and no other host sees the credential.
#[allow(dead_code)]
mod support;
#[allow(dead_code)]
mod support41;
use polymorfa_sdk::{
    ApiService, ClientOptions, ErrorKind, MessagingClient, MessagingRegion, RequestOptions,
    TeamClient,
};
use reqwest::Method;
use serde_json::{json, Value};
use support41::Wire;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

async fn services(platform: usize, messaging: usize) -> (Wire, Wire, ClientOptions) {
    let rows = |count| vec![(200, json!({"data":[]})); count];
    let platform = Wire::new(rows(platform)).await;
    let messaging = Wire::new(rows(messaging)).await;
    let options = ClientOptions {
        // The specific origins win over this one.
        base_url: Some("http://127.0.0.1:1".into()),
        platform_base_url: Some(platform.base.clone()),
        messaging_base_url: Some(messaging.base.clone()),
        max_network_retries: 0,
        ..Default::default()
    };
    (platform, messaging, options)
}
fn paths(wire: &Wire) -> Vec<String> {
    wire.captured().into_iter().map(|row| row.path).collect()
}

#[tokio::test]
async fn one_client_reaches_both_services_and_raw_requests_can_name_one() {
    let (platform, messaging, options) = services(3, 3).await;
    let client = MessagingClient::new(support::credential(), options).unwrap();
    let send = |path: &'static str, service| {
        let client = &client;
        async move {
            client
                .raw::<Value>(
                    Method::GET,
                    path,
                    &Default::default(),
                    None,
                    RequestOptions {
                        service,
                        ..Default::default()
                    },
                )
                .await
                .unwrap();
        }
    };
    send("/platform/team", None).await;
    send("/messaging/s/groups", None).await;
    // An encoded letter cannot move a route to the other service.
    send("/%70latform/team", None).await;
    send("/platform/route-newer-than-the-sdk", None).await;
    send(
        "/platform/route-newer-than-the-sdk",
        Some(ApiService::Platform),
    )
    .await;
    send("/platform/team", Some(ApiService::Messaging)).await;
    assert_eq!(
        paths(&platform),
        [
            "/platform/team",
            "/%70latform/team",
            "/platform/route-newer-than-the-sdk"
        ]
    );
    assert_eq!(
        paths(&messaging),
        [
            "/messaging/s/groups",
            "/platform/route-newer-than-the-sdk",
            "/platform/team"
        ]
    );
    for path in [
        "/messaging/../platform/team",
        "/messaging/%2e%2e/platform/team",
        "//example.com/platform/team",
        "https://example.com/platform/team",
    ] {
        let error = client
            .raw::<Value>(
                Method::GET,
                path,
                &Default::default(),
                None,
                Default::default(),
            )
            .await
            .unwrap_err();
        assert_eq!(error.kind, ErrorKind::Configuration, "{path}");
    }
}

#[test]
fn regions_and_origins_are_checked_before_any_request() {
    assert_eq!(
        "br".parse::<MessagingRegion>().unwrap(),
        MessagingRegion::Br
    );
    for value in ["", "EU", "us", "eu.example.com"] {
        let error = value.parse::<MessagingRegion>().unwrap_err();
        assert_eq!(error.kind, ErrorKind::Configuration);
        assert_eq!(error.message, "region must be one of: eu, br.");
    }
    for origin in [
        "http://example.com",
        "https://user:secret@example.com",
        "https://example.com?token=secret",
        "not a URL",
    ] {
        for options in [
            ClientOptions {
                base_url: Some(origin.into()),
                ..Default::default()
            },
            ClientOptions {
                platform_base_url: Some(origin.into()),
                ..Default::default()
            },
            ClientOptions {
                messaging_base_url: Some(origin.into()),
                ..Default::default()
            },
        ] {
            let error = MessagingClient::new(support::credential(), options)
                .err()
                .unwrap();
            assert_eq!(error.kind, ErrorKind::Configuration, "{origin}");
            assert!(!error.message.contains("secret"));
        }
    }
}

#[tokio::test]
async fn call_sockets_open_on_the_messaging_origin() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let messaging = format!("http://{}", listener.local_addr().unwrap());
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut bytes = vec![0; 8192];
        let read = socket.read(&mut bytes).await.unwrap();
        socket
            .write_all(b"HTTP/1.1 503 Unavailable\r\ncontent-length: 0\r\n\r\n")
            .await
            .unwrap();
        String::from_utf8_lossy(&bytes[..read]).into_owned()
    });
    let client = MessagingClient::new(
        support::credential(),
        ClientOptions {
            base_url: Some("http://127.0.0.1:1".into()),
            messaging_base_url: Some(messaging),
            ..Default::default()
        },
    )
    .unwrap();
    assert!(client
        .calls()
        .open_lifecycle("support", None, Default::default())
        .await
        .is_err());
    let head = server.await.unwrap();
    assert!(head.starts_with("GET /voip/ws?connection=support HTTP/1.1"));
    assert!(!head.contains(&support::credential_token()));
}

#[tokio::test]
async fn a_relative_upload_url_resolves_on_messaging_without_the_credential() {
    let asset = json!({"id":"asset","projectId":"project","name":"greeting","source":"upload","status":"transcoding","failureReason":null,"originalFormat":"ogg","originalContentType":"audio/ogg","sizeBytes":3,"durationMs":null,"contentSha256":null,"tts":null,"retentionDays":null,"expiresAt":null,"inUseCount":0,"revision":2,"createdAt":"then","updatedAt":"now","readyAt":null});
    let messaging = Wire::new(vec![
        (
            200,
            json!({"data":{"asset":asset,"upload":{"url":"/uploads/one?signature=secret","method":"POST","headers":{},"maxBytes":100,"expiresAt":"later"}}}),
        ),
        (500, json!({"error":"refused"})),
    ])
    .await;
    let team = TeamClient::new(
        support::credential(),
        ClientOptions {
            platform_base_url: Some("http://127.0.0.1:1".into()),
            messaging_base_url: Some(messaging.base.clone()),
            max_network_retries: 0,
            ..Default::default()
        },
    )
    .unwrap();
    let error = team
        .voice()
        .audio("project")
        .unwrap()
        .upload(
            &polymorfa_sdk::voice::CreateAudioUploadRequest {
                name: "greeting".into(),
                content_type: polymorfa_sdk::voice::UploadContentType::Ogg,
                size_bytes: 3,
                retention_days: None,
            },
            b"abc",
            Default::default(),
        )
        .await
        .unwrap_err();
    assert_eq!(error.code.as_deref(), Some("upload_failed"));
    assert!(!format!("{error:?} {error}").contains("signature"));
    let sent = messaging.captured();
    assert_eq!(sent.len(), 2);
    assert_eq!(sent[0].path, "/platform/voice/audio");
    assert_eq!(sent[1].path, "/uploads/one?signature=secret");
    assert!(!sent[1].headers.contains_key("authorization"));
}
