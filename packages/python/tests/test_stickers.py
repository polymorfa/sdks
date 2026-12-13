import base64
import json

import httpx
import pytest

from polymorfa import AsyncMessagingClient, Credential, ServerError

KEY = Credential("team_api_key", "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k")
HASH = base64.b64encode(bytes(range(32))).decode()
DESCRIPTOR = {
    "directPath": "/v/sticker",
    "mediaKey": HASH,
    "fileSha256": HASH,
    "fileEncSha256": HASH,
    "mimeType": "application/was",
    "stickerType": "lottie",
}
APPLIED = {"success": True, "data": {"status": "applied"}}
REQUESTED = {"success": True, "data": {"status": "requested", "requestId": "request_1"}}
FAVORITE = {"fileSha256": HASH, "favorite": True, "descriptor": DESCRIPTOR}

CASES = [
    (
        "GET",
        "?collection=favorite&limit=20",
        None,
        {
            "success": True,
            "data": [{"fileSha256": HASH, "favorite": True, "stickerType": "future"}],
            "nextCursor": None,
        },
        lambda c: c.stickers.list("a/b", {"collection": "favorite", "limit": 20}),
    ),
    ("PUT", "/favorite", FAVORITE, APPLIED, lambda c: c.stickers.set_favorite("a/b", FAVORITE)),
    (
        "PUT",
        "/favorite",
        {"fileSha256": HASH, "favorite": False},
        APPLIED,
        lambda c: c.stickers.set_favorite("a/b", {"fileSha256": HASH, "favorite": False}),
    ),
    (
        "POST",
        "/recents/remove",
        {"fileSha256": HASH, "lastStickerSentTs": 0},
        APPLIED,
        lambda c: c.stickers.remove_recent("a/b", {"fileSha256": HASH, "lastStickerSentTs": 0}),
    ),
    (
        "POST",
        "/reuploads",
        {"fileSha256s": [HASH]},
        REQUESTED,
        lambda c: c.stickers.request_reupload("a/b", [HASH]),
    ),
    (
        "POST",
        "/recents/bootstrap",
        None,
        REQUESTED,
        lambda c: c.stickers.request_recents("a/b"),
    ),
]


@pytest.mark.parametrize("method,suffix,body,reply,invoke", CASES)
async def test_sticker_routes(method, suffix, body, reply, invoke):
    def handler(request):
        assert request.url.host == "eu.messaging.polymorfa.com"
        assert request.url.raw_path.decode() == "/messaging/a%2Fb/stickers" + suffix
        assert request.method == method
        assert (json.loads(request.content) if request.content else None) == body
        return httpx.Response(200, json=reply)

    async with AsyncMessagingClient(KEY, http_transport=httpx.MockTransport(handler)) as client:
        assert (await invoke(client)).data == reply


async def test_phone_requests_are_not_repeated_after_an_unknown_outcome():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(503, json={"error": {"code": "service_unavailable"}})

    async with AsyncMessagingClient(KEY, http_transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ServerError):
            await client.stickers.request_recents("support")
    assert len(calls) == 1


STICKERS = [
    {"sticker": {"url": "https://example.com/a.webp", "emojis": ["🙂"]}},
    {"sticker": {"base64": "aA==", "accessibilityLabel": ""}},
    {
        "stickerPack": {
            "id": "pack_1",
            "name": "Pack",
            "publisher": "Example",
            "items": [{"url": "https://example.com/a.webp"}, {"base64": "aA=="}],
        }
    },
    {"stickerPack": {"forwardMedia": "aA=="}},
]


@pytest.mark.parametrize("content", STICKERS)
async def test_sticker_and_pack_messages_are_sent_as_written(content):
    def handler(request):
        assert json.loads(request.content)["content"] == content
        return httpx.Response(200, json={"success": True, "data": {"id": "1"}})

    async with AsyncMessagingClient(KEY, http_transport=httpx.MockTransport(handler)) as client:
        await client.messages.send(
            "support", {"conversation": {"phoneNumber": "+15551234567"}, "content": content}
        )
