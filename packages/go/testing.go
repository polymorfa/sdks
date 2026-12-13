package polymorfa

import (
	"context"
	"net/url"
	"strconv"
)

type TestingConfiguration struct {
	Profile *struct {
		Name   string `json:"name,omitempty"`
		Status string `json:"status,omitempty"`
	} `json:"profile,omitempty"`
	AccountType      WhatsAppAccountType    `json:"accountType,omitempty"`
	PrimaryPlatform  TestingPrimaryPlatform `json:"primaryPlatform,omitempty"`
	ReplyBehavior    string                 `json:"replyBehavior,omitempty"`
	FailureScenario  string                 `json:"failureScenario,omitempty"`
	HistoryFixtureID string                 `json:"historyFixtureId,omitempty"`
}
type TestingHistoryMessage struct {
	ID          string `json:"id"`
	SenderPhone string `json:"senderPhone"`
	Text        string `json:"text"`
	Timestamp   int64  `json:"timestamp"`
	FromMe      bool   `json:"fromMe"`
}
type TestEventOverrides struct {
	Text              string `json:"text,omitempty"`
	From              string `json:"from,omitempty"`
	PushName          string `json:"pushName,omitempty"`
	MediaType         string `json:"mediaType,omitempty"`
	Caption           string `json:"caption,omitempty"`
	AckStatus         string `json:"ackStatus,omitempty"`
	MessageID         string `json:"messageId,omitempty"`
	FailureReason     string `json:"failureReason,omitempty"`
	Video             *bool  `json:"video,omitempty"`
	DurationSeconds   *int   `json:"durationSeconds,omitempty"`
	CallEndReason     string `json:"callEndReason,omitempty"`
	RestrictionActive *bool  `json:"restrictionActive,omitempty"`
	Status            string `json:"status,omitempty"`
	StatusReason      string `json:"statusReason,omitempty"`
	TemplateName      string `json:"templateName,omitempty"`
	TemplateStatus    string `json:"templateStatus,omitempty"`
	Reason            string `json:"reason,omitempty"`
}
type TriggerTestEventRequest struct {
	Event          string              `json:"event"`
	Overrides      *TestEventOverrides `json:"overrides,omitempty"`
	FromConnection string              `json:"fromConnection,omitempty"`
}
type TriggerTestEventResult struct {
	Event      string  `json:"event"`
	Connection string  `json:"connection"`
	Delivery   string  `json:"delivery"`
	EventID    *string `json:"eventId"`
	Source     string  `json:"source"`
}
type TestEventFixtureInfo struct {
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Overrides   []string `json:"overrides"`
}
type TestingPhone struct {
	Connection string `json:"connection"`
	Phone      string `json:"phone"`
	Online     bool   `json:"online"`
	Devices    []struct {
		DeviceID int `json:"deviceId"`
	} `json:"devices"`
}
type SendTestingPhoneMessageRequest struct {
	To   string `json:"to"`
	Text string `json:"text"`
}
type SendTestingPhoneMessageResult struct {
	Connection string  `json:"connection"`
	To         string  `json:"to"`
	MessageID  *string `json:"messageId"`
}
type UnlinkTestingPhoneDeviceResult struct {
	Connection string `json:"connection"`
	DeviceID   int    `json:"deviceId"`
	Unlinked   bool   `json:"unlinked"`
}

// TestingConnection reports a Test Connection's method, tier and the Testing
// calls it accepts.
type TestingConnection struct {
	Connection string   `json:"connection"`
	Method     string   `json:"method"`
	Tier       string   `json:"tier"`
	Actions    []string `json:"actions"`
}
type TestingHistoryFixture struct {
	FixtureID string `json:"fixtureId"`
}
type TestEventFixtures struct {
	Fixtures []TestEventFixtureInfo `json:"fixtures"`
}

// TestingCloudError carries a Meta error code. Title is set on responses only.
type TestingCloudError struct {
	Code  int    `json:"code"`
	Title string `json:"title,omitempty"`
}

// Meta error codes a Test Connection can return.
const (
	TestingCloudUndeliverable       = 131026
	TestingCloudWindowClosed        = 131047
	TestingCloudEngagementLimited   = 131049
	TestingCloudUnsupportedMessage  = 131051
	TestingCloudExperimentExclusion = 130472
)

type TestingCloudDeliveryOverride struct {
	OverrideID string             `json:"overrideId"`
	To         string             `json:"to"`
	Outcome    string             `json:"outcome"`
	Error      *TestingCloudError `json:"error,omitempty"`
	ExpiresAt  string             `json:"expiresAt"`
}
type TestingCloudOutboundMessage struct {
	MessageID  string             `json:"messageId"`
	To         string             `json:"to"`
	Type       string             `json:"type"`
	Text       string             `json:"text,omitempty"`
	Status     string             `json:"status"`
	HandledBy  string             `json:"handledBy"`
	OverrideID string             `json:"overrideId,omitempty"`
	Error      *TestingCloudError `json:"error,omitempty"`
	CreatedAt  string             `json:"createdAt"`
	UpdatedAt  string             `json:"updatedAt"`
}

