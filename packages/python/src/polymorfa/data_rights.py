"""Team GDPR and LGPD data rights resource."""

from __future__ import annotations

from typing import Any, Literal

from typing_extensions import NotRequired, TypedDict

from .messaging import O, segment
from .platform import PlatformResource
from .transport import ApiResponse, RequestOptions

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


class CreateDataRightsRequest(TypedDict):
    requestType: DataRightsRequestType
    jurisdiction: DataRightsJurisdiction
    details: str
    locale: NotRequired[DataRightsLocale]


class ProjectDeletionAccepted(TypedDict):
    commandId: str
    operationId: str
    status: Literal["deleting"]
    connectionsQueued: int


class DataRights(PlatformResource):
    async def get_inventory(
        self,
        *,
        locale: DataRightsLocale | None = None,
        options: RequestOptions = O,
    ) -> ApiResponse[dict[str, Any]]:
        return await self._unwrapped(
            "GET",
            "/platform/data/inventory",
            query={"locale": locale} if locale is not None else None,
            options=options,
        )

    async def list_exports(
        self, *, options: RequestOptions = O
    ) -> ApiResponse[dict[str, Any]]:
        return await self._unwrapped("GET", "/platform/data/exports", options=options)

    async def create_export(
        self,
        *,
        locale: DataRightsLocale | None = None,
        options: RequestOptions = O,
    ) -> ApiResponse[dict[str, Any]]:
        body = {"locale": locale} if locale is not None else {}
        return await self._unwrapped(
            "POST", "/platform/data/exports", body=body, options=options
        )

    async def get_export(
        self, export_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[dict[str, Any]]:
        return await self._unwrapped(
            "GET", f"/platform/data/exports/{segment(export_id)}", options=options
        )

    async def issue_download_link(
        self, export_id: str, part_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[dict[str, Any]]:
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
            data = await response.aread()
        finally:
            await response.aclose()
        return ApiResponse(data=data, metadata=metadata)

    async def list_requests(
        self, *, options: RequestOptions = O
    ) -> ApiResponse[dict[str, Any]]:
        return await self._unwrapped("GET", "/platform/data/requests", options=options)

    async def create_request(
        self, body: CreateDataRightsRequest, *, options: RequestOptions = O
    ) -> ApiResponse[dict[str, Any]]:
        return await self._unwrapped(
            "POST", "/platform/data/requests", body=body, options=options
        )
