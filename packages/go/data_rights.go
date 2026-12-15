package polymorfa

import (
	"context"
	"io"
	"net/url"
)

type ProjectDeletionAccepted struct {
	CommandID         string `json:"commandId"`
	OperationID       string `json:"operationId"`
	Status            string `json:"status"`
	ConnectionsQueued int    `json:"connectionsQueued"`
}

type DataInventory struct {
	Scope         string           `json:"scope"`
	Locale        string           `json:"locale"`
	ActiveRegions []string         `json:"activeRegions"`
	Categories    []map[string]any `json:"categories"`
	Rights        []map[string]any `json:"rights"`
}

type DataExportPart struct {
	ID            string           `json:"id"`
	JobID         string           `json:"jobId"`
	Region        string           `json:"region"`
	Status        string           `json:"status"`
	ByteSize      *int64           `json:"byteSize"`
	ContentSHA256 *string          `json:"contentSha256"`
	RecordCount   int              `json:"recordCount"`
	FileManifest  []map[string]any `json:"fileManifest"`
	DownloadCount int              `json:"downloadCount"`
	FailureCode   *string          `json:"failureCode"`
	ReadyAt       *string          `json:"readyAt"`
	ExpiresAt     string           `json:"expiresAt"`
}

type DataExportJob struct {
	ID              string           `json:"id"`
	Scope           string           `json:"scope"`
	UserID          string           `json:"userId"`
	TeamID          *string          `json:"teamId"`
	Status          string           `json:"status"`
	Locale          string           `json:"locale"`
	FormatVersion   string           `json:"formatVersion"`
	ExpectedRegions []string         `json:"expectedRegions"`
	FailureCode     *string          `json:"failureCode"`
	CreatedAt       string           `json:"createdAt"`
	StartedAt       *string          `json:"startedAt"`
	CompletedAt     *string          `json:"completedAt"`
	ExpiresAt       string           `json:"expiresAt"`
	Parts           []DataExportPart `json:"parts"`
}

type DataExportJobList struct {
	Items []DataExportJob `json:"items"`
}

type CreateDataExportRequest struct {
	Locale string `json:"locale,omitempty"`
}

type DataExportDownloadLink struct {
	DownloadURL string  `json:"downloadUrl"`
	ExpiresAt   string  `json:"expiresAt"`
	Region      string  `json:"region"`
	ByteSize    *int64  `json:"byteSize"`
	SHA256      *string `json:"sha256"`
	SingleUse   bool    `json:"singleUse"`
}

type DataRightsRequestRecord struct {
	ID             string  `json:"id"`
	Scope          string  `json:"scope"`
	UserID         string  `json:"userId"`
	TeamID         *string `json:"teamId"`
	RequestType    string  `json:"requestType"`
	Jurisdiction   string  `json:"jurisdiction"`
	Status         string  `json:"status"`
	Details        string  `json:"details"`
	ContactEmail   string  `json:"contactEmail"`
	DueAt          string  `json:"dueAt"`
	ResolutionNote *string `json:"resolutionNote"`
	HandledByEmail *string `json:"handledByEmail"`
	HandledAt      *string `json:"handledAt"`
	CreatedAt      string  `json:"createdAt"`
	UpdatedAt      string  `json:"updatedAt"`
}

type DataRightsRequestList struct {
	Items []DataRightsRequestRecord `json:"items"`
}

type CreateDataRightsRequest struct {
	RequestType  string `json:"requestType"`
	Jurisdiction string `json:"jurisdiction,omitempty"`
	Details      string `json:"details"`
	Locale       string `json:"locale,omitempty"`
}

type DataRightsResource struct{ t *transport }

func (c *TeamClient) Data() *DataRightsResource { return &DataRightsResource{c.t} }

func (r *DataRightsResource) GetInventory(ctx context.Context, locale string, o ...RequestOptions) (Response[DataInventory], error) {
	q := url.Values{}
	setString(q, "locale", locale)
	return unwrapped[DataInventory](ctx, r.t, "GET", "/platform/data/inventory", q, nil, options(o))
}

func (r *DataRightsResource) ListExports(ctx context.Context, o ...RequestOptions) (Response[DataExportJobList], error) {
	return unwrapped[DataExportJobList](ctx, r.t, "GET", "/platform/data/exports", nil, nil, options(o))
}

func (r *DataRightsResource) CreateExport(ctx context.Context, body CreateDataExportRequest, o ...RequestOptions) (Response[DataExportJob], error) {
	return unwrapped[DataExportJob](ctx, r.t, "POST", "/platform/data/exports", nil, body, options(o))
}

func (r *DataRightsResource) GetExport(ctx context.Context, exportID string, o ...RequestOptions) (Response[DataExportJob], error) {
	return unwrapped[DataExportJob](ctx, r.t, "GET", "/platform/data/exports/"+escaped(exportID), nil, nil, options(o))
}

func (r *DataRightsResource) IssueDownloadLink(ctx context.Context, exportID, partID string, o ...RequestOptions) (Response[DataExportDownloadLink], error) {
	return unwrapped[DataExportDownloadLink](ctx, r.t, "POST", "/platform/data/exports/"+escaped(exportID)+"/parts/"+escaped(partID)+"/download-link", nil, nil, options(o))
}

func (r *DataRightsResource) DownloadPart(ctx context.Context, exportID, partID, token string, o ...RequestOptions) (Response[[]byte], error) {
	path := "/platform/data/exports/" + escaped(exportID) + "/parts/" + escaped(partID) + "/download"
	q := url.Values{}
	q.Set("token", token)
	resp, md, err := r.t.open(ctx, "GET", path, q, nil, options(o), false)
	if err != nil {
		return Response[[]byte]{}, err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return Response[[]byte]{}, err
	}
	return Response[[]byte]{Data: data, Metadata: md}, nil
}

func (r *DataRightsResource) ListRequests(ctx context.Context, o ...RequestOptions) (Response[DataRightsRequestList], error) {
	return unwrapped[DataRightsRequestList](ctx, r.t, "GET", "/platform/data/requests", nil, nil, options(o))
}

func (r *DataRightsResource) CreateRequest(ctx context.Context, body CreateDataRightsRequest, o ...RequestOptions) (Response[DataRightsRequestRecord], error) {
	return unwrapped[DataRightsRequestRecord](ctx, r.t, "POST", "/platform/data/requests", nil, body, options(o))
}
