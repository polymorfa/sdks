<?php

declare(strict_types=1);

namespace Polymorfa;

/** Known stable API codes; exceptions also preserve any newly returned string. */
final class ErrorCodes
{
    public const KNOWN = [
        'username_not_available','username_change_limit','username_change_blocked','username_not_found','username_key_required','username_key_rate_limited',
        'invalid_parameter','invalid_credential','entitlement_required','cloud_template_authority_restricted','gate_limit_reached','method_not_allowed','permission_denied','missing_scope','resource_not_found','hms_not_enabled','media_fetch_failed','resource_gone','state_conflict','rate_limit_exceeded','internal_error','operation_not_supported','upstream_failure','service_unavailable','credential_verification_unavailable','connection_not_ready','hybrid_routing_paused','hybrid_automation_unavailable','hybrid_transport_unavailable','hybrid_target_reference_unavailable','hybrid_choice_required','hybrid_transition_ineligible','send_outcome_unknown','command_dispatch_failed','result_unknown','recipient_not_on_whatsapp','conversation_window_closed','template_not_approved','media_too_large','whatsapp_rate_limited','new_chat_limit_reached','whatsapp_account_restricted','whatsapp_groups_ineligible','whatsapp_group_creation_paused','whatsapp_group_limit_reached','whatsapp_group_full','whatsapp_group_suspended','whatsapp_group_has_no_participants','order_status_transition_invalid','order_cancellation_failed','connection_restricted','bansafe_suspended','bansafe_team_suspended','bansafe_cold_blocked','bansafe_cold_held','bansafe_throttled','bansafe_daily_allowance_reached','bansafe_accounting_unavailable','bansafe_send_outcome_unknown','campaign_throughput_capped','addon_required','campaigns_not_entitled','idempotency_completed','idempotency_conflict','idempotency_in_progress','idempotency_outcome_unknown','feature_unavailable','stream_connection_limit_reached','stream_cursor_expired','stream_cursor_invalid','payg_required','premium_required','call_claimed','call_not_ringing','call_permission_required','calls_disabled','call_recipient_opted_out','call_destination_blocked','call_permission_request_limited','call_permission_granted','call_opt_out_limit','asset_not_ready','connection_limit','invalid_sip_trunk','sip_trunk_in_use','sip_trunk_limit','sip_trunk_revision_conflict','sip_unavailable','provider_credential_invalid','provider_unavailable','voice_asset_in_use','voice_asset_revision_conflict','voice_not_enabled','voice_unavailable','unsupported_for_connection', 'whatsapp_authorization_required','whatsapp_payment_method_required','whatsapp_number_not_registered','marketing_disabled_on_cloud_api','parent_bsuid_not_supported','hybrid_group_linked_devices_unavailable','catalog_cache_full','catalog_sync_cooldown','campaign_approval_required','campaign_approval_stale','campaign_variables_missing','zero_knowledge_connection','billing_credit_required','safe_mode_not_entitled','warmup_plan_not_entitled','team_deletion_scheduled','terms_acceptance_required','terms_activation_blocked','idempotency_replay_unavailable',
        'testing_action_unavailable','testing_connection_limit','testing_invalid_transition','testing_method_requires_pro','testing_method_unavailable','testing_override_exists','testing_recipient_not_test_peer','testing_simulator_unavailable',
    ];
    private function __construct()
    {
    }
    public static function isKnown(string $code): bool
    {
        return in_array($code, self::KNOWN, true);
    }
    public const CAMPAIGN_APPROVAL_REQUIRED = 'campaign_approval_required';
    public const CAMPAIGN_APPROVAL_STALE = 'campaign_approval_stale';
    public const CAMPAIGN_VARIABLES_MISSING = 'campaign_variables_missing';
    public const ZERO_KNOWLEDGE_CONNECTION = 'zero_knowledge_connection';
}
