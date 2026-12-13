#[allow(dead_code)]
mod support;
use polymorfa_sdk::{feature_terms::*, models::ReleaseInspectorClaimRequest, RequestOptions};
use serde_json::json;

#[tokio::test]
async fn feature_terms_list_accept_and_withdraw() {
    let acceptance = json!({"id":"acceptance","action":"accept","version":"2026-11-01","acceptedAt":"2026-11-02T00:00:00Z","withdrawnAt":null,"evidence":"explicit"});
    wire_team!(
        client,
        "GET",
        "/platform/feature-terms?scopeKind=connection&scopeId=connection&locale=pt-BR",
        None,
        json!({"data":{"items":[{"key":"calls.recording","title":"Call recording","scope":{"kind":"connection","id":"connection"},"allowedScopes":["team","connection"],"waiver":{"type":"ban_credit","trigger":"while_on","days":30},"termsUrl":"https://polymorfa.com/feature-terms","publication":"published","current":{"version":"2026-11-01","textDigest":"digest","locale":"pt-BR","terms":"Terms","withdrawal":"Withdrawal","settingRevision":2,"publishedAt":"2026-11-01T00:00:00Z"},"accepted":true,"acceptance":acceptance},{"key":"later","title":"Later","scope":{"kind":"later_scope","id":"team"},"allowedScopes":[],"waiver":{"type":"none","trigger":"none","days":0},"termsUrl":"https://polymorfa.com/feature-terms","publication":"pending","current":null,"accepted":false,"acceptance":null}]}}),
        client.feature_terms().list(
            &ListFeatureTermsParams {
                scope_kind: Some(FeatureTermsScopeKind::Connection),
                scope_id: Some("connection".into()),
                locale: Some(FeatureTermsLocale::PtBr)
            },
            RequestOptions::default()
        )
    );
    let scope = FeatureTermsScope {
        kind: FeatureTermsScopeKind::Team,
        id: "team".into(),
    };
    wire_team!(
        client,
        "POST",
        "/platform/feature-terms/calls.recording/accept",
        Some(
            json!({"scope":{"kind":"team","id":"team"},"version":"2026-11-01","textDigest":"digest","locale":"en"})
        ),
        json!({"data":acceptance}),
        client.feature_terms().accept(
            "calls.recording",
            &AcceptFeatureTermsRequest {
                scope: scope.clone(),
                version: "2026-11-01".into(),
                text_digest: "digest".into(),
                locale: FeatureTermsLocale::En
            },
            RequestOptions::default()
        )
    );
    wire_team!(
        client,
        "POST",
        "/platform/feature-terms/calls.recording/withdraw",
        Some(json!({"scope":{"kind":"team","id":"team"}})),
        json!({"data":null}),
        client.feature_terms().withdraw(
            "calls.recording",
            &WithdrawFeatureTermsRequest { scope },
            RequestOptions::default()
        )
    );
}

#[tokio::test]
async fn inspector_claim_release_sends_the_expected_claim() {
    wire_team!(
        client,
        "POST",
        "/platform/connections/connection%2Fone/inspector/claim/release",
        Some(json!({"expectedClaimedAt":"2026-11-01T00:00:00Z"})),
        json!({"data":{"released":true}}),
        client.connections().release_inspector_claim(
            "connection/one",
            &ReleaseInspectorClaimRequest {
                expected_claimed_at: Some("2026-11-01T00:00:00Z".into())
            },
            RequestOptions::default()
        )
    );
}
