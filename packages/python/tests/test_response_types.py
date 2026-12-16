"""Response types match the schemas in the pinned API description."""

import json
from pathlib import Path
from typing import get_args, get_type_hints

import httpx
import pytest

from polymorfa import (
    AsyncClient,
    Credential,
    PlatformCampaignOperation,
    PlatformCampaignOperationFields,
    PlatformCampaignRemoved,
    PlatformCampaignStatus,
    PlatformCampaignStopFields,
    PlatformCampaignStopResult,
    ServerError,
)
from polymorfa import data_rights as R
from polymorfa.campaign_models import PlatformCampaign
from polymorfa.models import PlatformConnection
from polymorfa.platform_core import ProjectDeletionAccepted
from polymorfa.templates import SubmittedTemplate, TemplateSubmission
from polymorfa.transport import Json

ROOT = Path(__file__).resolve().parents[3]
PLATFORM = json.loads((ROOT / "contracts/openapi.platform.json").read_text())
MESSAGING = json.loads((ROOT / "contracts/openapi.messaging.json").read_text())
KEY = Credential("team_api_key", "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k")


def schema(document, name):
    return document["components"]["schemas"][name]


def success_data(document, path, method):
    """The `data` schema of an operation's success response."""
    responses = document["paths"][path][method]["responses"]
    status = next(code for code in responses if code.startswith("2"))
    found = responses[status]["content"]["application/json"]["schema"]
    while "$ref" in found:
        found = schema(document, found["$ref"].split("/")[-1])
    data = found["properties"]["data"]
    while "$ref" in data:
        data = schema(document, data["$ref"].split("/")[-1])
    return data


def keys(typed):
    return typed.__required_keys__ | typed.__optional_keys__


def hints(typed):
    return get_type_hints(typed, localns={"Json": Json})


def matches(typed, contract):
    assert keys(typed) == set(contract["properties"])
    assert typed.__required_keys__ == set(contract["required"])


def test_platform_connection_has_the_home_region():
    contract = schema(PLATFORM, "PlatformConnection")
    matches(PlatformConnection, contract)
    regions, none = get_args(hints(PlatformConnection)["homeRegion"])
    assert none is type(None)
    assert {*get_args(regions), None} == set(contract["properties"]["homeRegion"]["enum"])


@pytest.mark.parametrize(
    "typed,name",
    [
        (R.DataInventory, "PlatformAccessTeamDataInventory"),
        (R.DataExportJob, "PlatformAccessTeamDataExportJob"),
        (R.DataExportPart, "PlatformAccessTeamDataExportPart"),
        (R.DataExportDownloadLink, "PlatformAccessTeamDataExportDownloadLink"),
        (R.DataRightsRequest, "PlatformAccessTeamDataRightsRequest"),
        (ProjectDeletionAccepted, "PlatformAccessDeleteProjectAccepted"),
    ],
)
def test_platform_access_types_match_their_schemas(typed, name):
    matches(typed, schema(PLATFORM, name))


@pytest.mark.parametrize(
    "typed,path,item",
    [
        (R.DataExportList, "/platform/data/exports", R.DataExportJob),
        (R.DataRightsRequestList, "/platform/data/requests", R.DataRightsRequest),
    ],
)
def test_data_rights_lists_carry_typed_items(typed, path, item):
    contract = success_data(PLATFORM, path, "get")
    matches(typed, contract)
    assert hints(typed)["items"] == list[item]


def test_campaign_lifecycle_types_match_their_schemas():
    for action in ("reschedule", "pause", "resume"):
        matches(
            PlatformCampaignOperationFields,
            success_data(PLATFORM, f"/platform/campaigns/{{campaignId}}/{action}", "post"),
        )
    stop = success_data(PLATFORM, "/platform/campaigns/{campaignId}/stop", "post")
    matches(PlatformCampaignStopFields, stop)
    assert set(get_args(PlatformCampaignStatus)) == set(stop["properties"]["status"]["enum"])
    matches(
        PlatformCampaignRemoved,
        success_data(PLATFORM, "/platform/campaigns/{campaignId}", "delete"),
    )


def test_submitted_template_matches_its_schema():
    parts = schema(MESSAGING, "SubmitProjectTemplateResponse")["properties"]["data"]["allOf"]
    template = schema(MESSAGING, parts[0]["$ref"].split("/")[-1])
    assert keys(SubmittedTemplate) == {
        *template["properties"],
        *parts[1]["properties"],
    }
    matches(TemplateSubmission, schema(MESSAGING, "TemplateSubmission"))


async def test_campaign_lifecycle_results_are_typed():
    operation = {"id": "c1", "status": "paused", "operationId": "op_1", "extra": 1}
    replies = {
        "pause": operation,
        "resume": {**operation, "status": "running"},
        "reschedule": operation,
        "stop": {"id": "c1", "status": "cancelled", "operationId": None},
        "duplicate": {"id": "c2", "name": "Copy"},
    }

    def handler(request: httpx.Request) -> httpx.Response:
        action = request.url.path.rsplit("/", 1)[-1]
        return httpx.Response(200, json={"data": replies[action]})

    project = {"projectId": "00000000-0000-4000-8000-000000000002"}
    async with AsyncClient(KEY, http_transport=httpx.MockTransport(handler)) as client:
        paused = (await client.campaigns.pause("c1", project)).data["data"]
        resumed = (await client.campaigns.resume("c1", project)).data["data"]
        moved = (await client.campaigns.reschedule("c1", {**project, "scheduledAt": None})).data[
            "data"
        ]
        stopped = (await client.campaigns.stop("c1", project)).data["data"]
        copy = (await client.campaigns.duplicate("c1", project)).data["data"]

    assert isinstance(paused, PlatformCampaignOperation) and paused == operation
    assert paused.known["operationId"] == "op_1" and resumed.known["status"] == "running"
    assert isinstance(moved, PlatformCampaignOperation)
    assert isinstance(stopped, PlatformCampaignStopResult)
    assert stopped.known["operationId"] is None
    assert isinstance(copy, PlatformCampaign) and copy.known["name"] == "Copy"


async def test_campaign_lifecycle_rejects_a_result_that_is_not_an_object():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"data": None})

    async with AsyncClient(KEY, http_transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ServerError, match="Invalid campaign pause response"):
            await client.campaigns.pause("c1", {"projectId": "p"})
