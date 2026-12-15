import asyncio

import httpx

from polymorfa import AsyncClient, ConnectionError, Credential, TimeoutError

KEY = Credential("team_api_key", "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k")


def test_data_rights_and_project_delete():
    asyncio.run(_run_data_rights_and_project_delete())


async def _run_data_rights_and_project_delete():
    seen: list[tuple[str, str]] = []
    replies = [
        httpx.Response(
            200,
            json={
                "success": True,
                "data": {"scope": "team", "locale": "pt-BR", "activeRegions": ["platform", "br"]},
            },
        ),
        httpx.Response(200, json={"success": True, "data": {"items": []}}),
        httpx.Response(202, json={"success": True, "data": {"id": "exp-1", "status": "queued"}}),
        httpx.Response(200, json={"success": True, "data": {"id": "exp-1", "status": "ready"}}),
        httpx.Response(
            200,
            json={
                "success": True,
                "data": {
                    "downloadUrl": "/platform/data/exports/exp-1/parts/part-1/download?token=tok",
                    "singleUse": True,
                },
            },
        ),
        httpx.Response(200, content=b"PK\x03\x04", headers={"content-type": "application/zip"}),
        httpx.Response(200, json={"success": True, "data": {"items": []}}),
        httpx.Response(201, json={"success": True, "data": {"id": "req-1", "status": "open"}}),
        httpx.Response(
            202,
            json={
                "success": True,
                "data": {
                    "commandId": "cmd-1",
                    "operationId": "op-1",
                    "status": "deleting",
                    "connectionsQueued": 1,
                },
            },
        ),
    ]

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.method, request.url.raw_path.decode()))
        return replies.pop(0)

    async with AsyncClient(
        KEY,
        base_url="https://api.polymorfa.test",
        http_transport=httpx.MockTransport(handler),
    ) as client:
        assert (await client.data.get_inventory(locale="pt-BR")).data["locale"] == "pt-BR"
        assert (await client.data.list_exports()).data["items"] == []
        assert (await client.data.create_export(locale="en")).data["id"] == "exp-1"
        assert (await client.data.get_export("exp-1")).data["status"] == "ready"
        assert (await client.data.issue_download_link("exp-1", "part-1")).data["singleUse"] is True
        assert (await client.data.download_part("exp-1", "part-1", "tok")).data == b"PK\x03\x04"
        assert (await client.data.list_requests()).data["items"] == []
        assert (
            await client.data.create_request(
                {"requestType": "rectification", "jurisdiction": "lgpd", "details": "Update email"}
            )
        ).data["id"] == "req-1"
        assert (await client.projects.delete("proj-1")).data["data"]["status"] == "deleting"

    assert seen == [
        ("GET", "/platform/data/inventory?locale=pt-BR"),
        ("GET", "/platform/data/exports"),
        ("POST", "/platform/data/exports"),
        ("GET", "/platform/data/exports/exp-1"),
        ("POST", "/platform/data/exports/exp-1/parts/part-1/download-link"),
        ("GET", "/platform/data/exports/exp-1/parts/part-1/download?token=tok"),
        ("GET", "/platform/data/requests"),
        ("POST", "/platform/data/requests"),
        ("DELETE", "/platform/projects/proj-1"),
    ]


class _FailingStream(httpx.AsyncByteStream):
    def __init__(self, exc: Exception) -> None:
        self._exc = exc

    async def __aiter__(self):
        raise self._exc
        yield b""  # pragma: no cover

    async def aclose(self) -> None:
        return None


def test_download_part_translates_body_errors():
    asyncio.run(_run_download_part_body_errors())


async def _run_download_part_body_errors():
    for exc, expected in [
        (httpx.ReadTimeout("body timed out"), TimeoutError),
        (httpx.ReadError("stream reset"), ConnectionError),
    ]:
        transport = httpx.MockTransport(
            lambda _req, e=exc: httpx.Response(
                200,
                headers={"content-type": "application/zip", "x-request-id": "req_dl"},
                stream=_FailingStream(e),
            )
        )
        async with AsyncClient(
            KEY,
            base_url="https://api.polymorfa.test",
            http_transport=transport,
        ) as client:
            try:
                await client.data.download_part("exp-1", "part-1", "tok")
                raise AssertionError("expected translated SDK error")
            except expected as err:
                assert err.metadata is not None
                assert err.metadata.request_id == "req_dl"
