//! Terms that some features require before they can be turned on.
use crate::{
    models::DataEnvelope,
    transport::{encode, HttpTransport},
    ApiResponse, RequestOptions, Result,
};
use reqwest::Method;
use serde::{Deserialize, Serialize};

macro_rules! wire_enum{($(#[$meta:meta])* $name:ident{$($variant:ident=$wire:literal),*$(,)?})=>{$(#[$meta])* #[derive(Clone,Debug,PartialEq,Eq,Serialize,Deserialize)]#[non_exhaustive] pub enum $name {$(#[serde(rename=$wire)]$variant,)+ #[doc="A value newer than this SDK."] #[serde(untagged)] Unrecognized(String)}}}
wire_enum!(FeatureTermsScopeKind{Team="team",Project="project",Customer="customer",Connection="connection"});
wire_enum!(FeatureTermsLocale{En="en",PtBr="pt-BR"});
wire_enum!(FeatureTermsAction{Accept="accept",Withdraw="withdraw"});
wire_enum!(FeatureTermsEvidence{Explicit="explicit",Legacy="legacy"});
wire_enum!(FeatureTermsPublication{Pending="pending",Published="published"});
wire_enum!(FeatureTermsWaiverType{None="none",BanCredit="ban_credit"});
wire_enum!(FeatureTermsWaiverTrigger{None="none",WhileOn="while_on",PerUse="per_use"});

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct FeatureTermsScope {
    pub kind: FeatureTermsScopeKind,
    pub id: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeatureTermsVersion {
    pub version: String,
    pub text_digest: String,
    pub locale: FeatureTermsLocale,
    pub terms: String,
    pub withdrawal: String,
    pub setting_revision: i64,
    pub published_at: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeatureTermsAcceptance {
    pub id: String,
    pub action: FeatureTermsAction,
    pub version: String,
    pub accepted_at: Option<String>,
    pub withdrawn_at: Option<String>,
    pub evidence: FeatureTermsEvidence,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FeatureTermsWaiver {
    #[serde(rename = "type")]
    pub waiver_type: FeatureTermsWaiverType,
    pub trigger: FeatureTermsWaiverTrigger,
    pub days: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeatureTerms {
    pub key: String,
    pub title: String,
    pub scope: FeatureTermsScope,
    pub allowed_scopes: Vec<FeatureTermsScopeKind>,
    pub waiver: FeatureTermsWaiver,
    pub terms_url: String,
    pub publication: FeatureTermsPublication,
    /// `None` while the terms are pending.
    pub current: Option<FeatureTermsVersion>,
    pub accepted: bool,
    pub acceptance: Option<FeatureTermsAcceptance>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FeatureTermsList {
    pub items: Vec<FeatureTerms>,
}
#[derive(Clone, Debug, Default)]
pub struct ListFeatureTermsParams {
    /// Defaults to the team.
    pub scope_kind: Option<FeatureTermsScopeKind>,
    pub scope_id: Option<String>,
    /// Defaults to English.
    pub locale: Option<FeatureTermsLocale>,
}
/// Send the version, digest and locale returned by `list`.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AcceptFeatureTermsRequest {
    pub scope: FeatureTermsScope,
    pub version: String,
    pub text_digest: String,
    pub locale: FeatureTermsLocale,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WithdrawFeatureTermsRequest {
    pub scope: FeatureTermsScope,
}

fn wire<T: Serialize>(value: &T) -> Option<String> {
    serde_json::to_value(value).ok()?.as_str().map(Into::into)
}
pub struct FeatureTermsResource<'a>(pub(crate) &'a HttpTransport);
impl FeatureTermsResource<'_> {
    /// List terms and whether this scope accepted them.
    pub async fn list(
        &self,
        params: &ListFeatureTermsParams,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<FeatureTermsList>>> {
        let query: Vec<_> = [
            ("scopeKind", params.scope_kind.as_ref().and_then(wire)),
            ("scopeId", params.scope_id.clone()),
            ("locale", params.locale.as_ref().and_then(wire)),
        ]
        .into_iter()
        .filter_map(|(key, value)| Some((key, value?)))
        .collect();
        self.0
            .request::<_, ()>(
                Method::GET,
                "/platform/feature-terms",
                &query,
                None,
                options,
            )
            .await
    }
    /// Record acceptance. This does not turn the feature on.
    pub async fn accept(
        &self,
        key: &str,
        body: &AcceptFeatureTermsRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<FeatureTermsAcceptance>>> {
        let path = format!("/platform/feature-terms/{}/accept", encode(key));
        self.0
            .request(Method::POST, &path, &[], Some(body), options)
            .await
    }
    /// Record a withdrawal. `data` is `None` when nothing was accepted.
    pub async fn withdraw(
        &self,
        key: &str,
        body: &WithdrawFeatureTermsRequest,
        options: RequestOptions,
    ) -> Result<ApiResponse<DataEnvelope<Option<FeatureTermsAcceptance>>>> {
        let path = format!("/platform/feature-terms/{}/withdraw", encode(key));
        self.0
            .request(Method::POST, &path, &[], Some(body), options)
            .await
    }
}
