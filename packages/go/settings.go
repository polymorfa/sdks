package polymorfa

import (
	"context"
	"encoding/json"
	"net/url"
)

// Nullable separates an omitted pointer field from an explicit JSON null.
type Nullable[T any] struct{ Value *T }

func (n Nullable[T]) MarshalJSON() ([]byte, error)  { return json.Marshal(n.Value) }
func (n *Nullable[T]) UnmarshalJSON(b []byte) error { return json.Unmarshal(b, &n.Value) }

type QuickLinkSettings struct {
	ID                  string   `json:"id"`
	ProjectID           *string  `json:"projectId"`
	Enabled             bool     `json:"enabled"`
	SuccessCallbackURL  *string  `json:"successCallbackUrl"`
	FailureCallbackURL  *string  `json:"failureCallbackUrl"`
	BusinessName        *string  `json:"businessName"`
	Headline            *string  `json:"headline"`
	Description         *string  `json:"description"`
	SuccessMessage      *string  `json:"successMessage"`
	SupportURL          *string  `json:"supportUrl"`
	PrivacyURL          *string  `json:"privacyUrl"`
	TermsURL            *string  `json:"termsUrl"`
	Accent              *string  `json:"accent"`
	Theme               string   `json:"theme"`
	HideWatermark       bool     `json:"hideWatermark"`
	AllowPhoneChange    bool     `json:"allowPhoneChange"`
	Shape               *string  `json:"shape"`
	RadiusPx            *int     `json:"radiusPx"`
	LogoMode            string   `json:"logoMode"`
	LogoStorageID       *string  `json:"logoStorageId"`
	LogoSourceStorageID *string  `json:"logoSourceStorageId"`
	LogoURL             *string  `json:"logoUrl"`
	HistorySync         string   `json:"historySync"`
	Methods             []string `json:"methods"`
	DefaultMethod       *string  `json:"defaultMethod"`
	CreatedAt           int64    `json:"createdAt"`
	UpdatedAt           int64    `json:"updatedAt"`
}
type UpdateQuickLinkSettingsRequest struct {
	Enabled             *bool               `json:"enabled,omitempty"`
	SuccessCallbackURL  *Nullable[string]   `json:"successCallbackUrl,omitempty"`
	FailureCallbackURL  *Nullable[string]   `json:"failureCallbackUrl,omitempty"`
	BusinessName        *Nullable[string]   `json:"businessName,omitempty"`
	Headline            *Nullable[string]   `json:"headline,omitempty"`
	Description         *Nullable[string]   `json:"description,omitempty"`
	SuccessMessage      *Nullable[string]   `json:"successMessage,omitempty"`
	SupportURL          *Nullable[string]   `json:"supportUrl,omitempty"`
	PrivacyURL          *Nullable[string]   `json:"privacyUrl,omitempty"`
	TermsURL            *Nullable[string]   `json:"termsUrl,omitempty"`
	Accent              *Nullable[string]   `json:"accent,omitempty"`
	Theme               string              `json:"theme,omitempty"`
	HideWatermark       *bool               `json:"hideWatermark,omitempty"`
	AllowPhoneChange    *bool               `json:"allowPhoneChange,omitempty"`
	Shape               *Nullable[string]   `json:"shape,omitempty"`
	RadiusPx            *Nullable[int]      `json:"radiusPx,omitempty"`
	LogoMode            string              `json:"logoMode,omitempty"`
	LogoStorageID       *Nullable[string]   `json:"logoStorageId,omitempty"`
	LogoSourceStorageID *Nullable[string]   `json:"logoSourceStorageId,omitempty"`
	HistorySync         string              `json:"historySync,omitempty"`
	Methods             *Nullable[[]string] `json:"methods,omitempty"`
	DefaultMethod       *Nullable[string]   `json:"defaultMethod,omitempty"`
}
type QuickLinkSettingsResource struct {
	t         *transport
	projectID string
}

