#[allow(dead_code)]
mod support;
use polymorfa_sdk::{
    account::*, is_known_error_code, models::*, usernames::UsernameKey, ErrorKind, RequestOptions,
};
use serde_json::{json, Value};

const KEY: &str = "AB12CD";
fn keyed() -> ConversationReference {
    ConversationReference::username("example").with_username_key(KEY)
}
fn lookup(key: &str) -> ResolveIdentityParams {
    ResolveIdentityParams::Username {
        username: "example".into(),
        key: Some(key.into()),
    }
}
fn seen(conversation: ConversationReference) -> SeenRequest {
    SeenRequest {
        conversation,
        id: "1".into(),
    }
}
fn typing(conversation: ConversationReference) -> TypingRequest {
    TypingRequest {
        conversation,
        id: None,
        state: TypingState::Typing,
    }
}
fn react(conversation: ConversationReference) -> ReactRequest {
    ReactRequest {
        conversation,
        id: "1".into(),
        reaction: "+".into(),
        transport: None,
    }
}
fn star(conversation: ConversationReference) -> StarRequest {
    StarRequest {
        conversation,
        id: "1".into(),
        star: true,
    }
}
fn username(value: &str) -> SetProfileUsernameRequest {
    SetProfileUsernameRequest {
        username: value.into(),
    }
}
fn key(value: &str) -> SetProfileUsernameKeyRequest {
    SetProfileUsernameKeyRequest { key: value.into() }
}
fn options() -> RequestOptions {
    RequestOptions::default()
}

#[tokio::test]
async fn own_username_wire_contracts() {
    let ok = || json!({"success":true});
    let own = json!({"success":true,"data":{"username":"acme","state":"ACTIVE","hasKey":true}});
    let unset = json!({"success":true,"data":{"username":null,"state":null,"hasKey":false}});
    let availability =
        json!({"success":true,"data":{"available":false,"suggestions":["acme_shop"]}});
    let path = "/messaging/s/profile/username";
    for fixture in [own, unset] {
        wire_messaging!(
            c,
            "GET",
            path,
            None,
            fixture,
            c.profile().get_username("s", options())
        );
    }
    wire_messaging!(
        c,
        "GET",
        "/messaging/s/profile/username/availability?username=acme",
        None,
        availability,
        c.profile().check_username("s", "acme", options())
    );
    wire_messaging!(
        c,
        "PUT",
        path,
        Some(json!({"username":"acme"})),
        ok(),
        c.profile().set_username("s", &username("acme"), options())
    );
    wire_messaging!(
        c,
        "DELETE",
        path,
        None,
        ok(),
        c.profile().delete_username("s", options())
    );
    for value in [KEY, "0042"] {
        wire_messaging!(
            c,
            "PUT",
            "/messaging/s/profile/username/key",
            Some(json!({"key":value})),
            ok(),
            c.profile().set_username_key("s", &key(value), options())
        );
    }
    wire_messaging!(
        c,
        "DELETE",
        "/messaging/s/profile/username/key",
        None,
        ok(),
        c.profile().delete_username_key("s", options())
    );
    wire_messaging!(
        c,
        "GET",
        "/messaging/s/profile",
        None,
        json!({"success":true,"data":{"name":"Acme","status":"Open","username":"acme"}}),
        c.profile().get("s", options())
    );
}

#[tokio::test]
async fn username_recipient_wire_contracts() {
    let status = || json!({"success":true,"data":{"status":"OK"}});
    let receipt = || json!({"success":true,"data":{"id":"1","whatsapp_ids":{"linked_devices":"w"},"conversation":{"id":"42"},"timestamp":"2026-10-11T00:00:00Z","status":"sent"}});
    let sent = || json!({"success":true,"data":{"id":"1","whatsapp_ids":{"linked_devices":"w"},"conversation":{"id":"42"},"timestamp":"2026-10-11T00:00:00Z","status":"sent","type":"text"}});
    let to = json!({"username":"example","usernameKey":KEY});
    for (conversation, expected) in [
        (
            ConversationReference::username("example"),
            json!({"username":"example"}),
        ),
        (keyed(), to.clone()),
    ] {
        wire_messaging!(
            c,
            "POST",
            "/messaging/s/messages/send",
            Some(json!({"conversation":expected,"content":{"text":"Hello"}})),
            sent(),
            c.messages().send(
                "s",
                &SendMessageRequest::text(conversation, "Hello"),
                options()
            )
        );
    }
    wire_messaging!(
        c,
        "POST",
        "/messaging/s/messages/seen",
        Some(json!({"conversation":to,"id":"1"})),
        status(),
        c.messages().mark_seen("s", &seen(keyed()), options())
    );
    wire_messaging!(
        c,
        "POST",
        "/messaging/s/messages/typing",
        Some(json!({"conversation":to,"state":"typing"})),
        status(),
        c.messages().set_typing("s", &typing(keyed()), options())
    );
    wire_messaging!(
        c,
        "POST",
        "/messaging/s/messages/react",
        Some(json!({"conversation":to,"id":"1","reaction":"+"})),
        receipt(),
        c.messages().react("s", &react(keyed()), options())
    );
    wire_messaging!(
        c,
        "POST",
        "/messaging/s/messages/star",
        Some(json!({"conversation":to,"id":"1","star":true})),
        status(),
        c.messages().star("s", &star(keyed()), options())
    );
    // Beside another selector the username is only information, so its length is not checked.
    let mut known = ConversationReference::id("42");
    known.username = Some("x".into());
    wire_messaging!(
        c,
        "POST",
        "/messaging/s/messages/star",
        Some(json!({"conversation":{"id":"42","username":"x"},"id":"1","star":true})),
        status(),
        c.messages().star("s", &star(known), options())
    );
    wire_messaging!(
        c,
        "GET",
        "/messaging/s/identities/resolve?username=example&usernameKey=AB12CD",
        None,
        json!({"success":true,"data":{"id":"42"}}),
        c.identities().resolve("s", &lookup(KEY), options())
    );
}

