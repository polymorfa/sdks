import json

import httpx

from polymorfa import AsyncClient, Credential

KEY = Credential("team_api_key", "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k")
SCOPE = {"kind": "connection", "id": "support"}
ACCEPTANCE = {
    "id": "acceptance_1",
    "action": "accept",
    "version": "2026-12-01",
    "acceptedAt": "2026-12-01T10:00:00.000Z",
    "withdrawnAt": None,
    "evidence": "future",
}


async def test_feature_terms_are_listed_accepted_and_withdrawn():
    item = {
        "key": "voip.simultaneous-calls",
        "title": "Simultaneous calls",
        "scope": SCOPE,
        "allowedScopes": ["connection"],
        "waiver": {"type": "ban_credit", "trigger": "while_on", "days": 30},
        "termsUrl": "https://example.com/terms",
        "publication": "published",
        "current": None,
        "accepted": False,
        "acceptance": None,
    }
    accept = {"scope": SCOPE, "version": "2026-12-01", "textDigest": "ab" * 32, "locale": "en"}
    replies = [{"items": [item]}, ACCEPTANCE, None]
    seen = []

    def handler(request):
        seen.append(
            (
                request.method,
                str(request.url),
                json.loads(request.content) if request.content else None,
            )
        )
        return httpx.Response(200, json={"data": replies[len(seen) - 1]})

    async with AsyncClient(KEY, http_transport=httpx.MockTransport(handler)) as client:
        listed = await client.feature_terms.list(
            scope_kind="connection", scope_id="support", locale="pt-BR"
        )
        accepted = await client.feature_terms.accept("a/b", accept)
        withdrawn = await client.feature_terms.withdraw("a/b", SCOPE)
    assert [listed.data, accepted.data, withdrawn.data] == replies
    root = "https://eu.platform.polymorfa.com/platform/feature-terms"
    assert seen == [
        ("GET", root + "?scopeKind=connection&scopeId=support&locale=pt-BR", None),
        ("POST", root + "/a%2Fb/accept", accept),
        ("POST", root + "/a%2Fb/withdraw", {"scope": SCOPE}),
    ]
