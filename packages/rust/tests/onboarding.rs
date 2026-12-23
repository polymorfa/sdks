#[allow(dead_code)]
mod support;
use polymorfa_sdk::{onboarding::*, RequestOptions};
use serde_json::json;
#[tokio::test]
async fn embedded_signup_native_wire() {
    wire_messaging!(
        client,
        "POST",
        "/messaging/cloud-api/embedded-signup",
        Some(
            json!({"quicklinkId":"quicklink","projectId":"project","result":{"code":"code","wabaId":"waba","phoneNumberId":"number","coexistence":true,"historySync":true}})
        ),
        json!({"success":true,"data":{"stage":"ready"}}),
        client.cloud_onboarding().advance(
            &EmbeddedSignupRequest {
                quicklink_id: "quicklink".into(),
                project_id: Some("project".into()),
                result: Some(EmbeddedSignupResult {
                    code: "code".into(),
                    waba_id: "waba".into(),
                    phone_number_id: "number".into(),
                    coexistence: Some(true),
                    history_sync: Some(true)
                })
            },
            RequestOptions::default()
        )
    );
}
#[tokio::test]
async fn resolved_project_and_connection_observation_policies_native_wire() {
    wire_messaging!(
        client,
        "GET",
        "/messaging/projects/project/observation-policy",
        None,
        json!({"success":true,"data":{"projectId":"project","presenceMode":"events","typingMode":"off","labelMode":"project","quickReplyMode":"cache"}}),
        client
            .observation_policies()
            .retrieve_for_project("project", RequestOptions::default())
    );
    wire_messaging!(
        client,
        "GET",
        "/messaging/support/observation-policy",
        None,
        json!({"success":true,"data":{"connectionName":"support","projectId":"project","project":{"presenceMode":"events","typingMode":"off","labelMode":"project","quickReplyMode":"cache"},"override":{"presenceMode":"inherit","typingMode":"cache","labelMode":"events","quickReplyMode":"off"},"effective":{"presenceMode":"events","typingMode":"cache","labelMode":"events","quickReplyMode":"off"}}}),
        client
            .observation_policies()
            .retrieve_for_connection("support", RequestOptions::default())
    );
}