// TestingCloudMessage is a message in either direction. Direction "inbound"
// sets From; "outbound" sets To and may set OverrideID and Error.
type TestingCloudMessage struct {
	Direction  string             `json:"direction"`
	MessageID  string             `json:"messageId"`
	From       string             `json:"from,omitempty"`
	To         string             `json:"to,omitempty"`
	Type       string             `json:"type"`
	Text       string             `json:"text,omitempty"`
	Status     string             `json:"status"`
	HandledBy  string             `json:"handledBy"`
	OverrideID string             `json:"overrideId,omitempty"`
	Error      *TestingCloudError `json:"error,omitempty"`
	CreatedAt  string             `json:"createdAt"`
	UpdatedAt  string             `json:"updatedAt"`
}

// TestingCloud is the simulated Cloud API side of a Test Connection.
type TestingCloud struct {
	Connection     string                         `json:"connection"`
	BusinessNumber string                         `json:"businessNumber"`
	Method         string                         `json:"method"`
	Overrides      []TestingCloudDeliveryOverride `json:"overrides"`
	// Messages holds the newest outbound messages, oldest first.
	Messages     []TestingCloudOutboundMessage `json:"messages"`
	FailureCodes []TestingCloudError           `json:"failureCodes,omitempty"`
}

// TestingCloudPage is one page. Pass NextCursor as After to read the next one.
type TestingCloudPage[T any] struct {
	Data       []T     `json:"data"`
	NextCursor *string `json:"nextCursor"`
}
type TestingCloudPageParams struct {
	After string
	Limit int
}
type TestingCloudMessagesParams struct {
	TestingCloudPageParams
	// Customer keeps only messages with this number, in E.164 format.
	Customer string
}
type TestingCloudTextMessage struct {
	// Type is "text".
	Type string `json:"type"`
	Text string `json:"text"`
}
type TestingCloudInboundRequest struct {
	// From is the simulated customer, in E.164 format.
	From    string                  `json:"from"`
	Message TestingCloudTextMessage `json:"message"`
}
type TestingCloudInbound struct {
	MessageID  string `json:"messageId"`
	AcceptedAt string `json:"acceptedAt"`
}
type TestingCloudDeliveryOverrideRequest struct {
	To string `json:"to"`
	// Outcome "hold" keeps the message at "sent". "fail" rejects it with Error.
	Outcome string             `json:"outcome"`
	Error   *TestingCloudError `json:"error,omitempty"`
	// ExpiresInSeconds is 1 to 3600. The default is 600.
	ExpiresInSeconds int `json:"expiresInSeconds,omitempty"`
}
type TestingCloudStatusRequest struct {
	// Status is "delivered", "read" or "failed". "failed" requires Error.
	Status string             `json:"status"`
	Error  *TestingCloudError `json:"error,omitempty"`
}

// Testing controls Test Connections. Every call names the project and one of
// its Test Connections; a real Connection returns resource_not_found.
type Testing struct{ t *transport }

func (c *MessagingClient) Testing() *Testing { return &Testing{c.t} }
func testingProjectPath(projectID string) string {
	return "/messaging/testing/projects/" + escaped(projectID)
}
func testingConnectionPath(projectID, connection string) string {
	return testingProjectPath(projectID) + "/connections/" + escaped(connection)
}
func testingPhonePath(projectID, connection string) string {
	return testingConnectionPath(projectID, connection) + "/phone"
}
func testingCloudPath(projectID, connection string) string {
	return testingConnectionPath(projectID, connection) + "/cloud"
}
func testingOutboundPath(projectID, connection, messageID string) string {
	return testingCloudPath(projectID, connection) + "/outbound/" + escaped(messageID)
}
func testingRequest[T any](ctx context.Context, t *transport, method, path string, q url.Values, body any, o []RequestOptions) (Response[T], error) {
	if err := serverOnly(t); err != nil {
		return Response[T]{}, err
	}
	return request[T](ctx, t, method, path, q, body, options(o))
}