#[tokio::test]
async fn invalid_values_are_refused_before_a_request() {
    // Nothing listens on this port, so a request would fail as a connection error.
    let c = support::messaging("http://127.0.0.1:9".into());
    let mut failures = vec![
        (
            "username",
            c.profile()
                .set_username("s", &username("ab"), options())
                .await
                .unwrap_err(),
        ),
        (
            "username",
            c.profile()
                .check_username("s", &"\u{1F600}".repeat(18), options())
                .await
                .unwrap_err(),
        ),
        (
            "username",
            c.identities()
                .resolve(
                    "s",
                    &ResolveIdentityParams::Username {
                        username: "ab".into(),
                        key: None,
                    },
                    options(),
                )
                .await
                .unwrap_err(),
        ),
        (
            "conversation.usernameKey",
            c.messages()
                .star(
                    "s",
                    &star(ConversationReference::id("42").with_username_key("1234")),
                    options(),
                )
                .await
                .unwrap_err(),
        ),
        (
            "conversation.username",
            c.messages()
                .set_typing(
                    "s",
                    &typing(ConversationReference::username("ab")),
                    options(),
                )
                .await
                .unwrap_err(),
        ),
        (
            "conversation",
            c.messages()
                .react("s", &react(ConversationReference::default()), options())
                .await
                .unwrap_err(),
        ),
        (
            "conversation",
            c.messages()
                .send(
                    "s",
                    &SendMessageRequest::text(ConversationReference::default(), "Hello"),
                    options(),
                )
                .await
                .unwrap_err(),
        ),
    ];
    for bad in ["ab12cd", "12345", "AB12C", "AB12CD\n", "٠١", ""] {
        failures.push((
            "key",
            c.profile()
                .set_username_key("s", &key(bad), options())
                .await
                .unwrap_err(),
        ));
        failures.push((
            "usernameKey",
            c.identities()
                .resolve("s", &lookup(bad), options())
                .await
                .unwrap_err(),
        ));
        failures.push((
            "conversation.usernameKey",
            c.messages()
                .mark_seen(
                    "s",
                    &seen(ConversationReference::username("example").with_username_key(bad)),
                    options(),
                )
                .await
                .unwrap_err(),
        ));
    }
    for (param, error) in failures {
        assert_eq!(error.param.as_deref(), Some(param));
        assert_eq!(error.kind, ErrorKind::Validation);
        assert_eq!(error.code.as_deref(), Some("invalid_parameter"));
        assert!(!format!("{error}{error:?}").contains("ab12cd"));
    }
}

#[tokio::test]
async fn username_error_codes() {
    for (status, code, kind) in [
        (409, "username_not_available", ErrorKind::Conflict),
        (429, "username_change_limit", ErrorKind::RateLimit),
        (403, "username_change_blocked", ErrorKind::Authorization),
        (404, "username_not_found", ErrorKind::NotFound),
        (400, "username_key_required", ErrorKind::Validation),
        (429, "username_key_rate_limited", ErrorKind::RateLimit),
    ] {
        let (base, server) = support::wire_status(
            status,
            "GET",
            "/messaging/s/identities/resolve?username=example&usernameKey=AB12CD",
            None,
            json!({"error":{"code":code,"message":"Readable.","details":{"usernameKey":KEY}}}),
        )
        .await;
        let error = support::messaging(base)
            .identities()
            .resolve("s", &lookup(KEY), options())
            .await
            .unwrap_err();
        assert_eq!(error.code.as_deref(), Some(code));
        assert_eq!(error.kind, kind);
        assert!(is_known_error_code(code));
        assert!(!format!("{error}{error:?}").contains(KEY));
        server.await.unwrap();
    }
}

#[tokio::test]
async fn debug_and_connection_errors_never_show_the_key() {
    let shown = [
        format!("{:?}", UsernameKey::from(KEY)),
        format!("{:?}", keyed()),
        format!("{:?}", SendMessageRequest::text(keyed(), "Hello")),
        format!("{:?}", lookup(KEY)),
        format!("{:?}", key(KEY)),
    ];
    for text in shown {
        assert!(!text.contains(KEY) && text.contains("[REDACTED]"), "{text}");
    }
    let sent: Value = serde_json::to_value(keyed()).unwrap();
    assert_eq!(sent["usernameKey"], KEY);
    let error = support::messaging("http://127.0.0.1:9".into())
        .identities()
        .resolve("s", &lookup(KEY), options())
        .await
        .unwrap_err();
    assert_eq!(error.kind, ErrorKind::Connection);
    assert!(!format!("{error}{error:?}").contains(KEY));
}
