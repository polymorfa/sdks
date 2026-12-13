import json
from pathlib import Path

import httpx
import pytest

from polymorfa import (
    MESSAGING_REGIONS,
    AsyncClient,
    AsyncMessagingClient,
    AsyncProjectClient,
    AsyncSystemClient,
    CallsClient,
    ConfigurationError,
    Credential,
    LifecycleSocket,
    MediaSocket,
    PolymorfaError,
    RequestOptions,
)
from polymorfa.calls_lifecycle import socket_base_url
from polymorfa.hosts import api_service_for

FIXTURE = json.loads(
    (
        Path(__file__).resolve().parents[3] / "contracts/fixtures/regional-routing.v1.json"
    ).read_text()
)
KEY = Credential("team_api_key", "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k")
TOKEN = Credential("project_token", "pmfa_pt_AAECAwQFBgcICQoLDA0ODxAREhM73f-k")
PLATFORM = "https://eu.platform.polymorfa.com"


def recorder(reply=None):
    urls = []

    def handler(request):
        urls.append(str(request.url))
        return reply or httpx.Response(200, json={"data": []})

    return urls, httpx.MockTransport(handler)


def test_every_documented_route_has_its_service():
    assert FIXTURE["cases"]
    for case in FIXTURE["cases"]:
        assert api_service_for(case["method"], case["path"]) == case["service"], case
        if case["method"] == "GET":
            assert api_service_for("HEAD", case["path"]) == case["service"], case


@pytest.mark.parametrize("region", MESSAGING_REGIONS)
async def test_every_documented_route_is_sent_to_its_regional_host(region):
    urls, transport = recorder()
    async with AsyncMessagingClient(KEY, region=region, http_transport=transport) as client:
        for case in FIXTURE["cases"]:
            await client.raw.request(case["method"], case["path"])
    hosts = FIXTURE["hosts"]
    assert urls == [
        (hosts["platform"] if case["service"] == "platform" else hosts["messaging"][region])
        + case["path"]
        for case in FIXTURE["cases"]
    ]


async def test_one_client_uses_both_services_and_project_views_keep_the_region():
    urls, transport = recorder()
    async with AsyncClient(KEY, region="br", http_transport=transport) as client:
        await client.projects.list()
        await client.connections.list()
        await client.project("p1").raw.request("GET", "/flows")
    async with AsyncProjectClient(TOKEN, "p1", region="br", http_transport=transport) as project:
        await project.raw.request("GET", "/flows")
    assert urls == [
        PLATFORM + "/platform/projects",
        "https://br.messaging.polymorfa.com/platform/connections",
        "https://br.messaging.polymorfa.com/platform/projects/p1/flows",
        "https://br.messaging.polymorfa.com/platform/projects/p1/flows",
    ]


async def test_defaults_to_eu_and_specific_overrides_win():
    urls, transport = recorder()
    async with AsyncMessagingClient(KEY, http_transport=transport) as client:
        await client.raw.request("GET", "/messaging/a/groups")
    async with AsyncMessagingClient(
        KEY,
        base_url="http://localhost:8080/",
        messaging_base_url="https://messaging.example",
        http_transport=transport,
    ) as client:
        await client.raw.request("GET", "/platform/projects")
        await client.raw.request("GET", "/messaging/a/groups")
    async with AsyncMessagingClient(
        KEY, platform_base_url="https://platform.example", http_transport=transport
    ) as client:
        await client.raw.request("GET", "/platform/projects")
        await client.raw.request("GET", "/messaging/a/groups")
    assert urls == [
        "https://eu.messaging.polymorfa.com/messaging/a/groups",
        "http://localhost:8080/platform/projects",
        "https://messaging.example/messaging/a/groups",
        "https://platform.example/platform/projects",
        "https://eu.messaging.polymorfa.com/messaging/a/groups",
    ]


@pytest.mark.parametrize(
    "path",
    [
        "/messaging/../platform/projects",
        "/messaging/%2e%2e/platform/projects",
        "/messaging/%2E./platform/projects",
        "/./platform/projects",
        "//other.example/platform/projects",
        "/platform\\projects",
        "/platform/projects?x=1",
        "https://other.example/platform/projects",
    ],
)
async def test_paths_that_a_server_could_rewrite_are_refused_before_sending(path):
    urls, transport = recorder()
    async with AsyncMessagingClient(KEY, http_transport=transport) as client:
        with pytest.raises(ConfigurationError):
            await client.raw.request("GET", path)
    assert urls == []


async def test_raw_requests_can_name_the_service_of_a_newer_route():
    urls, transport = recorder()
    async with AsyncMessagingClient(KEY, http_transport=transport) as client:
        await client.raw.request("GET", "/platform/new-route")
        await client.raw.request("GET", "/platform/new-route", service="platform")
        with pytest.raises(ConfigurationError):
            await client.raw.request("GET", "/platform/new-route", service="other")
    assert urls == [
        "https://eu.messaging.polymorfa.com/platform/new-route",
        PLATFORM + "/platform/new-route",
    ]


async def test_liveness_is_checked_on_the_platform_host():
    urls, transport = recorder(httpx.Response(200, json={"status": "ok"}))
    async with AsyncSystemClient(http_transport=transport) as client:
        await client.ping()
    assert urls == [PLATFORM + "/ping"]


@pytest.mark.parametrize("client", [AsyncClient, AsyncMessagingClient])
def test_an_unknown_region_names_the_valid_ones(client):
    with pytest.raises(ConfigurationError, match=r"region must be one of: eu, br\."):
        client(KEY, region="us")


@pytest.mark.parametrize("option", ["base_url", "platform_base_url", "messaging_base_url"])
@pytest.mark.parametrize(
    "value",
    [
        "nope",
        "http://example.com",
        "https://user:secret@example.com",
        "https://example.com/v1",
        "https://example.com?x=1",
    ],
)
def test_invalid_hosts_are_refused_by_option_name(option, value):
    with pytest.raises(ConfigurationError) as caught:
        AsyncMessagingClient(KEY, **{option: value})
    assert option in str(caught.value) and "secret" not in str(caught.value)


async def test_a_misdirected_request_is_not_sent_to_another_host():
    urls, transport = recorder(
        httpx.Response(
            421,
            json={
                "error": {
                    "code": "misdirected_request",
                    "message": "This route belongs to the resource's Messaging service.",
                }
            },
        )
    )
    async with AsyncMessagingClient(KEY, http_transport=transport) as client:
        with pytest.raises(PolymorfaError) as caught:
            await client.raw.request(
                "GET", "/platform/projects", options=RequestOptions(max_network_retries=3)
            )
    assert caught.value.status == 421 and caught.value.code == "misdirected_request"
    assert len(urls) == 1


def test_calls_use_the_region_of_the_connection():
    assert socket_base_url() == "wss://eu.messaging.polymorfa.com"
    assert socket_base_url(region="br") == "wss://br.messaging.polymorfa.com"
    assert socket_base_url("http://127.0.0.1:9000") == "ws://127.0.0.1:9000"
    with pytest.raises(ConfigurationError):
        socket_base_url("ws://example.com")
    for build in (
        lambda: CallsClient(KEY.value, "support", region="us"),
        lambda: LifecycleSocket(KEY.value, region="us"),
        lambda: MediaSocket(KEY, "call_1", "connection_1", region="us"),
    ):
        with pytest.raises(ConfigurationError, match=r"region must be one of: eu, br\."):
            build()
