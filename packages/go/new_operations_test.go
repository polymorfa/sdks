package polymorfa

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func ptr[T any](v T) *T { return &v }

var newOperationFixtures = []operationFixture{
	{"MessagingClient.ConnectionCalls.Reject", "POST", "/messaging/s%20a/calls/c%2F1/reject", "", `{"from":"15550100001"}`, `{"success":true}`, "success", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.ConnectionCalls().Reject(ctx, "s a", "c/1", RejectConnectionCallRequest{From: "15550100001"}))
	}},
	{"MessagingClient.Testing.GetConnection", "GET", "/messaging/testing/projects/p/connections/s%20a", "", "", `{"connection":"s a","method":"hybrid","tier":"pro","actions":["cloud.read","future.action"]}`, "actions.0", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Testing().GetConnection(ctx, "p", "s a"))
	}},
	{"MessagingClient.Testing.SetAccountMode", "PUT", "/messaging/testing/projects/p/connections/s%20a/phone/account-mode", "", `{"accountType":"business_app","primaryPlatform":"ios"}`, `{"connection":"s a","accountType":"business_app","primaryPlatform":"ios","changed":true,"unlinkedDevices":[3]}`, "primaryPlatform", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Testing().SetAccountMode(ctx, "p", "s a", TestingAccountModeRequest{AccountType: BusinessApp, PrimaryPlatform: TestingIOS}))
	}},
	{"MessagingClient.Testing.GetCloud", "GET", "/messaging/testing/projects/p/connections/s%20a/cloud", "", "", `{"connection":"s a","businessNumber":"+15550100000","method":"cloud_api","overrides":[{"overrideId":"o1","to":"+15550100001","outcome":"hold","expiresAt":"c"}],"messages":[{"messageId":"m/1","to":"+15550100001","type":"text","text":"hi","status":"future","handledBy":"cloud_api","overrideId":"o1","error":{"code":131026,"title":"Message undeliverable"},"createdAt":"a","updatedAt":"b"}],"failureCodes":[{"code":131047,"title":"Re-engagement message"}]}`, "failureCodes.0.title", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Testing().GetCloud(ctx, "p", "s a"))
	}},
	{"MessagingClient.Testing.ListCloudMessages", "GET", "/messaging/testing/projects/p/connections/s%20a/cloud/messages", "after=c&customer=%2B15550100001&limit=2", "", `{"data":[{"direction":"inbound","messageId":"m1","from":"+15550100001","type":"text","text":"hi","status":"received","handledBy":"cloud_api","createdAt":"a","updatedAt":"b"}],"nextCursor":"n"}`, "data.0.from", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Testing().ListCloudMessages(ctx, "p", "s a", TestingCloudMessagesParams{TestingCloudPageParams: TestingCloudPageParams{After: "c", Limit: 2}, Customer: "+15550100001"}))
	}},
	{"MessagingClient.Testing.ListCloudOutbound", "GET", "/messaging/testing/projects/p/connections/s%20a/cloud/outbound", "after=c%2F1", "", `{"data":[{"messageId":"m/1","to":"+15550100001","type":"text","text":"hi","status":"future","handledBy":"cloud_api","overrideId":"o1","error":{"code":131026,"title":"Message undeliverable"},"createdAt":"a","updatedAt":"b"}],"nextCursor":"n"}`, "nextCursor", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Testing().ListCloudOutbound(ctx, "p", "s a", TestingCloudPageParams{After: "c/1"}))
	}},
	{"MessagingClient.Testing.GetCloudOutbound", "GET", "/messaging/testing/projects/p/connections/s%20a/cloud/outbound/m%2F1", "", "", `{"messageId":"m/1","to":"+15550100001","type":"text","text":"hi","status":"future","handledBy":"cloud_api","overrideId":"o1","error":{"code":131026,"title":"Message undeliverable"},"createdAt":"a","updatedAt":"b"}`, "error.title", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Testing().GetCloudOutbound(ctx, "p", "s a", "m/1"))
	}},
	{"MessagingClient.Testing.SetCloudOutboundStatus", "POST", "/messaging/testing/projects/p/connections/s%20a/cloud/outbound/m1/status", "", `{"status":"failed","error":{"code":131026}}`, `{"messageId":"m/1","to":"+15550100001","type":"text","text":"hi","status":"future","handledBy":"cloud_api","overrideId":"o1","error":{"code":131026,"title":"Message undeliverable"},"createdAt":"a","updatedAt":"b"}`, "status", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Testing().SetCloudOutboundStatus(ctx, "p", "s a", "m1", TestingCloudStatusRequest{Status: "failed", Error: &TestingCloudError{Code: TestingCloudUndeliverable}}))
	}},
	{"MessagingClient.Testing.SendCloudInbound", "POST", "/messaging/testing/projects/p/connections/s%20a/cloud/inbound", "", `{"from":"+15550100001","message":{"type":"text","text":"hi"}}`, `{"messageId":"m1","acceptedAt":"a"}`, "acceptedAt", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Testing().SendCloudInbound(ctx, "p", "s a", TestingCloudInboundRequest{From: "+15550100001", Message: TestingCloudTextMessage{Type: "text", Text: "hi"}}))
	}},
	{"MessagingClient.Testing.CreateCloudDeliveryOverride", "POST", "/messaging/testing/projects/p/connections/s%20a/cloud/delivery-overrides", "", `{"to":"+15550100001","outcome":"hold","expiresInSeconds":60}`, `{"overrideId":"o1","to":"+15550100001","outcome":"hold","expiresAt":"c"}`, "overrideId", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Testing().CreateCloudDeliveryOverride(ctx, "p", "s a", TestingCloudDeliveryOverrideRequest{To: "+15550100001", Outcome: "hold", ExpiresInSeconds: 60}))
	}},
	{"MessagingClient.Stickers.List", "GET", "/messaging/a/stickers", "collection=favorite&cursor=c&limit=10", "", `{"success":true,"data":[{"fileSha256":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","favorite":true,"lastStickerSentTs":5,"descriptor":{"directPath":"/v/t62","mediaKey":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","fileSha256":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","fileEncSha256":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","mimeType":"image/webp"},"stickerType":"future","emojis":["x"],"accessibilityLabel":"Wave"}],"nextCursor":"n"}`, "data.0.descriptor.directPath", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Stickers().List(ctx, "a", ListStickersParams{Collection: FavoriteStickers, Limit: 10, Cursor: "c"}))
	}},
	{"MessagingClient.Stickers.SetFavorite", "PUT", "/messaging/a/stickers/favorite", "", `{"fileSha256":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","favorite":true,"descriptor":{"directPath":"/v/t62","mediaKey":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","fileSha256":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","fileEncSha256":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","mimeType":"image/webp"}}`, `{"success":true,"data":{"status":"applied"}}`, "status", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Stickers().SetFavorite(ctx, "a", SetStickerFavoriteRequest{FileSHA256: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", Favorite: true, Descriptor: &StickerDescriptor{DirectPath: "/v/t62", MediaKey: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", FileSHA256: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", FileEncSHA256: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", MimeType: "image/webp"}}))
	}},
	{"MessagingClient.Stickers.RemoveRecent", "POST", "/messaging/a/stickers/recents/remove", "", `{"fileSha256":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","lastStickerSentTs":0}`, `{"success":true,"data":{"status":"applied"}}`, "status", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Stickers().RemoveRecent(ctx, "a", RemoveRecentStickerRequest{FileSHA256: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="}))
	}},
	{"MessagingClient.Stickers.RequestReupload", "POST", "/messaging/a/stickers/reuploads", "", `{"fileSha256s":["AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="]}`, `{"success":true,"data":{"status":"requested","requestId":"r"}}`, "requestId", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Stickers().RequestReupload(ctx, "a", StickerReuploadRequest{FileSHA256s: []string{"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="}}))
	}},
	{"MessagingClient.Stickers.RequestRecents", "POST", "/messaging/a/stickers/recents/bootstrap", "", "", `{"success":true,"data":{"status":"requested","requestId":"r"}}`, "requestId", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Stickers().RequestRecents(ctx, "a"))
	}},
	{"TeamClient.FeatureTerms.List", "GET", "/platform/feature-terms", "locale=pt-BR&scopeKind=team", "", `{"success":true,"data":{"items":[{"key":"calls.simultaneous","title":"Calls","scope":{"kind":"team","id":"11111111-1111-4111-8111-111111111111"},"allowedScopes":["team"],"waiver":{"type":"ban_credit","trigger":"while_on","days":30},"termsUrl":"https://polymorfa.com/terms","publication":"published","current":{"version":"v1","textDigest":"d","locale":"pt-BR","terms":"t","withdrawal":"w","settingRevision":2,"publishedAt":"p"},"accepted":true,"acceptance":{"id":"a","action":"accept","version":"v1","acceptedAt":"t","withdrawnAt":null,"evidence":"explicit"}}]}}`, "items.0.current.settingRevision", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.FeatureTerms().List(ctx, ListFeatureTermsParams{ScopeKind: FeatureTermsTeam, Locale: "pt-BR"}))
	}},
	{"TeamClient.FeatureTerms.Accept", "POST", "/platform/feature-terms/calls.simultaneous/accept", "", `{"scope":{"kind":"team","id":"11111111-1111-4111-8111-111111111111"},"version":"v1","textDigest":"d","locale":"en"}`, `{"success":true,"data":{"id":"a","action":"accept","version":"v1","acceptedAt":"t","withdrawnAt":null,"evidence":"explicit"}}`, "acceptedAt", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.FeatureTerms().Accept(ctx, "calls.simultaneous", AcceptFeatureTermsRequest{Scope: FeatureTermsScope{Kind: FeatureTermsTeam, ID: "11111111-1111-4111-8111-111111111111"}, Version: "v1", TextDigest: "d", Locale: "en"}))
	}},
	{"TeamClient.FeatureTerms.Withdraw", "POST", "/platform/feature-terms/key/withdraw", "", `{"scope":{"kind":"team","id":"11111111-1111-4111-8111-111111111111"}}`, `{"success":true,"data":{"id":"a","action":"accept","version":"v1","acceptedAt":"t","withdrawnAt":null,"evidence":"explicit"}}`, "evidence", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.FeatureTerms().Withdraw(ctx, "key", WithdrawFeatureTermsRequest{Scope: FeatureTermsScope{Kind: FeatureTermsTeam, ID: "11111111-1111-4111-8111-111111111111"}}))
	}},
	{"TeamClient.Connections.ReleaseInspectorClaim", "POST", "/platform/connections/c1/inspector/claim/release", "", `{"expectedClaimedAt":"2026-12-01T00:00:00Z"}`, `{"data":{"released":true}}`, "data.released", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.Connections().ReleaseInspectorClaim(ctx, "c1", InspectorClaimReleaseRequest{ExpectedClaimedAt: "2026-12-01T00:00:00Z"}))
	}},
	{"MessagingClient.Webhooks.Create.phoneOffline", "POST", "/messaging/webhooks", "", `{"url":"https://example.com","phoneOfflineStartDay":8}`, `{"success":true,"data":{"id":"w","tenantId":"t","url":"https://example.com","events":[],"retries":{"attempts":3,"delaySeconds":1,"policy":"linear"},"headers":[],"enabled":true,"createdAt":"c","phoneOfflineStartDay":8}}`, "data.phoneOfflineStartDay", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Webhooks().Create(ctx, CreateMessagingWebhookRequest{URL: "https://example.com", PhoneOfflineStartDay: ptr(8)}))
	}},
	{"MessagingClient.Webhooks.Update.phoneOffline", "PUT", "/messaging/webhooks/w", "", `{"phoneOfflineStartDay":8}`, `{"success":true,"data":{"id":"w","tenantId":"t","url":"https://example.com","events":[],"retries":{"attempts":3,"delaySeconds":1,"policy":"linear"},"headers":[],"enabled":true,"createdAt":"c","phoneOfflineStartDay":8}}`, "data.phoneOfflineStartDay", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Webhooks().Update(ctx, "w", UpdateMessagingWebhookRequest{PhoneOfflineStartDay: ptr(8)}))
	}},
	{"TeamClient.Webhooks.Create.phoneOffline", "POST", "/platform/webhooks", "", `{"url":"https://example.com","eventTypes":["connection.phone_offline"],"phoneOfflineStartDay":8}`, `{"data":{"webhook":{"id":"w","phoneOfflineStartDay":8}}}`, "webhook.phoneOfflineStartDay", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.Webhooks().Create(ctx, CreateWebhookRequest{URL: "https://example.com", EventTypes: []string{"connection.phone_offline"}, PhoneOfflineStartDay: ptr(8)}))
	}},
	{"TeamClient.Webhooks.Update.phoneOffline", "PATCH", "/platform/webhooks/w", "", `{"phoneOfflineStartDay":8}`, `{"data":{"webhook":{"id":"w","phoneOfflineStartDay":8}}}`, "webhook.phoneOfflineStartDay", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.Webhooks().Update(ctx, "w", UpdateWebhookRequest{PhoneOfflineStartDay: ptr(8)}))
	}},
	{"ProjectClient.Webhooks.Create.phoneOffline", "POST", "/platform/projects/p/webhooks", "", `{"url":"https://example.com","eventTypes":["connection.phone_offline"],"phoneOfflineStartDay":8}`, `{"data":{"webhook":{"id":"w","phoneOfflineStartDay":8}}}`, "webhook.phoneOfflineStartDay", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(p.Webhooks().Create(ctx, CreateWebhookRequest{URL: "https://example.com", EventTypes: []string{"connection.phone_offline"}, PhoneOfflineStartDay: ptr(8)}))
	}},
	{"ProjectClient.Webhooks.Update.phoneOffline", "PATCH", "/platform/projects/p/webhooks/w", "", `{"phoneOfflineStartDay":8}`, `{"data":{"webhook":{"id":"w","phoneOfflineStartDay":8}}}`, "webhook.phoneOfflineStartDay", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(p.Webhooks().Update(ctx, "w", UpdateWebhookRequest{PhoneOfflineStartDay: ptr(8)}))
	}},
	{"MessagingClient.VoIP.UpdateCallSettings.terms", "PUT", "/platform/connections/s/call-settings", "", `{"simultaneousCalls":true,"acknowledgeRisk":true,"acceptTerms":"v1","termsLocale":"pt-BR"}`, `{"success":true,"data":{"callsEnabled":true,"conferenceMode":false,"inboundRoute":"clients","sipTrunkId":null,"sipClaim":false,"hostCloudApiCalls":false,"simultaneousCalls":true,"revision":2,"updatedAt":null}}`, "data.revision", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.VoIP().UpdateCallSettings(ctx, "s", UpdateCallSettingsRequest{SimultaneousCalls: ptr(true), AcknowledgeRisk: ptr(true), AcceptTerms: "v1", TermsLocale: "pt-BR"}))
	}},
	{"MessagingClient.QuickLinks.Create.region", "POST", "/platform/quicklinks", "", `{"region":"auto","autoRegionTarget":"customer"}`, `{"success":true,"data":{"id":"ql","url":"u","connection":"s","purpose":"initial","connectionGoal":"single","expiresAt":null,"region":"auto","autoRegionTarget":"customer","candidateRegions":["eu","br"]}}`, "data.candidateRegions.0", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.QuickLinks().Create(ctx, CreateQuickLinkRequest{Region: QuickLinkRegionAuto, AutoRegionTarget: "customer"}))
	}},
	{"MessagingClient.Messages.Send.sticker", "POST", "/messaging/s/messages/send", "", `{"conversation":{"id":"c"},"content":{"sticker":{"url":"https://example.com/a.webp","emojis":["x"],"accessibilityLabel":"Wave"}}}`, `{"success":true,"data":{"id":"1","type":"sticker","content":{"sticker":{"url":"https://example.com/a.webp"}}}}`, "data.content.sticker.url", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Messages().Send(ctx, "s", SendMessageRequest{Conversation: ConversationReference{ID: "c"}, Content: MessageContent{Sticker: &StickerContent{URL: "https://example.com/a.webp", Emojis: []string{"x"}, AccessibilityLabel: "Wave"}}}))
	}},
	{"MessagingClient.Messages.Send.stickerPack", "POST", "/messaging/s/messages/send", "", `{"conversation":{"id":"c"},"content":{"stickerPack":{"id":"p","name":"Pack","publisher":"Shop","items":[{"base64":"AQ==","fileName":"a.webp"}],"trayIcon":{"url":"https://example.com/t.png"}}}}`, `{"success":true,"data":{"id":"1","type":"sticker_pack"}}`, "data.type", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Messages().Send(ctx, "s", SendMessageRequest{Conversation: ConversationReference{ID: "c"}, Content: MessageContent{StickerPack: &StickerPackContent{ID: "p", Name: "Pack", Publisher: "Shop", Items: []StickerPackItem{{Base64: "AQ==", FileName: "a.webp"}}, TrayIcon: &StickerPackIcon{URL: "https://example.com/t.png"}}}}))
	}},
	{"MessagingClient.Messages.Send.videoThumbnail", "POST", "/messaging/s/messages/send", "", `{"conversation":{"id":"c"},"content":{"video":{"url":"https://example.com/a.mp4","thumbnail":"AQ=="}}}`, `{"success":true,"data":{"id":"1","type":"video","hdMessageId":"2"}}`, "data.hdMessageId", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(m.Messages().Send(ctx, "s", SendMessageRequest{Conversation: ConversationReference{ID: "c"}, Content: MessageContent{Video: &MediaContent{URL: "https://example.com/a.mp4", Thumbnail: []byte{1}}}}))
	}},
	{"TeamClient.Connections.List.claims", "GET", "/platform/connections", "", "", `{"data":[{"_id":"x","name":null,"statusReason":"logged_out","customer":{"id":"cu","name":null,"isDefault":true},"claim":{"kind":"claimed-elsewhere","displayName":"Ana","avatarUrl":null,"avatarSeed":"s","claimedAt":5},"inspector":{"claim":{"claimed":true,"claimedAt":"2026-12-01T00:00:00Z"}}}]}`, "data.0.inspector.claim.claimedAt", func(ctx context.Context, m *MessagingClient, o *TeamClient, p *ProjectClient) (any, error) {
		return wireData(o.Connections().List(ctx, ""))
	}},
}

