package polymorfa

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestProjectDelete(t *testing.T) {
	var seen []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = append(seen, r.Method+" "+r.URL.RequestURI())
		if r.Method != "DELETE" || r.URL.Path != "/platform/projects/proj-1" {
			t.Fatalf("unexpected request: %s %s", r.Method, r.URL.RequestURI())
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusAccepted)
		_, _ = w.Write([]byte(`{"success":true,"data":{"commandId":"cmd-1","operationId":"op-1","status":"deleting","connectionsQueued":2}}`))
	}))
	defer server.Close()

	client, err := NewTeamClient(teamConfig(server.URL))
	if err != nil {
		t.Fatal(err)
	}
	del, err := client.Projects().Delete(context.Background(), "proj-1")
	if err != nil || del.Data.Data.Status != "deleting" || del.Data.Data.ConnectionsQueued != 2 {
		t.Fatalf("Projects.Delete: %+v %v", del, err)
	}
	if len(seen) != 1 {
		t.Fatalf("expected 1 request, got %d: %v", len(seen), seen)
	}
}
