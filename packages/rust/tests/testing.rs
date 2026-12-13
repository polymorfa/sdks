#[allow(dead_code)]
mod support;
use polymorfa_sdk::{testing::*, ErrorKind, RequestOptions};
use serde_json::{json, Value};

const BASE: &str = "/messaging/testing/projects/project%201/connections/support%2Fone";
const PROJECT: &str = "project 1";
const CONNECTION: &str = "support/one";

fn options() -> RequestOptions {
    RequestOptions::default()
}
fn outbound() -> Value {
    json!({"messageId":"wamid.1","to":"+15550001001","type":"text","text":"Hello","status":"held","handledBy":"cloud_api","overrideId":"override","createdAt":"2026-11-01T00:00:00Z","updatedAt":"2026-11-01T00:00:00Z"})
}
fn inbound() -> Value {
    json!({"messageId":"wamid.2","from":"+15550001001","type":"text","text":"Hi","status":"received","handledBy":"linked_device","createdAt":"2026-11-01T00:00:00Z","updatedAt":"2026-11-01T00:00:00Z"})
}

#[tokio::test]
async fn connection_phone_and_device_calls_use_project_routes() {
    wire_messaging!(
        client,
        "GET",
        BASE,
        None,
        json!({"connection":CONNECTION,"method":"hybrid","tier":"pro","actions":["phone.read","cloud.status"]}),
        client
            .testing()
            .get_connection(PROJECT, CONNECTION, options())
    );
    wire_messaging!(
        client,
        "GET",
        &format!("{BASE}/phone"),
        None,
        json!({"connection":CONNECTION,"phone":"+15550001002","online":true,"devices":[{"deviceId":1},{"deviceId":2}]}),
        client.testing().get_phone(PROJECT, CONNECTION, options())
    );
    wire_messaging_status!(
        202,
        client,
        "POST",
        &format!("{BASE}/phone/messages"),
        Some(json!({"to":"+15550001003","text":"Hello"})),
        json!({"connection":CONNECTION,"to":"+15550001003","messageId":"wamessage"}),
        client.testing().send_phone_message(
            PROJECT,
            CONNECTION,
            &SendTestingPhoneMessageRequest {
                to: "+15550001003".into(),
                text: "Hello".into()
            },
            options()
        )
    );
    wire_messaging!(
        client,
        "POST",
        &format!("{BASE}/phone/devices/2/unlink"),
        None,
        json!({"connection":CONNECTION,"deviceId":2,"unlinked":true}),
        client
            .testing()
            .unlink_phone_device(PROJECT, CONNECTION, 2, options())
    );
    let client = support::messaging("http://127.0.0.1:1".into());
    for device in [0, 100] {
        assert_eq!(
            client
                .testing()
                .unlink_phone_device(PROJECT, CONNECTION, device, options())
                .await
                .unwrap_err()
                .kind,
            ErrorKind::Validation
        );
    }
}

#[tokio::test]
async fn cloud_reads_decode_both_directions_and_keep_unknown_values() {
    wire_messaging!(
        client,
        "GET",
        &format!("{BASE}/cloud"),
        None,
        json!({"connection":CONNECTION,"businessNumber":"+15550001002","method":"cloud_api","overrides":[{"overrideId":"override","to":"+15550001001","outcome":"fail","error":{"code":131026,"title":"Undeliverable"},"expiresAt":"2026-11-01T01:00:00Z"}],"messages":[outbound()],"failureCodes":[{"code":131026,"title":"Undeliverable"}]}),
        client.testing().get_cloud(PROJECT, CONNECTION, options())
    );
    let mut sent = outbound();
    sent["direction"] = json!("outbound");
    let mut received = inbound();
    received["direction"] = json!("inbound");
    let later = json!({"direction":"sideways","messageId":"wamid.3"});
    wire_messaging!(
        client,
        "GET",
        &format!("{BASE}/cloud/messages?customer=%2B15550001001&after=cursor&limit=10"),
        None,
        json!({"data":[sent, received, later],"nextCursor":"next"}),
        client.testing().list_cloud_messages(
            PROJECT,
            CONNECTION,
            &TestingCloudMessagesParams {
                customer: Some("+15550001001".into()),
                after: Some("cursor".into()),
                limit: Some(10)
            },
            options()
        )
    );
    wire_messaging!(
        client,
        "GET",
        &format!("{BASE}/cloud/outbound?limit=5"),
        None,
        json!({"data":[outbound()],"nextCursor":null}),
        client.testing().list_cloud_outbound(
            PROJECT,
            CONNECTION,
            &TestingCloudPageParams {
                limit: Some(5),
                ..Default::default()
            },
            options()
        )
    );
    wire_messaging!(
        client,
        "GET",
        &format!("{BASE}/cloud/outbound/wamid.1"),
        None,
        outbound(),
        client
            .testing()
            .get_cloud_outbound(PROJECT, CONNECTION, "wamid.1", options())
    );
}