func (c *TeamClient) QuickLinkSettings() *QuickLinkSettingsResource {
	return &QuickLinkSettingsResource{t: c.t}
}
func (c *ProjectClient) QuickLinkSettings() *QuickLinkSettingsResource {
	return &QuickLinkSettingsResource{c.t, c.projectID}
}
func (r *QuickLinkSettingsResource) Retrieve(ctx context.Context, o ...RequestOptions) (Response[*QuickLinkSettings], error) {
	q := url.Values{}
	setString(q, "projectId", r.projectID)
	wire, err := request[Envelope[*QuickLinkSettings]](ctx, r.t, "GET", "/platform/quicklink", q, nil, options(o))
	return Response[*QuickLinkSettings]{wire.Data.Data, wire.Metadata}, err
}
func (r *QuickLinkSettingsResource) Update(ctx context.Context, b UpdateQuickLinkSettingsRequest, o ...RequestOptions) (Response[QuickLinkSettings], error) {
	body := struct {
		UpdateQuickLinkSettingsRequest
		ProjectID string `json:"projectId,omitempty"`
	}{b, r.projectID}
	return unwrapped[QuickLinkSettings](ctx, r.t, "PUT", "/platform/quicklink", nil, body, options(o))
}

type ConnectionConfigurationResource struct {
	t         *transport
	projectID string
}

func (c *TeamClient) ConnectionConfiguration() *ConnectionConfigurationResource {
	return &ConnectionConfigurationResource{t: c.t}
}
func (c *ProjectClient) ConnectionConfiguration() *ConnectionConfigurationResource {
	return &ConnectionConfigurationResource{c.t, c.projectID}
}
func (r *ConnectionConfigurationResource) Retrieve(ctx context.Context, o ...RequestOptions) (Response[ConnectionConfigurationView], error) {
	q := url.Values{}
	setString(q, "projectId", r.projectID)
	return unwrapped[ConnectionConfigurationView](ctx, r.t, "GET", "/platform/connection-configuration", q, nil, options(o))
}
func (r *ConnectionConfigurationResource) Update(ctx context.Context, b UpdateConnectionRequest, o ...RequestOptions) (Response[ConnectionConfigurationView], error) {
	intent, err := configurationIntent(b)
	if err != nil {
		return Response[ConnectionConfigurationView]{}, err
	}
	body := struct {
		UpdateConnectionRequest
		ProjectID string `json:"projectId,omitempty"`
	}{b, r.projectID}
	return unwrapped[ConnectionConfigurationView](ctx, r.t, "PUT", "/platform/connection-configuration", nil, body, deliveryOptions(options(o), intent))
}

// PlatformPayload is an open JSON object the API does not describe further.
// Strict resource schemas use their own handwritten request/response structs.
type PlatformPayload map[string]json.RawMessage

// optionalPayload omits the request body for a nil PlatformPayload. Passing
// the nil map itself would send JSON null, which the API rejects because an
// optional body must be an object or absent.
func optionalPayload(b PlatformPayload) any {
	if b == nil {
		return nil
	}
	return b
}

type PlatformMedia struct{ t *transport }

func (c *TeamClient) Media() *PlatformMedia { return &PlatformMedia{c.t} }

// Retrieve returns a short-lived URL for the stored file.
func (r *PlatformMedia) Retrieve(ctx context.Context, id string, o ...RequestOptions) (Response[Envelope[string]], error) {
	return request[Envelope[string]](ctx, r.t, "GET", "/platform/media/"+escaped(id), nil, nil, options(o))
}
func (r *PlatformMedia) Delete(ctx context.Context, id string, o ...RequestOptions) (Response[Envelope[PlatformPayload]], error) {
	return request[Envelope[PlatformPayload]](ctx, r.t, "DELETE", "/platform/media/"+escaped(id), nil, nil, options(o))
}

// CreateUpload returns the URL to send the file to.
func (r *PlatformMedia) CreateUpload(ctx context.Context, b PlatformPayload, o ...RequestOptions) (Response[Envelope[string]], error) {
	return request[Envelope[string]](ctx, r.t, "POST", "/platform/media/uploads", nil, optionalPayload(b), options(o))
}
