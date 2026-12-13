"""Trusted-server onboarding continuation."""

from __future__ import annotations

from typing_extensions import NotRequired, TypedDict

from .messaging import O, Resource
from .models import Envelope
from .transport import ApiResponse, RequestOptions


class SignupResult(TypedDict):
    code: str
    wabaId: str
    phoneNumberId: str
    coexistence: NotRequired[bool]
    historySync: NotRequired[bool]


class EmbeddedSignup(TypedDict):
    quicklinkId: str
    projectId: NotRequired[str]
    result: NotRequired[SignupResult]


class SignupStage(TypedDict):
    stage: str


class CloudOnboarding(Resource):
    async def advance(
        self, body: EmbeddedSignup, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[SignupStage]]:
        self._server()
        return await self._request(
            "POST", "/messaging/cloud-api/embedded-signup", body=body, options=options
        )