func TestDeleteCloudDeliveryOverrideHasNoBody(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "DELETE" || r.URL.EscapedPath() != "/messaging/testing/projects/p1/connections/test%20a/cloud/delivery-overrides/o1" {
			t.Errorf("request %s %s", r.Method, r.URL.EscapedPath())
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer s.Close()
	result, err := mustMessaging(t, s.URL).Testing().DeleteCloudDeliveryOverride(context.Background(), "p1", "test a", "o1")
	if err != nil || result.Metadata.Status != 204 {
		t.Fatal(result, err)
	}
}

func TestFeatureTermsWithdrawalWithoutAcceptance(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"success":true,"data":null}`))
	}))
	defer s.Close()
	team, err := NewTeamClient(teamConfig(s.URL))
	if err != nil {
		t.Fatal(err)
	}
	result, err := team.FeatureTerms().Withdraw(context.Background(), "key", WithdrawFeatureTermsRequest{Scope: FeatureTermsScope{Kind: FeatureTermsTeam, ID: "t"}})
	if err != nil || result.Data != nil {
		t.Fatal(result, err)
	}
}

func TestNewOperationsRefuseInvalidInputBeforeTransport(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Error("request sent", r.URL) }))
	defer s.Close()
	ctx, m := context.Background(), mustMessaging(t, s.URL)
	browser, err := NewMessagingClient(Config{Credential: Credential{ClientToken, "pmfa_ct_YnJvd3Nlcg"}, BaseURL: s.URL})
	if err != nil {
		t.Fatal(err)
	}
	for name, call := range map[string]func() error{
		"client token": func() error { _, err := browser.Testing().GetCloud(ctx, "p", "a"); return err },
		"favorite without descriptor": func() error {
			_, err := m.Stickers().SetFavorite(ctx, "a", SetStickerFavoriteRequest{FileSHA256: "x", Favorite: true})
			return err
		},
		"client rules without recipient mode": func() error {
			_, err := m.ClientTokens().UpdateRules(ctx, "s", SetClientRulesRequest{Enabled: true})
			return err
		},
		"sticker with two sources": func() error {
			_, err := m.Messages().Send(ctx, "s", SendMessageRequest{Conversation: ConversationReference{ID: "c"}, Content: MessageContent{Sticker: &StickerContent{URL: "https://example.com/a", Base64: "AQ=="}}})
			return err
		},
		"empty sticker pack": func() error {
			_, err := m.Messages().Send(ctx, "s", SendMessageRequest{Conversation: ConversationReference{ID: "c"}, Content: MessageContent{StickerPack: &StickerPackContent{ID: "p", Name: "n", Publisher: "x"}}})
			return err
		},
		"empty reupload": func() error {
			_, err := m.Stickers().RequestReupload(ctx, "a", StickerReuploadRequest{})
			return err
		},
		"quicklink region": func() error {
			_, err := m.QuickLinks().Create(ctx, CreateQuickLinkRequest{Region: "us"})
			return err
		},
		"region target without auto": func() error {
			_, err := m.QuickLinks().Create(ctx, CreateQuickLinkRequest{Region: QuickLinkRegionEU, AutoRegionTarget: "customer"})
			return err
		},
		"terms locale": func() error {
			_, err := m.VoIP().UpdateCallSettings(ctx, "s", UpdateCallSettingsRequest{SimultaneousCalls: ptr(true), TermsLocale: "fr"})
			return err
		},
	} {
		if call() == nil {
			t.Error("accepted", name)
		}
	}
}
