#[allow(dead_code)]
mod support;
use polymorfa_sdk::{data_rights::*, RequestOptions};
use serde_json::json;

#[tokio::test]
async fn data_rights_and_project_delete() {
    wire_team!(
        client,
        "GET",
        "/platform/data/inventory?locale=pt-BR",
        None,
        json!({"data": {"scope": "team", "locale": "pt-BR", "activeRegions": ["platform", "br"]}}),
        client
            .data()
            .get_inventory(Some("pt-BR"), RequestOptions::default())
    );
    wire_team!(
        client,
        "GET",
        "/platform/data/exports",
        None,
        json!({"data": {"items": []}}),
        client.data().list_exports(RequestOptions::default())
    );
    wire_team!(
        client,
        "POST",
        "/platform/data/exports",
        Some(json!({"locale": "en"})),
        json!({"data": {"id": "exp-1", "status": "queued"}}),
        client.data().create_export(
            &CreateDataExportRequest {
                locale: Some("en".into())
            },
            RequestOptions::default()
        )
    );
    wire_team!(
        client,
        "GET",
        "/platform/data/exports/exp-1",
        None,
        json!({"data": {"id": "exp-1", "status": "ready"}}),
        client.data().get_export("exp-1", RequestOptions::default())
    );
    wire_team!(
        client,
        "POST",
        "/platform/data/exports/exp-1/parts/part-1/download-link",
        None,
        json!({"data": {"downloadUrl": "/platform/data/exports/exp-1/parts/part-1/download?token=tok", "singleUse": true}}),
        client
            .data()
            .issue_download_link("exp-1", "part-1", RequestOptions::default())
    );
    {
        let (base, server) = support::wire(
            "GET",
            "/platform/data/exports/exp-1/parts/part-1/download?token=tok",
            None,
            json!({"ok": true}),
        )
        .await;
        let client = support::team(base);
        let resp = client
            .data()
            .download_part("exp-1", "part-1", "tok", RequestOptions::default())
            .await
            .expect("download_part");
        assert!(!resp.data.is_empty());
        server.await.unwrap();
    }
    wire_team!(
        client,
        "GET",
        "/platform/data/requests",
        None,
        json!({"data": {"items": []}}),
        client.data().list_requests(RequestOptions::default())
    );
    wire_team!(
        client,
        "POST",
        "/platform/data/requests",
        Some(
            json!({"requestType": "rectification", "jurisdiction": "gdpr", "details": "Fix name"})
        ),
        json!({"data": {"id": "req-1", "status": "open"}}),
        client.data().create_request(
            &CreateDataRightsRequest {
                request_type: "rectification".into(),
                jurisdiction: Some("gdpr".into()),
                details: "Fix name".into(),
                locale: None,
            },
            RequestOptions::default(),
        )
    );
    wire_team!(
        client,
        "DELETE",
        "/platform/projects/proj-1",
        None,
        json!({"data": {"commandId": "cmd-1", "operationId": "op-1", "status": "deleting", "connectionsQueued": 1}}),
        client
            .projects()
            .delete("proj-1", RequestOptions::default())
    );
}
