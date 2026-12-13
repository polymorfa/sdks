"""Recent and favorite stickers of a linked-device Connection."""

from __future__ import annotations

import builtins
from collections.abc import Mapping
from typing import Literal, cast

from typing_extensions import NotRequired, TypedDict

from .direct_media import StickerType
from .messaging import O, Resource, segment
from .models import Envelope
from .transport import ApiResponse, QueryValue, RequestOptions

StickerCollection = Literal["recent", "favorite"]


class StickerDescriptor(TypedDict):
    """WhatsApp media reference. ``application/was`` needs ``stickerType: "lottie"``."""

    directPath: str
    mediaKey: str
    fileSha256: str
    fileEncSha256: str
    mimeType: Literal["image/webp", "application/was"]
    fileLength: NotRequired[int]
    width: NotRequired[int]
    height: NotRequired[int]
    stickerType: NotRequired[StickerType]


class StoredSticker(TypedDict):
    fileSha256: str
    favorite: bool
    lastStickerSentTs: NotRequired[int]
    media: NotRequired[str]
    descriptor: NotRequired[StickerDescriptor]
    stickerType: NotRequired[StickerType]
    emojis: NotRequired[list[str]]
    accessibilityLabel: NotRequired[str]


class ListStickersParams(TypedDict, total=False):
    collection: StickerCollection
    limit: int
    cursor: str


class StickerPage(TypedDict):
    success: Literal[True]
    data: list[StoredSticker]
    nextCursor: str | None


class AddFavoriteSticker(TypedDict):
    fileSha256: str
    favorite: Literal[True]
    descriptor: StickerDescriptor


class RemoveFavoriteSticker(TypedDict):
    fileSha256: str
    favorite: Literal[False]


class RemoveRecentSticker(TypedDict):
    fileSha256: str
    lastStickerSentTs: int


class StickerChange(TypedDict):
    status: Literal["applied"]


class StickerRequest(TypedDict):
    """WhatsApp accepted the request. Results arrive later as events."""

    status: Literal["requested"]
    requestId: str


class Stickers(Resource):
    def _path(self, connection: str) -> str:
        return f"/messaging/{segment(connection)}/stickers"

    async def list(
        self,
        connection: str,
        params: ListStickersParams | None = None,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[StickerPage]:
        """List stored stickers. Requires HMS."""
        return await self._request(
            "GET",
            self._path(connection),
            query=cast(Mapping[str, QueryValue], params or {}),
            options=options,
        )

    async def set_favorite(
        self,
        connection: str,
        body: AddFavoriteSticker | RemoveFavoriteSticker,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[Envelope[StickerChange]]:
        """Add or remove a favorite. Adding one needs its media descriptor."""
        return await self._request(
            "PUT", self._path(connection) + "/favorite", body=body, options=options
        )

    async def remove_recent(
        self, connection: str, body: RemoveRecentSticker, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[StickerChange]]:
        return await self._request(
            "POST", self._path(connection) + "/recents/remove", body=body, options=options
        )

    async def request_reupload(
        self,
        connection: str,
        file_sha256s: builtins.list[str],
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[Envelope[StickerRequest]]:
        """Ask the phone to upload 1 to 100 stickers again.

        Each result arrives as a ``sticker.update`` event.
        """
        return await self._request(
            "POST",
            self._path(connection) + "/reuploads",
            body={"fileSha256s": file_sha256s},
            options=options,
        )

    async def request_recents(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[StickerRequest]]:
        """Ask the phone for its recent stickers. They arrive with ``history.sync``."""
        return await self._request(
            "POST", self._path(connection) + "/recents/bootstrap", options=options
        )
