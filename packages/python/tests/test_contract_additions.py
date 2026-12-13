"""Fields, routes and headers added with the regional API."""

import json

import httpx
import pytest

from polymorfa import AsyncClient, AsyncMessagingClient, Credential, ServerError, ValidationError

KEY = Credential("team_api_key", "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k")
URL = {"url": "https://example.com/hook"}


def recorder(data):
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(200, json=data)

    return seen, httpx.MockTransport(handler)


async def test_release_inspector_claim_sends_the_claim_the_caller_saw():
    seen, transport = recorder({"data": {"released": True}})
    async with AsyncClient(KEY, http_transport=transport) as client:
        result = await client.connections.release_inspector_claim("support")
        await client.connections.release_inspector_claim(
            "support", expected_claimed_at="2026-12-01T10:00:00.000Z"
        )
    assert result.data == {"data": {"released": True}}
    assert {str(r.url) for r in seen} == {
        "https://eu.messaging.polymorfa.com/platform/connections/support/inspector/claim/release"
    }
    assert [json.loads(r.content) for r in seen] == [
        {},
        {"expectedClaimedAt": "2026-12-01T10:00:00.000Z"},
    ]


async def test_webhook_create_and_update_accept_the_phone_offline_start_day():
    seen, transport = recorder({"success": True, "data": {"phoneOfflineStartDay": 9}})
    create = {**URL, "phoneOfflineStartDay": 9}
    update = {"phoneOfflineStartDay": 7}
    async with AsyncClient(KEY, http_transport=transport) as client:
        for webhooks in (client.webhooks, client.project("p1").webhooks):
            await webhooks.create(create)
            await webhooks.update("hook_1", update)
    async with AsyncMessagingClient(KEY, http_transport=transport) as client:
        await client.webhooks.create(create)
        await client.webhooks.update("hook_1", update)
    assert [(r.method, r.url.path, json.loads(r.content)) for r in seen] == [
        ("POST", "/platform/webhooks", create),
        ("PATCH", "/platform/webhooks/hook_1", update),
        ("POST", "/platform/projects/p1/webhooks", create),
        ("PATCH", "/platform/projects/p1/webhooks/hook_1", update),
        ("POST", "/messaging/webhooks", create),
        ("PUT", "/messaging/webhooks/hook_1", update),
    ]


async def test_platform_writes_that_require_a_key_get_one():
    seen, transport = recorder({"data": {}})
    async with AsyncClient(KEY, http_transport=transport) as client:
        await client.webhooks.create(URL)
        await client.webhooks.update("hook_1", {"enabled": False})
        await client.webhooks.test("hook_1")
        await client.webhooks.rotate_secret("hook_1")
        await client.webhooks.delete("hook_1")
        await client.events.replay("event_1", {"webhookIds": ["hook_1"]})
        await client.webhook_deliveries.retry("delivery_1")
        await client.customers.enable("p1")
        await client.customers.create({"projectId": "p1"})
        await client.customers.archive("customer_1")
        await client.customers.restore("customer_1")
        await client.customers.create_pairing_link("customer_1")
        await client.customers.transfer_connection("customer_1", "support", {})
    keys = [request.headers.get("idempotency-key") for request in seen]
    assert all(keys) and len(set(keys)) == len(keys) == 13


async def test_update_call_settings_records_terms():
    seen, transport = recorder({"success": True, "data": {"revision": 2}})
    body = {"simultaneousCalls": True, "acceptTerms": "2026-12-01", "termsLocale": "pt-BR"}
    async with AsyncMessagingClient(KEY, http_transport=transport) as client:
        await client.voip.update_call_settings("support", body)
        for invalid in ({"acceptTerms": " "}, {"acceptTerms": "1" * 101}, {"termsLocale": "fr"}):
            with pytest.raises(ValidationError):
                await client.voip.update_call_settings(
                    "support", {"simultaneousCalls": True, **invalid}
                )
    assert [json.loads(r.content) for r in seen] == [body]


async def test_quicklink_region_fields_round_trip():
    link = {
        "id": "link_1",
        "url": "https://example.com/link",
        "connection": "support",
        "purpose": "initial",
        "connectionGoal": "single",
        "expiresAt": None,
        "region": "auto",
        "candidateRegions": ["br", "eu"],
    }
    seen, transport = recorder({"success": True, "data": link})
    body = {"projectId": "p1", "region": "auto", "autoRegionTarget": "customer"}
    async with AsyncMessagingClient(KEY, http_transport=transport) as client:
        assert (await client.quick_links.create(body)).data["data"] == link
        with pytest.raises(ValidationError):
            await client.quick_links.create({"projectId": "p1", "region": "us"})
    assert str(seen[0].url) == "https://eu.platform.polymorfa.com/platform/quicklinks"
    assert [json.loads(r.content) for r in seen] == [body]


async def test_unknown_enum_values_and_fields_are_kept():
    device = {"connection": "support", "deviceId": 2, "unlinked": True, "future": 1}
    mode = {
        "connection": "support",
        "accountType": "future_mode",
        "primaryPlatform": "future_phone",
        "changed": True,
        "unlinkedDevices": [],
    }
    _, transport = recorder(device)
    async with AsyncMessagingClient(KEY, http_transport=transport) as client:
        assert (await client.testing.unlink_phone_device("p", "support", 2)).data == device
    _, transport = recorder(mode)
    async with AsyncMessagingClient(KEY, http_transport=transport) as client:
        body = {"accountType": "business_app"}
        assert (await client.testing.set_account_mode("p", "support", body)).data == mode
    _, transport = recorder({**mode, "accountType": 5})
    async with AsyncMessagingClient(KEY, http_transport=transport) as client:
        with pytest.raises(ServerError):
            await client.testing.set_account_mode("p", "support", body)
