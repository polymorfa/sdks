#[allow(dead_code)]
mod support;
use polymorfa_sdk::RequestOptions;
use serde_json::json;

#[tokio::test]
async fn project_delete() {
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
