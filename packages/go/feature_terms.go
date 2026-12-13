package polymorfa

import (
	"context"
	"net/url"
)

type FeatureTermsScopeKind string

const (
	FeatureTermsTeam       FeatureTermsScopeKind = "team"
	FeatureTermsProject    FeatureTermsScopeKind = "project"
	FeatureTermsCustomer   FeatureTermsScopeKind = "customer"
	FeatureTermsConnection FeatureTermsScopeKind = "connection"
)

type FeatureTermsScope struct {
	Kind FeatureTermsScopeKind `json:"kind"`
	ID   string                `json:"id"`
}
type FeatureTermsVersion struct {
	Version         string `json:"version"`
	TextDigest      string `json:"textDigest"`
	Locale          string `json:"locale"`
	Terms           string `json:"terms"`
	Withdrawal      string `json:"withdrawal"`
	SettingRevision int64  `json:"settingRevision"`
	PublishedAt     string `json:"publishedAt"`
}
type FeatureTermsAcceptance struct {
	ID          string  `json:"id"`
	Action      string  `json:"action"`
	Version     string  `json:"version"`
	AcceptedAt  *string `json:"acceptedAt"`
	WithdrawnAt *string `json:"withdrawnAt"`
	Evidence    string  `json:"evidence"`
}
type FeatureTermsWaiver struct {
	Type    string `json:"type"`
	Trigger string `json:"trigger"`
	Days    int    `json:"days"`
}
type FeatureTerms struct {
	Key           string                  `json:"key"`
	Title         string                  `json:"title"`
	Scope         FeatureTermsScope       `json:"scope"`
	AllowedScopes []FeatureTermsScopeKind `json:"allowedScopes"`
	Waiver        FeatureTermsWaiver      `json:"waiver"`
	TermsURL      string                  `json:"termsUrl"`
	Publication   string                  `json:"publication"`
	// Current is nil while the terms are pending.
	Current    *FeatureTermsVersion    `json:"current"`
	Accepted   bool                    `json:"accepted"`
	Acceptance *FeatureTermsAcceptance `json:"acceptance"`
}
type FeatureTermsList struct {
	Items []FeatureTerms `json:"items"`
}
type ListFeatureTermsParams struct {
	// ScopeKind defaults to FeatureTermsTeam.
	ScopeKind FeatureTermsScopeKind
	ScopeID   string
	// Locale is "en" (the default) or "pt-BR".
	Locale string
}

// AcceptFeatureTermsRequest repeats the version, digest and locale that List
// returned.
type AcceptFeatureTermsRequest struct {
	Scope      FeatureTermsScope `json:"scope"`
	Version    string            `json:"version"`
	TextDigest string            `json:"textDigest"`
	Locale     string            `json:"locale"`
}
type WithdrawFeatureTermsRequest struct {
	Scope FeatureTermsScope `json:"scope"`
}

// FeatureTermsResource manages the terms that some features require before they
// can be turned on.
type FeatureTermsResource struct{ t *transport }

func (c *TeamClient) FeatureTerms() *FeatureTermsResource { return &FeatureTermsResource{c.t} }
func (r *FeatureTermsResource) List(ctx context.Context, p ListFeatureTermsParams, o ...RequestOptions) (Response[FeatureTermsList], error) {
	q := url.Values{}
	setString(q, "scopeKind", string(p.ScopeKind))
	setString(q, "scopeId", p.ScopeID)
	setString(q, "locale", p.Locale)
	return unwrapped[FeatureTermsList](ctx, r.t, "GET", "/platform/feature-terms", q, nil, options(o))
}

// Accept records acceptance. It does not turn the feature on.
func (r *FeatureTermsResource) Accept(ctx context.Context, key string, b AcceptFeatureTermsRequest, o ...RequestOptions) (Response[FeatureTermsAcceptance], error) {
	return unwrapped[FeatureTermsAcceptance](ctx, r.t, "POST", "/platform/feature-terms/"+escaped(key)+"/accept", nil, b, options(o))
}

// Withdraw records a withdrawal. Data is nil when nothing was accepted.
func (r *FeatureTermsResource) Withdraw(ctx context.Context, key string, b WithdrawFeatureTermsRequest, o ...RequestOptions) (Response[*FeatureTermsAcceptance], error) {
	return unwrapped[*FeatureTermsAcceptance](ctx, r.t, "POST", "/platform/feature-terms/"+escaped(key)+"/withdraw", nil, b, options(o))
}
