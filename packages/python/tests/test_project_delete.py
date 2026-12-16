import asyncio

import httpx

from polymorfa import AsyncClient, Credential

KEY = Credential("team_api_key", "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k")


def test_project_delete():
    asyncio.run(_run_project_delete())


async def _run_project_delete():
    seen: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.method, request.url.raw_path.decode()))
        return httpx.Response(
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
        )

    async with AsyncClient(
        KEY,
        base_url="https://api.polymorfa.test",
        http_transport=httpx.MockTransport(handler),
    ) as client:
        deleted = await client.projects.delete("proj-1")
        assert deleted.data["data"]["status"] == "deleting"
        assert deleted.data["data"]["connectionsQueued"] == 1

    assert seen == [("DELETE", "/platform/projects/proj-1")]
