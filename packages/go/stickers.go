package polymorfa

import (
	"context"
	"net/url"
)

type StickerCollection string

const (
	RecentStickers   StickerCollection = "recent"
	FavoriteStickers StickerCollection = "favorite"
)

// StickerDescriptor is the WhatsApp media reference of a sticker file. Lottie
// stickers use MimeType "application/was" and require StickerType "lottie".
type StickerDescriptor struct {
	DirectPath    string `json:"directPath"`
	MediaKey      string `json:"mediaKey"`
	FileSHA256    string `json:"fileSha256"`
	FileEncSHA256 string `json:"fileEncSha256"`
	MimeType      string `json:"mimeType"`
	FileLength    *int64 `json:"fileLength,omitempty"`
	Width         *int   `json:"width,omitempty"`
	Height        *int   `json:"height,omitempty"`
	StickerType   string `json:"stickerType,omitempty"`
}

// The descriptor holds the key that decrypts the file.
func (StickerDescriptor) String() string     { return "StickerDescriptor[redacted]" }
func (d StickerDescriptor) GoString() string { return d.String() }

type StoredSticker struct {
	// FileSHA256 is the base64 SHA-256 of the sticker file. It identifies the
	// sticker in every other call.
	FileSHA256         string             `json:"fileSha256"`
	Favorite           bool               `json:"favorite"`
	LastStickerSentTS  *int64             `json:"lastStickerSentTs,omitempty"`
	Media              string             `json:"media,omitempty"`
	Descriptor         *StickerDescriptor `json:"descriptor,omitempty"`
	StickerType        string             `json:"stickerType,omitempty"`
	Emojis             []string           `json:"emojis,omitempty"`
	AccessibilityLabel string             `json:"accessibilityLabel,omitempty"`
}
type ListStickersParams struct {
	// Collection defaults to RecentStickers.
	Collection StickerCollection
	// Limit is 1 to 100. The default is 50.
	Limit int
	// Cursor is NextCursor from the previous page.
	Cursor string
}
type StickerPage struct {
	Success    bool            `json:"success"`
	Data       []StoredSticker `json:"data"`
	NextCursor *string         `json:"nextCursor"`
}
type SetStickerFavoriteRequest struct {
	FileSHA256 string `json:"fileSha256"`
	Favorite   bool   `json:"favorite"`
	// Descriptor is required when Favorite is true and refused otherwise.
	Descriptor *StickerDescriptor `json:"descriptor,omitempty"`
}
type RemoveRecentStickerRequest struct {
	FileSHA256 string `json:"fileSha256"`
	// LastStickerSentTS is the value returned with the sticker. A later use is
	// preserved.
	LastStickerSentTS int64 `json:"lastStickerSentTs"`
}
type StickerReuploadRequest struct {
	FileSHA256s []string `json:"fileSha256s"`
}
type StickerChange struct {
	Status string `json:"status"`
}

// StickerRequest reports that WhatsApp accepted the request. Results arrive
// later as events.
type StickerRequest struct {
	Status    string `json:"status"`
	RequestID string `json:"requestId"`
}

// Stickers manages the recent and favorite stickers of a linked-device
// Connection.
type Stickers struct{ t *transport }

func (c *MessagingClient) Stickers() *Stickers { return &Stickers{c.t} }
func stickersPath(connection string) string {
	return "/messaging/" + escaped(connection) + "/stickers"
}

// List returns stored stickers. It needs HMS and the messages:read and
// media:read scopes.
func (r *Stickers) List(ctx context.Context, connection string, p ListStickersParams, o ...RequestOptions) (Response[StickerPage], error) {
	q := url.Values{}
	setString(q, "collection", string(p.Collection))
	setInt(q, "limit", p.Limit)
	setString(q, "cursor", p.Cursor)
	return request[StickerPage](ctx, r.t, "GET", stickersPath(connection), q, nil, options(o))
}

// SetFavorite adds or removes a favorite. Adding one needs its descriptor.
func (r *Stickers) SetFavorite(ctx context.Context, connection string, b SetStickerFavoriteRequest, o ...RequestOptions) (Response[StickerChange], error) {
	if b.Favorite != (b.Descriptor != nil) {
		return Response[StickerChange]{}, validation("Send descriptor to add a favorite, and omit it to remove one.")
	}
	return unwrapped[StickerChange](ctx, r.t, "PUT", stickersPath(connection)+"/favorite", nil, b, options(o))
}
func (r *Stickers) RemoveRecent(ctx context.Context, connection string, b RemoveRecentStickerRequest, o ...RequestOptions) (Response[StickerChange], error) {
	return unwrapped[StickerChange](ctx, r.t, "POST", stickersPath(connection)+"/recents/remove", nil, b, options(o))
}

// RequestReupload asks the phone to upload up to 100 stickers again. Results
// arrive as sticker.update events.
func (r *Stickers) RequestReupload(ctx context.Context, connection string, b StickerReuploadRequest, o ...RequestOptions) (Response[StickerRequest], error) {
	if len(b.FileSHA256s) < 1 || len(b.FileSHA256s) > 100 {
		return Response[StickerRequest]{}, validation("fileSha256s must hold 1 to 100 stickers.")
	}
	return unwrapped[StickerRequest](ctx, r.t, "POST", stickersPath(connection)+"/reuploads", nil, b, options(o))
}

// RequestRecents asks the phone for its recent stickers. They arrive with
// history.sync events.
func (r *Stickers) RequestRecents(ctx context.Context, connection string, o ...RequestOptions) (Response[StickerRequest], error) {
	return unwrapped[StickerRequest](ctx, r.t, "POST", stickersPath(connection)+"/recents/bootstrap", nil, nil, options(o))
}
