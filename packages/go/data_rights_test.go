package polymorfa

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestDataRightsAndProjectDelete(t *testing.T) {
	var seen []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = append(seen, r.Method+" "+r.URL.RequestURI())
		switch r.Method + " " + r.URL.Path {
		case "GET /platform/data/inventory":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"success":true,"data":{"scope":"team","locale":"pt-BR","activeRegions":["platform","br"],"categories":[],"rights":[]}}`))
		case "GET /platform/data/exports":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":[]}}`))
		case "POST /platform/data/exports":
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusAccepted)
			_, _ = w.Write([]byte(`{"success":true,"data":{"id":"exp-1","scope":"team","status":"queued","locale":"en","formatVersion":"1","expectedRegions":["platform"],"createdAt":"2026-12-14T00:00:00Z","expiresAt":"2026-12-17T00:00:00Z","parts":[]}}`))
		case "GET /platform/data/exports/exp-1":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"success":true,"data":{"id":"exp-1","scope":"team","status":"ready","locale":"en","formatVersion":"1","expectedRegions":["platform"],"createdAt":"2026-12-14T00:00:00Z","expiresAt":"2026-12-17T00:00:00Z","parts":[]}}`))
		case "POST /platform/data/exports/exp-1/parts/part-1/download-link":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"success":true,"data":{"downloadUrl":"/platform/data/exports/exp-1/parts/part-1/download?token=tok","expiresAt":"2026-12-14T00:10:00Z","region":"platform","singleUse":true}}`))
		case "GET /platform/data/exports/exp-1/parts/part-1/download":
			w.Header().Set("Content-Type", "application/zip")
			_, _ = w.Write([]byte("PK\x03\x04"))
		case "GET /platform/data/requests":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"success":true,"data":{"items":[]}}`))
		case "POST /platform/data/requests":
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"success":true,"data":{"id":"req-1","scope":"team","userId":"u1","requestType":"rectification","jurisdiction":"gdpr","status":"open","details":"Fix","contactEmail":"a@b.test","dueAt":"2027-01-13T00:00:00Z","createdAt":"2026-12-14T00:00:00Z","updatedAt":"2026-12-14T00:00:00Z"}}`))
		case "DELETE /platform/projects/proj-1":
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusAccepted)
			_, _ = w.Write([]byte(`{"success":true,"data":{"commandId":"cmd-1","operationId":"op-1","status":"deleting","connectionsQueued":2}}`))
		default:
			t.Fatalf("unexpected request: %s %s", r.Method, r.URL.RequestURI())
		}
	}))
	defer server.Close()

	client, err := NewTeamClient(teamConfig(server.URL))
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()

	inv, err := client.Data().GetInventory(ctx, "pt-BR")
	if err != nil || inv.Data.Locale != "pt-BR" {
		t.Fatalf("GetInventory: %+v %v", inv, err)
	}
	if _, err := client.Data().ListExports(ctx); err != nil {
		t.Fatal(err)
	}
	if exp, err := client.Data().CreateExport(ctx, CreateDataExportRequest{Locale: "en"}); err != nil || exp.Data.ID != "exp-1" {
		t.Fatalf("CreateExport: %+v %v", exp, err)
	}
	if exp, err := client.Data().GetExport(ctx, "exp-1"); err != nil || exp.Data.Status != "ready" {
		t.Fatalf("GetExport: %+v %v", exp, err)
	}
	if link, err := client.Data().IssueDownloadLink(ctx, "exp-1", "part-1"); err != nil || !link.Data.SingleUse {
		t.Fatalf("IssueDownloadLink: %+v %v", link, err)
	}
	if zip, err := client.Data().DownloadPart(ctx, "exp-1", "part-1", "tok"); err != nil || string(zip.Data) != "PK\x03\x04" {
		t.Fatalf("DownloadPart: %+v %v", zip, err)
	}
	if _, err := client.Data().ListRequests(ctx); err != nil {
		t.Fatal(err)
	}
	if req, err := client.Data().CreateRequest(ctx, CreateDataRightsRequest{RequestType: "rectification", Jurisdiction: "gdpr", Details: "Fix"}); err != nil || req.Data.ID != "req-1" {
		t.Fatalf("CreateRequest: %+v %v", req, err)
	}
	if del, err := client.Projects().Delete(ctx, "proj-1"); err != nil || del.Data.Data.Status != "deleting" {
		t.Fatalf("Projects.Delete: %+v %v", del, err)
	}
	if len(seen) != 9 {
		t.Fatalf("expected 9 requests, got %d: %v", len(seen), seen)
	}
}
