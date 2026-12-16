"""Team GDPR and LGPD data rights resource."""

from __future__ import annotations

from typing import Literal

from typing_extensions import NotRequired, TypedDict

from .messaging import O, segment
from .platform import PlatformResource
from .platform_core import ProjectDeletionAccepted
from .transport import ApiResponse, JsonObject, RequestOptions

__all__ = [
    "CreateDataRightsRequest",
    "DataExportDownloadLink",
    "DataExportJob",
    "DataExportList",
    "DataExportPart",
    "DataExportPartStatus",
    "DataExportStatus",
    "DataInventory",
    "DataRights",
    "DataRightsJurisdiction",
    "DataRightsLocale",
    "DataRightsRequest",
    "DataRightsRequestList",
    "DataRightsRequestStatus",
    "DataRightsRequestType",
    "ProjectDeletionAccepted",
]

DataRightsLocale = Literal["en", "pt-BR"]
DataRightsJurisdiction = Literal["gdpr", "lgpd", "other"]
DataRightsRequestType = Literal[
    "rectification",
    "restriction",
    "objection",
    "consent_withdrawal",
    "support_conversations_export",
    "support_conversations_erasure",
    "automated_decision_review",
    "anonymization_or_blocking",
    "third_party_sharing_info",
]
DataRightsRequestStatus = Literal["open", "in_review", "completed", "rejected", "cancelled"]
DataExportStatus = Literal["queued", "building", "ready", "partial", "failed", "expired"]
DataExportPartStatus = Literal["queued", "building", "ready", "failed", "expired"]


class CreateDataRightsRequest(TypedDict):
    requestType: DataRightsRequestType
    jurisdiction: NotRequired[DataRightsJurisdiction]
    details: str
    locale: NotRequired[DataRightsLocale]


class DataInventory(TypedDict):
    scope: Literal["team"]
    locale: DataRightsLocale
    activeRegions: list[str]
    categories: list[JsonObject]
    rights: list[JsonObject]


class DataExportPart(TypedDict):
    id: str
    jobId: str
    region: str
    status: DataExportPartStatus
    byteSize: int | None
    contentSha256: str | None
    recordCount: int
    fileManifest: list[JsonObject]
    downloadCount: int
    failureCode: str | None
    readyAt: str | None
    expiresAt: str


class DataExportJob(TypedDict):
    id: str
    scope: Literal["account", "team"]
    userId: str
    teamId: str | None
    status: DataExportStatus
    locale: DataRightsLocale
    formatVersion: str
    expectedRegions: list[str]
    failureCode: str | None
    createdAt: str
    startedAt: str | None
    completedAt: str | None
    expiresAt: str
    parts: list[DataExportPart]


class DataExportList(TypedDict):
    items: list[DataExportJob]


class DataExportDownloadLink(TypedDict):
    downloadUrl: str
    expiresAt: str
    region: str
    byteSize: int | None
    sha256: str | None
    singleUse: Literal[True]


class DataRightsRequest(TypedDict):
    id: str
    scope: Literal["account", "team"]
    userId: str
    teamId: str | None
    requestType: DataRightsRequestType
    jurisdiction: DataRightsJurisdiction
    status: DataRightsRequestStatus
    details: str
    contactEmail: str
    dueAt: str
    resolutionNote: str | None
    handledByEmail: str | None
    handledAt: str | None
    createdAt: str
    updatedAt: str


class DataRightsRequestList(TypedDict):
    items: list[DataRightsRequest]


class DataRights(PlatformResource):
    async def get_inventory(
        self,
        *,
        locale: DataRightsLocale | None = None,
        options: RequestOptions = O,
    ) -> ApiResponse[DataInventory]:
        return await self._unwrapped(
            "GET",
            "/platform/data/inventory",
            query={"locale": locale} if locale is not None else None,
            options=options,
        )

    async def list_exports(self, *, options: RequestOptions = O) -> ApiResponse[DataExportList]:
        return await self._unwrapped("GET", "/platform/data/exports", options=options)

    async def create_export(
        self,
        *,
        locale: DataRightsLocale | None = None,
        options: RequestOptions = O,
    ) -> ApiResponse[DataExportJob]:
        body = {"locale": locale} if locale is not None else {}
        return await self._unwrapped("POST", "/platform/data/exports", body=body, options=options)

    async def get_export(
        self, export_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[DataExportJob]:
        return await self._unwrapped(
            "GET", f"/platform/data/exports/{segment(export_id)}", options=options
        )

    async def issue_download_link(
        self, export_id: str, part_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[DataExportDownloadLink]:
        return await self._unwrapped(
            "POST",
            f"/platform/data/exports/{segment(export_id)}/parts/{segment(part_id)}/download-link",
            options=options,
        )

    async def download_part(
        self,
        export_id: str,
        part_id: str,
        token: str,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[bytes]:
        path = f"/platform/data/exports/{segment(export_id)}/parts/{segment(part_id)}/download"
        response, metadata = await self._transport.open_stream(
            "GET",
            path,
            query={"token": token},
            options=options,
            accept="application/zip, application/octet-stream",
        )
        try:
            await self._transport._read_body(response, metadata)
            data = response.content
        finally:
            await response.aclose()
        return ApiResponse(data=data, metadata=metadata)

    async def list_requests(
        self, *, options: RequestOptions = O
    ) -> ApiResponse[DataRightsRequestList]:
        return await self._unwrapped("GET", "/platform/data/requests", options=options)

    async def create_request(
        self, body: CreateDataRightsRequest, *, options: RequestOptions = O
    ) -> ApiResponse[DataRightsRequest]:
        return await self._unwrapped("POST", "/platform/data/requests", body=body, options=options)