// GetConnection reads a Test Connection's method, tier and the calls it accepts.
func (r *Testing) GetConnection(ctx context.Context, projectID, connection string, o ...RequestOptions) (Response[TestingConnection], error) {
	return testingRequest[TestingConnection](ctx, r.t, "GET", testingConnectionPath(projectID, connection), nil, nil, o)
}
func (r *Testing) CreateHistoryFixture(ctx context.Context, projectID string, messages []TestingHistoryMessage, o ...RequestOptions) (Response[TestingHistoryFixture], error) {
	if messages == nil {
		messages = []TestingHistoryMessage{}
	}
	return testingRequest[TestingHistoryFixture](ctx, r.t, "POST", testingProjectPath(projectID)+"/scenarios/history-fixtures", nil, struct {
		Messages []TestingHistoryMessage `json:"messages"`
	}{messages}, o)
}

// TriggerEvent fires a named test event. Generated events reach webhooks and
// event history with source "test". Set FromConnection on a message.received
// request to send a simulated message from another Test Connection instead.
// Pass an idempotency key to make retries safe.
func (r *Testing) TriggerEvent(ctx context.Context, projectID, connection string, b TriggerTestEventRequest, o ...RequestOptions) (Response[TriggerTestEventResult], error) {
	return testingRequest[TriggerTestEventResult](ctx, r.t, "POST", testingConnectionPath(projectID, connection)+"/events", nil, b, o)
}

// ListEventFixtures lists test-event fixtures and the overrides each accepts.
func (r *Testing) ListEventFixtures(ctx context.Context, projectID string, o ...RequestOptions) (Response[TestEventFixtures], error) {
	return testingRequest[TestEventFixtures](ctx, r.t, "GET", testingProjectPath(projectID)+"/scenarios/event-fixtures", nil, nil, o)
}

// GetPhone reads the simulated phone: whether it is online and its companions.
func (r *Testing) GetPhone(ctx context.Context, projectID, connection string, o ...RequestOptions) (Response[TestingPhone], error) {
	if err := serverOnly(r.t); err != nil {
		return Response[TestingPhone]{}, err
	}
	return endpointBare[TestingPhone](ctx, r.t, "GET", testingPhonePath(projectID, connection), nil, nil, options(o), 200)
}

// SendPhoneMessage sends a text from the simulated phone to another connected
// Test Connection in the same project. It does not retry unless the request
// sets MaxNetworkRetries.
func (r *Testing) SendPhoneMessage(ctx context.Context, projectID, connection string, b SendTestingPhoneMessageRequest, o ...RequestOptions) (Response[SendTestingPhoneMessageResult], error) {
	if err := serverOnly(r.t); err != nil {
		return Response[SendTestingPhoneMessageResult]{}, err
	}
	return endpointBare[SendTestingPhoneMessageResult](ctx, r.t, "POST", testingPhonePath(projectID, connection)+"/messages", nil, b, appendOnce(options(o)), 202)
}

// UnlinkPhoneDevice unlinks a companion, as a person would from Linked devices.
// The phone itself (device 0) cannot be unlinked.
func (r *Testing) UnlinkPhoneDevice(ctx context.Context, projectID, connection string, id int, o ...RequestOptions) (Response[UnlinkTestingPhoneDeviceResult], error) {
	if err := serverOnly(r.t); err != nil {
		return Response[UnlinkTestingPhoneDeviceResult]{}, err
	}
	if id < 1 || id > 99 {
		return Response[UnlinkTestingPhoneDeviceResult]{}, validation("deviceId must be between 1 and 99.")
	}
	return endpointBare[UnlinkTestingPhoneDeviceResult](ctx, r.t, "POST", testingPhonePath(projectID, connection)+"/devices/"+strconv.Itoa(id)+"/unlink", nil, nil, options(o), 200)
}

// SetAccountMode changes a Test Connection's mode. A change unlinks every
// companion.
func (r *Testing) SetAccountMode(ctx context.Context, projectID, connection string, input TestingAccountModeRequest, o ...RequestOptions) (Response[TestingAccountMode], error) {
	if err := serverOnly(r.t); err != nil {
		return Response[TestingAccountMode]{}, err
	}
	if err := contractText(connection, "connection", 1, 256); err != nil {
		return Response[TestingAccountMode]{}, err
	}
	if err := validateTestingMode(input.AccountType, input.PrimaryPlatform, true); err != nil {
		return Response[TestingAccountMode]{}, err
	}
	return endpointBare[TestingAccountMode](ctx, r.t, "PUT", testingPhonePath(projectID, connection)+"/account-mode", nil, input, options(o), 200)
}

// GetCloud reads the simulated Cloud API: recent messages and delivery
// overrides.
func (r *Testing) GetCloud(ctx context.Context, projectID, connection string, o ...RequestOptions) (Response[TestingCloud], error) {
	return testingRequest[TestingCloud](ctx, r.t, "GET", testingCloudPath(projectID, connection), nil, nil, o)
}
func (p TestingCloudPageParams) query() url.Values {
	q := url.Values{}
	setString(q, "after", p.After)
	setInt(q, "limit", p.Limit)
	return q
}

