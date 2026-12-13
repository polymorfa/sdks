"""Terms that some features require before they can be turned on."""

from __future__ import annotations

from typing import Literal

from typing_extensions import TypedDict

from .messaging import O, segment
from .platform import PlatformResource
from .transport import ApiResponse, RequestOptions

FeatureTermsScopeKind = Literal["team", "project", "customer", "connection"]
FeatureTermsLocale = Literal["en", "pt-BR"]


class FeatureTermsScope(TypedDict):
    kind: FeatureTermsScopeKind
    id: str


class FeatureTermsVersion(TypedDict):
    version: str
    textDigest: str
    locale: FeatureTermsLocale
    terms: str
    withdrawal: str
    settingRevision: int
    publishedAt: str


class FeatureTermsAcceptance(TypedDict):
    id: str
    action: Literal["accept", "withdraw"]
    version: str
    acceptedAt: str | None
    withdrawnAt: str | None
    evidence: Literal["explicit", "legacy"]


class FeatureTermsWaiver(TypedDict):
    type: Literal["none", "ban_credit"]
    trigger: Literal["none", "while_on", "per_use"]
    days: int


class FeatureTermsItem(TypedDict):
    key: str
    title: str
    scope: FeatureTermsScope
    allowedScopes: list[FeatureTermsScopeKind]
    waiver: FeatureTermsWaiver
    termsUrl: str
    publication: Literal["pending", "published"]
    current: FeatureTermsVersion | None
    accepted: bool
    acceptance: FeatureTermsAcceptance | None


class FeatureTermsList(TypedDict):
    items: list[FeatureTermsItem]


class AcceptFeatureTerms(TypedDict):
    """Send the version, digest and locale returned by ``list``."""

    scope: FeatureTermsScope
    version: str
    textDigest: str
    locale: FeatureTermsLocale


class FeatureTerms(PlatformResource):
    async def list(
        self,
        *,
        scope_kind: FeatureTermsScopeKind | None = None,
        scope_id: str | None = None,
        locale: FeatureTermsLocale | None = None,
        options: RequestOptions = O,
    ) -> ApiResponse[FeatureTermsList]:
        """List terms and this scope's acceptance. The scope defaults to the team."""
        return await self._unwrapped(
            "GET",
            "/platform/feature-terms",
            query={"scopeKind": scope_kind, "scopeId": scope_id, "locale": locale},
            options=options,
        )

    async def accept(
        self, key: str, body: AcceptFeatureTerms, *, options: RequestOptions = O
    ) -> ApiResponse[FeatureTermsAcceptance]:
        """Record acceptance. Accepting terms does not turn the feature on."""
        return await self._unwrapped(
            "POST", f"/platform/feature-terms/{segment(key)}/accept", body=body, options=options
        )

    async def withdraw(
        self, key: str, scope: FeatureTermsScope, *, options: RequestOptions = O
    ) -> ApiResponse[FeatureTermsAcceptance | None]:
        """Record a withdrawal. ``data`` is ``None`` when nothing was accepted."""
        return await self._unwrapped(
            "POST",
            f"/platform/feature-terms/{segment(key)}/withdraw",
            body={"scope": scope},
            options=options,
        )
