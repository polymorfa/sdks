package polymorfa

import "testing"

func TestKnownErrorCatalog(t *testing.T) {
	codes := KnownErrorCodes()
	if len(codes) != 122 || !IsKnownErrorCode("idempotency_replay_unavailable") || !IsKnownErrorCode("voice_unavailable") || IsKnownErrorCode("future_api_code") {
		t.Fatal("catalog boundary")
	}
	for _, code := range []string{"catalog_cache_full", "catalog_sync_cooldown", "hybrid_group_linked_devices_unavailable", "marketing_disabled_on_cloud_api", "parent_bsuid_not_supported", "testing_action_unavailable", "testing_connection_limit", "testing_invalid_transition", "testing_method_requires_pro", "testing_method_unavailable", "testing_override_exists", "testing_recipient_not_test_peer", "testing_simulator_unavailable", "username_change_blocked", "username_change_limit", "username_key_rate_limited", "username_key_required", "username_not_available", "username_not_found", "whatsapp_authorization_required", "whatsapp_number_not_registered", "whatsapp_payment_method_required"} {
		if !IsKnownErrorCode(code) {
			t.Errorf("missing reviewed Official code: %s", code)
		}
	}
	codes[0] = "changed"
	if KnownErrorCodes()[0] != ErrorCampaignApprovalRequired {
		t.Fatal("catalog mutation escaped")
	}
}