// ListCloudMessages lists messages in both directions, oldest first. With
// Customer set, a page can hold fewer than Limit messages; continue while
// NextCursor is set.
func (r *Testing) ListCloudMessages(ctx context.Context, projectID, connection string, p TestingCloudMessagesParams, o ...RequestOptions) (Response[TestingCloudPage[TestingCloudMessage]], error) {
	q := p.query()
	setString(q, "customer", p.Customer)
	return testingRequest[TestingCloudPage[TestingCloudMessage]](ctx, r.t, "GET", testingCloudPath(projectID, connection)+"/messages", q, nil, o)
}

// ListCloudOutbound lists messages the Test Connection sent.
func (r *Testing) ListCloudOutbound(ctx context.Context, projectID, connection string, p TestingCloudPageParams, o ...RequestOptions) (Response[TestingCloudPage[TestingCloudOutboundMessage]], error) {
	return testingRequest[TestingCloudPage[TestingCloudOutboundMessage]](ctx, r.t, "GET", testingCloudPath(projectID, connection)+"/outbound", p.query(), nil, o)
}
func (r *Testing) GetCloudOutbound(ctx context.Context, projectID, connection, messageID string, o ...RequestOptions) (Response[TestingCloudOutboundMessage], error) {
	return testingRequest[TestingCloudOutboundMessage](ctx, r.t, "GET", testingOutboundPath(projectID, connection, messageID), nil, nil, o)
}

// SetCloudOutboundStatus moves a message forward to "delivered" or "read", or a
// held one to "failed".
func (r *Testing) SetCloudOutboundStatus(ctx context.Context, projectID, connection, messageID string, b TestingCloudStatusRequest, o ...RequestOptions) (Response[TestingCloudOutboundMessage], error) {
	return testingRequest[TestingCloudOutboundMessage](ctx, r.t, "POST", testingOutboundPath(projectID, connection, messageID)+"/status", nil, b, o)
}

// SendCloudInbound sends a message from a simulated customer to the Test
// Connection. Pass an idempotency key to make retries safe.
func (r *Testing) SendCloudInbound(ctx context.Context, projectID, connection string, b TestingCloudInboundRequest, o ...RequestOptions) (Response[TestingCloudInbound], error) {
	return testingRequest[TestingCloudInbound](ctx, r.t, "POST", testingCloudPath(projectID, connection)+"/inbound", nil, b, o)
}

// CreateCloudDeliveryOverride holds or fails the next accepted message to one
// number.
func (r *Testing) CreateCloudDeliveryOverride(ctx context.Context, projectID, connection string, b TestingCloudDeliveryOverrideRequest, o ...RequestOptions) (Response[TestingCloudDeliveryOverride], error) {
	return testingRequest[TestingCloudDeliveryOverride](ctx, r.t, "POST", testingCloudPath(projectID, connection)+"/delivery-overrides", nil, b, o)
}

// DeleteCloudDeliveryOverride removes a waiting override. The API returns no
// content.
func (r *Testing) DeleteCloudDeliveryOverride(ctx context.Context, projectID, connection, overrideID string, o ...RequestOptions) (Response[struct{}], error) {
	return testingRequest[struct{}](ctx, r.t, "DELETE", testingCloudPath(projectID, connection)+"/delivery-overrides/"+escaped(overrideID), nil, nil, o)
}

type EmbeddedSignupResult struct {
	Code          string `json:"code"`
	WABAID        string `json:"wabaId"`
	PhoneNumberID string `json:"phoneNumberId"`
	Coexistence   *bool  `json:"coexistence,omitempty"`
	HistorySync   *bool  `json:"historySync,omitempty"`
}
type EmbeddedSignupRequest struct {
	QuickLinkID string                `json:"quicklinkId"`
	ProjectID   string                `json:"projectId,omitempty"`
	Result      *EmbeddedSignupResult `json:"result,omitempty"`
}
type CloudOnboarding struct{ t *transport }

func (c *MessagingClient) CloudOnboarding() *CloudOnboarding { return &CloudOnboarding{c.t} }
func (r *CloudOnboarding) Advance(ctx context.Context, b EmbeddedSignupRequest, o ...RequestOptions) (Response[Envelope[struct {
	Stage string `json:"stage"`
}]], error) {
	if err := serverOnly(r.t); err != nil {
		return Response[Envelope[struct {
			Stage string `json:"stage"`
		}]]{}, err
	}
	return request[Envelope[struct {
		Stage string `json:"stage"`
	}]](ctx, r.t, "POST", "/messaging/cloud-api/embedded-signup", nil, b, options(o))
}
