import json

import httpx
import pytest

from polymorfa import AsyncMessagingClient, Credential, PolymorfaError, is_known_error_code

TOKEN = Credential("project_token", "pmfa_pt_AAECAwQFBgcICQoLDA0ODxAREhM73f-k")
BASE = "/messaging/testing/projects/p1/connections/support"
MESSAGE = {
    "messageId": "wamid.1",
    "to": "+15551234567",
    "type": "text",
    "status": "sent",
    "handledBy": "cloud_api",
    "createdAt": "2026-12-01T10:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z",
}
CLOUD = {
    "connection": "support",
    "businessNumber": "+15550000000",
    "method": "cloud_api",
    "overrides": [],
    "messages": [MESSAGE],
}
OVERRIDE = {"to": "+15551234567", "outcome": "fail", "error": {"code": 131026}}

CASES = [
    (
        "GET",
        BASE,
        None,
        {
            "connection": "support",
            "method": "hybrid",
            "tier": "pro",
            "actions": ["cloud.messages.read", "future.action"],
        },
        lambda c: c.testing.get_connection("p1", "support"),
    ),
    (
        "GET",
        BASE + "/cloud",
        None,
        CLOUD,
        lambda c: c.testing.get_cloud("p1", "support"),
    ),
    (
        "GET",
        BASE + "/cloud/messages?limit=10&after=next",
        None,
        {"data": [{**MESSAGE, "direction": "outbound"}], "nextCursor": None},
        lambda c: c.testing.list_cloud_messages("p1", "support", {"limit": 10, "after": "next"}),
    ),
    (
        "GET",
        BASE + "/cloud/outbound",
        None,
        {"data": [MESSAGE], "nextCursor": "next"},
        lambda c: c.testing.list_cloud_outbound("p1", "support"),
    ),
    (
        "GET",
        BASE + "/cloud/outbound/wamid.1%2Fa",
        None,
        MESSAGE,
        lambda c: c.testing.get_cloud_outbound("p1", "support", "wamid.1/a"),
    ),
    (
        "POST",
        BASE + "/cloud/outbound/wamid.1/status",
        {"status": "delivered"},
        {**MESSAGE, "status": "delivered"},
        lambda c: c.testing.set_cloud_outbound_status(
            "p1", "support", "wamid.1", {"status": "delivered"}
        ),
    ),
    (
        "POST",
        BASE + "/cloud/inbound",
        {"from": "+15551234567", "message": {"type": "text", "text": "Hello"}},
        {"messageId": "wamid.2", "acceptedAt": "2026-12-01T10:00:00.000Z"},
        lambda c: c.testing.send_cloud_inbound(
            "p1",
            "support",
            {"from_": "+15551234567", "message": {"type": "text", "text": "Hello"}},
        ),
    ),
    (
        "POST",
        BASE + "/cloud/delivery-overrides",
        OVERRIDE,
        {**OVERRIDE, "overrideId": "override_1", "expiresAt": "2026-12-01T11:00:00.000Z"},
        lambda c: c.testing.create_cloud_delivery_override("p1", "support", OVERRIDE),
    ),
    (
        "DELETE",
        BASE + "/cloud/delivery-overrides/override_1",
        None,
        None,
        lambda c: c.testing.delete_cloud_delivery_override("p1", "support", "override_1"),
    ),
]


@pytest.mark.parametrize("method,path,body,reply,invoke", CASES)
async def test_cloud_testing_routes(method, path, body, reply, invoke):
    def handler(request):
        assert request.url.host == "br.messaging.polymorfa.com"
        assert (request.method, request.url.raw_path.decode()) == (method, path)
        assert (json.loads(request.content) if request.content else None) == body
        return httpx.Response(204) if reply is None else httpx.Response(200, json=reply)

    async with AsyncMessagingClient(
        TOKEN, region="br", http_transport=httpx.MockTransport(handler)
    ) as client:
        assert (await invoke(client)).data == reply


@pytest.mark.parametrize(
    "code,status",
    [
        ("testing_action_unavailable", 403),
        ("testing_invalid_transition", 409),
        ("testing_method_requires_pro", 403),
        ("testing_method_unavailable", 403),
        ("testing_override_exists", 409),
        ("testing_recipient_not_test_peer", 422),
        ("testing_simulator_unavailable", 503),
    ],
)
async def test_testing_errors_keep_their_documented_code(code, status):
    reply = httpx.Response(status, json={"error": {"code": code, "message": "Refused"}})
    async with AsyncMessagingClient(
        TOKEN, max_network_retries=0, http_transport=httpx.MockTransport(lambda _: reply)
    ) as client:
        with pytest.raises(PolymorfaError) as caught:
            await client.testing.get_cloud("p1", "support")
    assert caught.value.code == code and caught.value.status == status
    assert is_known_error_code(code)
