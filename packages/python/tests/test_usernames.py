"""WhatsApp usernames: own username, recipients, errors and key handling."""

import json
import logging
import traceback

import httpx
import pytest

from polymorfa import (
    AsyncMessagingClient,
    AuthorizationError,
    ConflictError,
    ConnectionError,
    Credential,
    NotFoundError,
    RateLimitError,
    ValidationError,
    is_known_error_code,
)

CREDENTIAL = Credential("team_api_key", "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k")
KEY = "AB12CD"
KEYED = {"username": "example", "usernameKey": KEY}
OWN = {"username": "acme", "state": "ACTIVE", "hasKey": True}
OK = {"success": True}


def client(handler):
    return AsyncMessagingClient(
        CREDENTIAL, http_transport=httpx.MockTransport(handler), max_network_retries=0
    )


CASES = [
    ("GET", "/profile/username", None, {"data": OWN}, lambda c: c.profile.get_username("s")),
    (
        "GET",
        "/profile/username/availability?username=acme",
        None,
        {"data": {"available": False, "suggestions": ["acme_shop"]}},
        lambda c: c.profile.check_username("s", "acme"),
    ),
    (
        "PUT",
        "/profile/username",
        {"username": "acme"},
        OK,
        lambda c: c.profile.set_username("s", "acme"),
    ),
    ("DELETE", "/profile/username", None, OK, lambda c: c.profile.delete_username("s")),
    (
        "PUT",
        "/profile/username/key",
        {"key": KEY},
        OK,
        lambda c: c.profile.set_username_key("s", KEY),
    ),
    (
        "PUT",
        "/profile/username/key",
        {"key": "0042"},
        OK,
        lambda c: c.profile.set_username_key("s", "0042"),
    ),
    ("DELETE", "/profile/username/key", None, OK, lambda c: c.profile.delete_username_key("s")),
    (
        "GET",
        "/identities/resolve?username=example&usernameKey=AB12CD",
        None,
        {"data": {"id": "42"}},
        lambda c: c.identities.resolve("s", KEYED),
    ),
    (
        "POST",
        "/messages/send",
        {"conversation": {"username": "example"}, "content": {"text": "Hello"}},
        OK,
        lambda c: c.messages.send(
            "s", {"conversation": {"username": "example"}, "content": {"text": "Hello"}}
        ),
    ),
    (
        "POST",
        "/messages/send",
        {"conversation": KEYED, "content": {"text": "Hello"}},
        OK,
        lambda c: c.messages.send("s", {"conversation": KEYED, "content": {"text": "Hello"}}),
    ),
    (
        "POST",
        "/messages/seen",
        {"conversation": KEYED, "id": "1"},
        OK,
        lambda c: c.messages.mark_seen("s", {"conversation": KEYED, "id": "1"}),
    ),
    (
        "POST",
        "/messages/typing",
        {"conversation": KEYED, "state": "typing"},
        OK,
        lambda c: c.messages.set_typing("s", {"conversation": KEYED, "state": "typing"}),
    ),
    (
        "POST",
        "/messages/react",
        {"conversation": KEYED, "id": "1", "reaction": "+"},
        OK,
        lambda c: c.messages.react("s", {"conversation": KEYED, "id": "1", "reaction": "+"}),
    ),
    (
        "POST",
        "/messages/star",
        {"conversation": KEYED, "id": "1", "star": True},
        OK,
        lambda c: c.messages.star("s", {"conversation": KEYED, "id": "1", "star": True}),
    ),
    (
        "POST",
        "/messages/star",
        {"conversation": {"id": "42", "username": "x"}, "id": "1", "star": True},
        OK,
        lambda c: c.messages.star(
            "s", {"conversation": {"id": "42", "username": "x"}, "id": "1", "star": True}
        ),
    ),
]


@pytest.mark.parametrize("method,suffix,body,fixture,invoke", CASES)
async def test_wire(method, suffix, body, fixture, invoke):
    def handler(request):
        assert request.method == method
        assert request.url.raw_path.decode() == "/messaging/s" + suffix
        assert (json.loads(request.content) if request.content else None) == body
        return httpx.Response(200, json=fixture)

    async with client(handler) as sdk:
        assert (await invoke(sdk)).data == fixture


@pytest.mark.parametrize(
    "param,invoke",
    [
        ("username", lambda c: c.profile.set_username("s", "ab")),
        ("username", lambda c: c.profile.check_username("s", "a" * 36)),
        *(
            (param, invoke)
            for key in ("ab12cd", "12345", "AB12C", "AB12CD\n", "٠١٢٣", "")
            for param, invoke in (
                ("key", lambda c, key=key: c.profile.set_username_key("s", key)),
                (
                    "usernameKey",
                    lambda c, key=key: c.identities.resolve(
                        "s", {"username": "example", "usernameKey": key}
                    ),
                ),
                (
                    "conversation.usernameKey",
                    lambda c, key=key: c.messages.mark_seen(
                        "s",
                        {"conversation": {"username": "example", "usernameKey": key}, "id": "1"},
                    ),
                ),
            )
        ),
        (
            "conversation.usernameKey",
            lambda c: c.messages.star(
                "s", {"conversation": {"id": "42", "usernameKey": "1234"}, "id": "1", "star": True}
            ),
        ),
        (
            "conversation.username",
            lambda c: c.messages.set_typing(
                "s", {"conversation": {"username": "ab"}, "state": "typing"}
            ),
        ),
        (
            "conversation",
            lambda c: c.messages.react("s", {"conversation": {}, "id": "1", "reaction": "+"}),
        ),
    ],
)
async def test_invalid_values_are_refused_before_a_request(param, invoke):
    def handler(request):
        raise AssertionError("an invalid request was sent")

    async with client(handler) as sdk:
        with pytest.raises(ValidationError) as failure:
            await invoke(sdk)
    assert failure.value.param == param and failure.value.code == "invalid_parameter"
    assert "ab12cd" not in str(failure.value) + repr(failure.value)


@pytest.mark.parametrize(
    "status,code,error",
    [
        (409, "username_not_available", ConflictError),
        (429, "username_change_limit", RateLimitError),
        (403, "username_change_blocked", AuthorizationError),
        (404, "username_not_found", NotFoundError),
        (400, "username_key_required", ValidationError),
        (429, "username_key_rate_limited", RateLimitError),
    ],
)
async def test_error_codes(status, code, error):
    body = {"error": {"code": code, "message": "Readable.", "details": {"usernameKey": KEY}}}
    async with client(lambda _: httpx.Response(status, json=body)) as sdk:
        with pytest.raises(error) as failure:
            await sdk.identities.resolve("s", KEYED)
    assert failure.value.code == code and is_known_error_code(code)
    assert KEY not in repr(failure.value.details)


async def test_the_key_is_not_logged_or_put_in_a_connection_error(caplog):
    caplog.set_level(logging.DEBUG)
    async with client(lambda _: httpx.Response(200, json={"data": {"id": "42"}})) as sdk:
        await sdk.identities.resolve("s", KEYED)
    assert "username=example" in caplog.text and KEY not in caplog.text

    def refuse(request):
        raise httpx.ConnectError(f"no route to {request.url}", request=request)

    async with client(refuse) as sdk:
        with pytest.raises(ConnectionError) as failure:
            await sdk.identities.resolve("s", KEYED)
    assert KEY not in "".join(traceback.format_exception(failure.value))
    assert KEY not in caplog.text