#[tokio::test]
async fn cloud_writes_send_the_documented_bodies() {
    let mut failed = outbound();
    failed["status"] = json!("failed");
    failed["error"] = json!({"code":131049,"title":"Not delivered"});
    wire_messaging!(
        client,
        "POST",
        &format!("{BASE}/cloud/outbound/wamid.1/status"),
        Some(json!({"status":"failed","error":{"code":131049}})),
        failed,
        client.testing().set_cloud_outbound_status(
            PROJECT,
            CONNECTION,
            "wamid.1",
            &TestingCloudStatusRequest {
                status: TestingCloudStatus::Failed,
                error: Some(TestingCloudError::code(131049))
            },
            options()
        )
    );
    wire_messaging_status!(
        202,
        client,
        "POST",
        &format!("{BASE}/cloud/inbound"),
        Some(json!({"from":"+15550001001","message":{"type":"text","text":"Hi"}})),
        json!({"messageId":"wamid.2","acceptedAt":"2026-11-01T00:00:00Z"}),
        client.testing().send_cloud_inbound(
            PROJECT,
            CONNECTION,
            &TestingCloudInboundRequest {
                from: "+15550001001".into(),
                message: TestingCloudInboundContent::Text { text: "Hi".into() }
            },
            options()
        )
    );
    wire_messaging_status!(
        201,
        client,
        "POST",
        &format!("{BASE}/cloud/delivery-overrides"),
        Some(json!({"to":"+15550001001","outcome":"hold","expiresInSeconds":60})),
        json!({"overrideId":"override","to":"+15550001001","outcome":"hold","expiresAt":"2026-11-01T00:01:00Z"}),
        client.testing().create_cloud_delivery_override(
            PROJECT,
            CONNECTION,
            &TestingCloudDeliveryOverrideRequest {
                to: "+15550001001".into(),
                outcome: TestingCloudOutcome::Hold,
                error: None,
                expires_in_seconds: Some(60)
            },
            options()
        )
    );
}

#[tokio::test]
async fn delivery_override_delete_accepts_an_empty_204() {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut bytes = vec![0; 8192];
        let read = socket.read(&mut bytes).await.unwrap();
        socket
            .write_all(
                b"HTTP/1.1 204 No Content\r\nx-request-id: deleted\r\nconnection: close\r\n\r\n",
            )
            .await
            .unwrap();
        String::from_utf8_lossy(&bytes[..read]).into_owned()
    });
    let response = support::messaging(base)
        .testing()
        .delete_cloud_delivery_override(PROJECT, CONNECTION, "override/1", options())
        .await
        .unwrap();
    assert_eq!(response.metadata.status, 204);
    assert_eq!(response.metadata.request_id.as_deref(), Some("deleted"));
    assert!(server.await.unwrap().starts_with(&format!(
        "DELETE {BASE}/cloud/delivery-overrides/override%2F1 HTTP/1.1"
    )));
}

#[tokio::test]
async fn events_and_scenarios_use_project_routes() {
    wire_messaging!(
        client,
        "POST",
        &format!("{BASE}/events"),
        Some(
            json!({"event":"message.received","overrides":{"text":"Hello","mediaType":"image","caption":"Caption"},"fromConnection":"other"})
        ),
        json!({"event":"message.received","connection":CONNECTION,"delivery":"simulated","eventId":null,"source":"runtime"}),
        client.testing().trigger_event(
            PROJECT,
            CONNECTION,
            &TriggerTestEventRequest {
                event: TestEventFixture::MessageReceived,
                overrides: Some(TestEventOverrides {
                    text: Some("Hello".into()),
                    media_type: Some(TestMediaType::Image),
                    caption: Some("Caption".into()),
                    ..Default::default()
                }),
                from_connection: Some("other".into())
            },
            options()
        )
    );
    wire_messaging!(
        client,
        "GET",
        "/messaging/testing/projects/project%201/scenarios/event-fixtures",
        None,
        json!({"fixtures":[{"name":"message.received","description":"Inbound message","overrides":["text","from","mediaType","caption"]},{"name":"later.event","description":"Later","overrides":["laterField"]}]}),
        client.testing().list_event_fixtures(PROJECT, options())
    );
    wire_messaging!(
        client,
        "POST",
        "/messaging/testing/projects/project%201/scenarios/history-fixtures",
        Some(
            json!({"messages":[{"id":"message","senderPhone":"+15550001001","text":"History","timestamp":1000,"fromMe":false}]})
        ),
        json!({"fixtureId":"fixture"}),
        client.testing().create_history_fixture(
            PROJECT,
            &CreateHistoryFixtureRequest {
                messages: vec![TestingHistoryMessage {
                    id: "message".into(),
                    sender_phone: "+15550001001".into(),
                    text: "History".into(),
                    timestamp: 1000,
                    from_me: false
                }]
            },
            options()
        )
    );
}
