package polymorfa

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/url"
	"regexp"
	"unicode/utf16"
)

// Lowercase is refused because WhatsApp never uppercases a key.
var usernameKeyPattern = regexp.MustCompile(`^(?:[0-9]{4}|[A-Z0-9]{6})$`)

// UsernameKey protects a WhatsApp username: 4 digits, or 6 uppercase letters
// and digits. It is a credential, so fmt and log print a placeholder. JSON
// encoding keeps the value.
type UsernameKey string

func (UsernameKey) String() string   { return "UsernameKey[redacted]" }
func (UsernameKey) GoString() string { return "UsernameKey[redacted]" }

// Format hides the key for every verb, including %x and %d.
func (k UsernameKey) Format(s fmt.State, _ rune) { io.WriteString(s, k.String()) }

// Messages name the field and never the value.
func usernameError(field, message string) error {
	return &Error{Kind: ValidationError, Code: "invalid_parameter", Field: field, Message: message}
}

func validateUsername(field, value string) error {
	if n := len(utf16.Encode([]rune(value))); n < 3 || n > 35 {
		return usernameError(field, "A username has 3 to 35 characters.")
	}
	return nil
}

func validateUsernameKey(field, value string) error {
	if !usernameKeyPattern.MatchString(value) {
		return usernameError(field, "A username key is 4 digits, or 6 uppercase letters and digits.")
	}
	return nil
}

// validateConversation applies the API's rules for selecting a conversation.
func validateConversation(c ConversationReference) error {
	if c.UsernameKey != "" {
		if c.Username == "" {
			return usernameError("conversation.usernameKey", "A username key requires a username.")
		}
		if err := validateUsernameKey("conversation.usernameKey", string(c.UsernameKey)); err != nil {
			return err
		}
	}
	if c.ID != "" || c.PhoneNumber != "" || c.BSUID != "" {
		return nil
	}
	if c.Username == "" {
		return validation("A conversation ID, phoneNumber, BSUID or username is required.")
	}
	return validateUsername("conversation.username", c.Username)
}

// withoutUsernameKey removes a key from the URL that net/http puts in its error.
func withoutUsernameKey(err error) error {
	var failed *url.Error
	if !errors.As(err, &failed) {
		return err
	}
	target, parseErr := url.Parse(failed.URL)
	if parseErr != nil || !target.Query().Has("usernameKey") {
		return err
	}
	query := target.Query()
	query.Set("usernameKey", "redacted")
	target.RawQuery = query.Encode()
	return &url.Error{Op: failed.Op, URL: target.String(), Err: failed.Err}
}

// OwnUsername is the Connection's own username. The key is never returned.
type OwnUsername struct {
	// Username is nil when the Connection has none.
	Username *string `json:"username"`
	// State is the state WhatsApp reports, such as "ACTIVE" or "RESERVED".
	State *string `json:"state"`
	// HasKey reports whether people need a username key to find the Connection.
	HasKey bool `json:"hasKey"`
}
type UsernameAvailability struct {
	Available bool `json:"available"`
	// Suggestions are available alternatives from WhatsApp.
	Suggestions []string `json:"suggestions"`
}

func usernamePath(s string) string { return profilePath(s) + "/username" }

// GetUsername reads the Connection's own username and whether a key protects it.
func (r *Profile) GetUsername(ctx context.Context, s string, o ...RequestOptions) (Response[Envelope[OwnUsername]], error) {
	return request[Envelope[OwnUsername]](ctx, r.t, "GET", usernamePath(s), nil, nil, options(o))
}

// CheckUsername reports whether the Connection can use a username.
func (r *Profile) CheckUsername(ctx context.Context, s, username string, o ...RequestOptions) (Response[Envelope[UsernameAvailability]], error) {
	if err := validateUsername("username", username); err != nil {
		return Response[Envelope[UsernameAvailability]]{}, err
	}
	return request[Envelope[UsernameAvailability]](ctx, r.t, "GET", usernamePath(s)+"/availability", url.Values{"username": {username}}, nil, options(o))
}

// SetUsername sets or changes the Connection's username.
func (r *Profile) SetUsername(ctx context.Context, s, username string, o ...RequestOptions) (Response[Success], error) {
	if err := validateUsername("username", username); err != nil {
		return Response[Success]{}, err
	}
	return request[Success](ctx, r.t, "PUT", usernamePath(s), nil, struct {
		Username string `json:"username"`
	}{username}, options(o))
}

func (r *Profile) DeleteUsername(ctx context.Context, s string, o ...RequestOptions) (Response[Success], error) {
	return request[Success](ctx, r.t, "DELETE", usernamePath(s), nil, nil, options(o))
}

// SetUsernameKey sets the key people need to find the Connection by username.
// Keep your own copy: no method returns it.
func (r *Profile) SetUsernameKey(ctx context.Context, s string, key UsernameKey, o ...RequestOptions) (Response[Success], error) {
	if err := validateUsernameKey("key", string(key)); err != nil {
		return Response[Success]{}, err
	}
	return request[Success](ctx, r.t, "PUT", usernamePath(s)+"/key", nil, struct {
		Key UsernameKey `json:"key"`
	}{key}, options(o))
}

func (r *Profile) DeleteUsernameKey(ctx context.Context, s string, o ...RequestOptions) (Response[Success], error) {
	return request[Success](ctx, r.t, "DELETE", usernamePath(s)+"/key", nil, nil, options(o))
}
