"""Handwritten Messaging resources; response envelopes retain server extensions."""

from __future__ import annotations

import builtins
import math
import re
from collections.abc import Mapping
from dataclasses import replace
from typing import Literal, TypeVar, cast
from urllib.parse import quote

import httpx

from . import campaign_contract_validation as V
from . import connection_delivery_validation as D
from .business_account_modes import validate_testing_mode_fields
from .cloud import (
    CloudCredentialHealth,
    CloudReauthorization,
    MetaPricingParams,
    MetaPricingSummary,
)
from .downloads import DownloadFile, DownloadStream, DownloadUrl
from .errors import ConfigurationError, ValidationError
from .media import MAX_BYTES
from .media_streams import (
    MediaInput,
    VerifyMode,
    WhatsAppMediaDownload,
    download_whatsapp_media_stream,
)
from .models import (
    AsyncAccepted,
    BusinessProfile,
    CallAcceptance,
    CallAcceptanceResult,
    CallPlacement,
    CallPlacementResult,
    ChatPresenceData,
    Connection,
    ConnectionAccount,
    ConnectionCallsPage,
    ConnectionCallsParams,
    ConnectionRemoved,
    ConnectionStarting,
    ConnectionStopping,
    ConnectionUpdate,
    Contact,
    ContactBlocklist,
    ContactCheck,
    ContactDevice,
    ContactInfo,
    ContactPicture,
    CustomerServiceWindow,
    DataEnvelope,
    EditMessage,
    Envelope,
    HistoryChat,
    HistoryChatsParams,
    HistoryMessage,
    HistoryMessagesParams,
    HistoryPage,
    MessageOperation,
    MessageReceipt,
    MessageResponse,
    MessagingMediaInfo,
    OperationAccepted,
    OwnUsername,
    PairCode,
    PairCodeResult,
    PictureSource,
    PlatformConnection,
    PresenceData,
    PresenceSetResult,
    PresenceSubscription,
    Profile,
    QrCode,
    QuickLink,
    QuickLinkInput,
    QuickLinkStatus,
    Reaction,
    RejectConnectionCall,
    RejectedConnectionCall,
    Seen,
    SendMessage,
    Star,
    StarResult,
    StatusResult,
    Success,
    Typing,
    UpdateCallSettings,
    UsernameAvailability,
    Webhook,
    WebhookCreate,
    WebhookUpdate,
)
from .quicklink_models import Availability
from .transport import ApiResponse, JsonObject, QueryValue, RequestOptions, Transport
from .usernames import validate_conversation, validate_username, validate_username_key
from .voip_models import (
    CallCheck,
    CallCheckRequest,
    CallLinkRequest,
    CallParticipant,
    CallPermission,
    CallReaction,
    CallReport,
    ConnectionCallSettings,
    CreatedCallLink,
    HandRaised,
    PreviewCallLinkRequest,
    PreviewedCallLink,
    WaitingRoomControlRequest,
    WaitingRoomControlResult,
)

T = TypeVar("T")
O = RequestOptions()
# Writable call-setting keys; the API rejects any other key.
_CALL_SETTING_KEYS = frozenset(
    (
        "callsEnabled",
        "conferenceMode",
        "inboundRoute",
        "sipTrunkId",
        "sipClaim",
        "hostCloudApiCalls",
        "simultaneousCalls",
        "acknowledgeRisk",
        "acceptTerms",
        "termsLocale",
        "expectedRevision",
    )
)


def segment(value: str) -> str:
    if not value:
        raise ConfigurationError("identifier")
    return quote(value, safe="")


class Resource:
    def __init__(self, transport: Transport, credential_kind: str) -> None:
        self._transport, self._kind = transport, credential_kind

    def _server(self) -> None:
        if self._kind == "client_token":
            raise ConfigurationError("credential")

    async def _request(
        self,
        method: str,
        path: str,
        *,
        body: object = None,
        query: Mapping[str, QueryValue] | None = None,
        options: RequestOptions = O,
    ) -> ApiResponse[T]:
        return cast(
            ApiResponse[T],
            await self._transport.request(method, path, body=body, query=query, options=options),
        )


class Messages(Resource):
    async def send(
        self, connection: str, body: SendMessage, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[MessageResponse]]:
        """Validate interactive content before an idempotent send, retaining descriptor options."""
        content = body.get("content")
        from .interactive import validate_interactive

        validate_conversation(body)
        validate_interactive(content)
        if isinstance(content, dict) and "sticker" in content:
            from .direct_media import validate_sticker_content

            validate_sticker_content(cast(Mapping[str, object], content)["sticker"])
        if isinstance(content, dict) and any(
            isinstance(part, dict) and "descriptor" in part for part in content.values()
        ):
            from .direct_media import owned_options

            options = owned_options(options)
            body = V.capture(body)
        return await self._request(
            "POST",
            f"/messaging/{segment(connection)}/messages/send",
            body=body,
            options=options.with_idempotency_key(),
        )

    async def react(
        self, connection: str, body: Reaction, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[MessageReceipt]]:
        validate_conversation(body)
        return await self._request(
            "POST",
            f"/messaging/{segment(connection)}/messages/react",
            body=body,
            options=options.with_idempotency_key(),
        )

    async def mark_seen(
        self, connection: str, body: Seen, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[StatusResult]]:
        validate_conversation(body)
        return await self._request(
            "POST", f"/messaging/{segment(connection)}/messages/seen", body=body, options=options
        )

    async def set_typing(
        self, connection: str, body: Typing, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[StatusResult]]:
        validate_conversation(body)
        return await self._request(
            "POST", f"/messaging/{segment(connection)}/messages/typing", body=body, options=options
        )

    async def star(
        self, connection: str, body: Star, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[StarResult]]:
        validate_conversation(body)
        return await self._request(
            "POST", f"/messaging/{segment(connection)}/messages/star", body=body, options=options
        )

    async def operation_status(
        self, connection: str, operation_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[MessageOperation]]:
        self._server()
        return await self._request(
            "GET",
            f"/messaging/{segment(connection)}/operations/{segment(operation_id)}",
            options=options,
        )


class Connections(Resource):
    async def list(
        self, *, options: RequestOptions = O
    ) -> ApiResponse[DataEnvelope[builtins.list[PlatformConnection]]]:
        self._server()
        return await self._request("GET", "/platform/connections", options=options)

    async def retrieve(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[Connection]]:
        self._server()
        return await self._request(
            "GET", f"/platform/connections/{segment(connection)}", options=options
        )

    async def update(
        self, connection: str, body: ConnectionUpdate, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[Connection]]:
        self._server()
        return await self._request(
            "PUT",
            f"/platform/connections/{segment(connection)}",
            body=V.capture(body),
            options=D.options(options, D.configuration_intent(body)),
        )

    async def delete(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[DataEnvelope[ConnectionRemoved]]:
        self._server()
        return await self._request(
            "DELETE", f"/platform/connections/{segment(connection)}", options=options
        )

    async def start(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[DataEnvelope[ConnectionStarting]]:
        self._server()
        return await self._request(
            "POST", f"/platform/connections/{segment(connection)}/start", options=options
        )

    async def stop(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[DataEnvelope[ConnectionStopping]]:
        self._server()
        return await self._request(
            "POST", f"/platform/connections/{segment(connection)}/stop", options=options
        )

    async def restart(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[OperationAccepted]:
        self._server()
        return await self._request(
            "POST", f"/platform/connections/{segment(connection)}/restart", options=options
        )

    async def logout(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[OperationAccepted]:
        self._server()
        return await self._request(
            "POST", f"/platform/connections/{segment(connection)}/logout", options=options
        )

    async def account(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[ConnectionAccount]]:
        self._server()
        return await self._request(
            "GET", f"/platform/connections/{segment(connection)}/me", options=options
        )

    async def qr(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[QrCode]]:
        return await self._request(
            "GET",
            f"/messaging/{segment(connection)}/pair/qr",
            query={"format": "json"},
            options=options,
        )

    async def request_pairing_code(
        self, connection: str, body: PairCode, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[PairCodeResult]]:
        return await self._request(
            "POST", f"/messaging/{segment(connection)}/pair/code", body=body, options=options
        )

    async def get_meta_pricing(
        self,
        connection: str,
        *,
        query: MetaPricingParams | None = None,
        options: RequestOptions = O,
    ) -> ApiResponse[Envelope[MetaPricingSummary]]:
        self._server()
        return await self._request(
            "GET",
            f"/messaging/{segment(connection)}/meta-pricing",
            query=cast(Mapping[str, QueryValue], query or {}),
            options=options,
        )

    async def get_cloud_credential_health(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[CloudCredentialHealth]]:
        self._server()
        return await self._request(
            "GET", f"/messaging/{segment(connection)}/cloud-credentials", options=options
        )

    async def reauthorize_cloud_credentials(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[CloudReauthorization]]:
        self._server()
        return await self._request(
            "POST",
            f"/messaging/{segment(connection)}/cloud-credentials/reauthorize",
            options=replace(options, max_network_retries=0),
        )


class QuickLinks(Resource):
    async def create(
        self, body: QuickLinkInput | None = None, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[QuickLink]]:
        self._server()
        value = {} if body is None else body
        options = D.options(options, D.quicklink_intent(value))
        testing = value.get("configuration", {}).get("testing", {}).get("configuration")
        if testing is not None:
            validate_testing_mode_fields(testing)

        if value.get("purpose") == "add_method" and not value.get("connection"):
            raise ValidationError("An add_method QuickLink requires connection.")
        billing = value.get("billingControls")
        if billing is not None:
            limit, priority = billing.get("limitCredits"), billing.get("priority")
            config = value.get("configuration", {})
            if (
                value.get("purpose") == "add_method"
                or config.get("testing") is not None
                or (
                    limit is not None
                    and (
                        isinstance(limit, bool)
                        or not isinstance(limit, (int, float))
                        or not math.isfinite(limit)
                        or not 0 <= limit <= 1_000_000
                        or abs(limit * 1_000_000 - round(limit * 1_000_000)) > 1e-6
                    )
                )
                or isinstance(priority, bool)
                or not isinstance(priority, int)
                or not 0 <= priority <= 1_000_000
            ):
                raise ValidationError("Invalid initial billing controls.")
        return await self._request(
            "POST", "/platform/quicklinks", body=V.capture(value), options=options
        )

    async def availability(
        self, project_id: str, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[Availability]]:
        self._server()
        return await self._request(
            "GET",
            "/platform/quicklinks/availability",
            query={"projectId": project_id, "connection": connection},
            options=options,
        )

    async def retrieve(
        self, link_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[QuickLinkStatus]]:
        self._server()
        return await self._request(
            "GET", f"/platform/quicklinks/{segment(link_id)}", options=options
        )

    async def cancel(self, link_id: str, *, options: RequestOptions = O) -> ApiResponse[Success]:
        self._server()
        return await self._request(
            "DELETE", f"/platform/quicklinks/{segment(link_id)}", options=options
        )


class Webhooks(Resource):
    async def list(
        self, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[builtins.list[Webhook]]]:
        return await self._request("GET", "/messaging/webhooks", options=options)

    async def create(
        self, body: WebhookCreate, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[Webhook]]:
        return await self._request("POST", "/messaging/webhooks", body=body, options=options)

    async def retrieve(
        self, webhook_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[Webhook]]:
        return await self._request(
            "GET", f"/messaging/webhooks/{segment(webhook_id)}", options=options
        )

    async def update(
        self, webhook_id: str, body: WebhookUpdate, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[Webhook]]:
        return await self._request(
            "PUT", f"/messaging/webhooks/{segment(webhook_id)}", body=body, options=options
        )

    async def delete(self, webhook_id: str, *, options: RequestOptions = O) -> ApiResponse[Success]:
        return await self._request(
            "DELETE", f"/messaging/webhooks/{segment(webhook_id)}", options=options
        )


class Chats(Resource):
    def _path(self, connection: str, conversation: str) -> str:
        return f"/messaging/{segment(connection)}/chats/{segment(conversation)}"

    async def list(
        self,
        connection: str,
        params: HistoryChatsParams | None = None,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[HistoryPage[HistoryChat]]:
        self._server()
        return await self._request(
            "GET",
            f"/messaging/{segment(connection)}/chats",
            query=cast(Mapping[str, QueryValue], params or {}),
            options=options,
        )

    async def retrieve(
        self, connection: str, conversation: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[HistoryChat]]:
        self._server()
        return await self._request("GET", self._path(connection, conversation), options=options)

    async def list_messages(
        self,
        connection: str,
        conversation: str,
        params: HistoryMessagesParams | None = None,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[HistoryPage[HistoryMessage]]:
        self._server()
        return await self._request(
            "GET",
            self._path(connection, conversation) + "/messages",
            query=cast(Mapping[str, QueryValue], params or {}),
            options=options,
        )

    async def retrieve_message(
        self, connection: str, conversation: str, message_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[HistoryMessage]]:
        self._server()
        return await self._request(
            "GET",
            self._path(connection, conversation) + "/messages/" + segment(message_id),
            options=options,
        )

    async def download_message_media(
        self, connection: str, conversation: str, message_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[bytes]:
        self._server()
        return await self._transport.binary(
            self._path(connection, conversation) + "/messages/" + segment(message_id) + "/media",
            options=options,
        )

    async def download_message_media_stream(
        self, connection: str, conversation: str, message_id: str, *, options: RequestOptions = O
    ) -> DownloadStream:
        self._server()
        result = await self._transport.download_stream(
            self._path(connection, conversation) + "/messages/" + segment(message_id) + "/media",
            options=options,
        )
        assert isinstance(result, DownloadStream)
        return result

    async def edit_message(
        self,
        connection: str,
        conversation: str,
        message_id: str,
        body: EditMessage,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[Success]:
        return await self._request(
            "PUT",
            self._path(connection, conversation) + "/messages/" + segment(message_id),
            body=body,
            options=options.with_idempotency_key(),
        )

    async def delete_message(
        self,
        connection: str,
        conversation: str,
        message_id: str,
        *,
        transport: Literal["auto", "linked_devices", "official_api"] | None = None,
        options: RequestOptions = O,
    ) -> ApiResponse[Success]:
        return await self._request(
            "DELETE",
            self._path(connection, conversation) + "/messages/" + segment(message_id),
            query={"transport": transport},
            options=options.with_idempotency_key(),
        )

    async def archive(
        self, connection: str, conversation: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request(
            "POST", self._path(connection, conversation) + "/archive", options=options
        )

    async def unarchive(
        self, connection: str, conversation: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request(
            "POST", self._path(connection, conversation) + "/unarchive", options=options
        )

    async def set_disappearing_timer(
        self,
        connection: str,
        conversation: str,
        duration_seconds: Literal[0, 86400, 604800, 7776000],
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[Success]:
        return await self._request(
            "PUT",
            self._path(connection, conversation) + "/disappearing",
            body={"durationSeconds": duration_seconds},
            options=options,
        )

    async def get_service_window(
        self, connection: str, conversation: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[CustomerServiceWindow]]:
        self._server()
        return await self._request(
            "GET", self._path(connection, conversation) + "/service-window", options=options
        )


class Media(Resource):
    async def download_from_whatsapp(
        self,
        value: MediaInput,
        *,
        max_bytes: int = MAX_BYTES,
        verify: VerifyMode = "before-release",
        timeout: float = 30,
        http_transport: httpx.AsyncBaseTransport | None = None,
    ) -> WhatsAppMediaDownload:
        return await download_whatsapp_media_stream(
            value,
            max_bytes=max_bytes,
            verify=verify,
            timeout=timeout,
            http_transport=http_transport,
        )

    async def download(self, media_id: str, *, options: RequestOptions = O) -> ApiResponse[bytes]:
        return await self._transport.binary(
            f"/messaging/media/{segment(media_id)}", options=options
        )

    async def download_stream(
        self, media_id: str, *, options: RequestOptions = O
    ) -> DownloadStream:
        result = await self._transport.download_stream(
            f"/messaging/media/{segment(media_id)}", options=options
        )
        assert isinstance(result, DownloadStream)
        return result

    async def download_file(self, media_id: str, *, options: RequestOptions = O) -> DownloadFile:
        result = await self.download_stream(media_id, options=options)
        return DownloadFile(
            await result.read(),
            result.content_type or "application/octet-stream",
            result.filename,
            result.request_id,
        )

    async def download_url(self, media_id: str, *, options: RequestOptions = O) -> DownloadUrl:
        result = await self._transport.download_stream(
            f"/messaging/media/{segment(media_id)}", options=options, return_redirect=True
        )
        assert isinstance(result, DownloadUrl)
        return result

    async def retrieve(
        self, media_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[MessagingMediaInfo]]:
        return await self._request(
            "GET", f"/messaging/media/{segment(media_id)}/info", options=options
        )

    async def persist(self, media_id: str, *, options: RequestOptions = O) -> ApiResponse[Success]:
        return await self._request(
            "POST", f"/messaging/media/{segment(media_id)}/download-and-save", options=options
        )


class Contacts(Resource):
    def _path(self, connection: str, contact_id: str | None = None) -> str:
        return f"/messaging/{segment(connection)}/contacts" + (
            "/" + segment(contact_id) if contact_id else ""
        )

    async def list(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[builtins.list[Contact]]]:
        return await self._request("GET", self._path(connection), options=options)

    async def retrieve(
        self, connection: str, contact_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[Contact]]:
        return await self._request("GET", self._path(connection, contact_id), options=options)

    async def check(
        self, connection: str, phone: str | builtins.list[str], *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[builtins.list[ContactCheck]]]:
        return await self._request(
            "GET",
            self._path(connection) + "/check",
            query={"phone": phone if isinstance(phone, str) else ",".join(phone)},
            options=options,
        )

    async def blocklist(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[ContactBlocklist]]:
        return await self._request("GET", self._path(connection) + "/blocked", options=options)

    async def picture(
        self, connection: str, contact_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[ContactPicture]]:
        return await self._request(
            "GET", self._path(connection, contact_id) + "/picture", options=options
        )

    async def info(
        self, connection: str, contact_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[ContactInfo]]:
        return await self._request(
            "GET", self._path(connection, contact_id) + "/info", options=options
        )

    async def devices(
        self, connection: str, contact_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[builtins.list[ContactDevice]]]:
        return await self._request(
            "GET", self._path(connection, contact_id) + "/devices", options=options
        )

    async def business_profile(
        self, connection: str, contact_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[BusinessProfile]]:
        return await self._request(
            "GET", self._path(connection, contact_id) + "/business-profile", options=options
        )

    async def block(
        self, connection: str, contact_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request(
            "POST", self._path(connection, contact_id) + "/block", options=options
        )

    async def unblock(
        self, connection: str, contact_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request(
            "POST", self._path(connection, contact_id) + "/unblock", options=options
        )


class Profiles(Resource):
    async def get(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[Profile]]:
        return await self._request(
            "GET", f"/messaging/{segment(connection)}/profile", options=options
        )

    async def set_name(
        self, connection: str, name: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request(
            "PUT",
            f"/messaging/{segment(connection)}/profile/name",
            body={"name": name},
            options=options,
        )

    async def set_status(
        self, connection: str, status: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request(
            "PUT",
            f"/messaging/{segment(connection)}/profile/status",
            body={"status": status},
            options=options,
        )

    async def set_picture(
        self, connection: str, body: PictureSource, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request(
            "PUT", f"/messaging/{segment(connection)}/profile/picture", body=body, options=options
        )

    async def delete_picture(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request(
            "DELETE", f"/messaging/{segment(connection)}/profile/picture", options=options
        )

    async def get_username(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[OwnUsername]]:
        """Read the Connection's own username and whether a key protects it."""
        return await self._request("GET", self._username(connection), options=options)

    async def check_username(
        self, connection: str, username: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[UsernameAvailability]]:
        """Check whether the Connection can use a username."""
        validate_username(username, "username")
        return await self._request(
            "GET",
            self._username(connection) + "/availability",
            query={"username": username},
            options=options,
        )

    async def set_username(
        self, connection: str, username: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        validate_username(username, "username")
        return await self._request(
            "PUT", self._username(connection), body={"username": username}, options=options
        )

    async def delete_username(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request("DELETE", self._username(connection), options=options)

    async def set_username_key(
        self, connection: str, key: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        """Set the key people need to find the Connection by username.

        Keep your own copy: no method returns it.
        """
        validate_username_key(key, "key")
        return await self._request(
            "PUT", self._username(connection) + "/key", body={"key": key}, options=options
        )

    async def delete_username_key(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request("DELETE", self._username(connection) + "/key", options=options)

    @staticmethod
    def _username(connection: str) -> str:
        return f"/messaging/{segment(connection)}/profile/username"


class Presence(Resource):
    async def set(
        self,
        connection: str,
        presence: Literal["available", "unavailable"],
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[Success | Envelope[PresenceSetResult] | Envelope[AsyncAccepted]]:
        return await self._request(
            "POST",
            f"/messaging/{segment(connection)}/presence",
            body={"presence": presence},
            options=options,
        )

    async def get(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[PresenceData]]:
        return await self._request(
            "GET", f"/messaging/{segment(connection)}/presence", options=options
        )

    async def get_for_chat(
        self, connection: str, chat_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[ChatPresenceData]]:
        return await self._request(
            "GET", f"/messaging/{segment(connection)}/presence/{segment(chat_id)}", options=options
        )

    async def subscribe(
        self, connection: str, chat_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[PresenceSubscription] | Envelope[AsyncAccepted]]:
        return await self._request(
            "POST",
            f"/messaging/{segment(connection)}/presence/{segment(chat_id)}/subscribe",
            options=options,
        )


class ConnectionCalls(Resource):
    async def list(
        self,
        connection: str,
        params: ConnectionCallsParams | None = None,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[ConnectionCallsPage]:
        """One page of the Connection's calls, newest first, with the other party's identity.

        Records are served from the Connection's data region. Client tokens need
        the ``read_calls`` action.
        """
        return await self._request(
            "GET",
            f"/messaging/{segment(connection)}/calls",
            query=cast(Mapping[str, QueryValue], params or {}),
            options=options,
        )

    async def reject(
        self,
        connection: str,
        call_id: str,
        body: RejectConnectionCall,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[Success | Envelope[RejectedConnectionCall] | Envelope[AsyncAccepted]]:
        return await self._request(
            "POST",
            f"/messaging/{segment(connection)}/calls/{segment(call_id)}/reject",
            body={"from": body["from_"]},
            options=options,
        )


class Voip(Resource):
    def _participant(self, participant: str | None) -> None:
        import re

        if participant is not None:
            if self._kind == "client_token":
                raise ConfigurationError("participant")
            if not re.fullmatch(r"[A-Za-z0-9._:@-]{1,128}", participant):
                raise ValidationError("Invalid participant.")

    async def place(
        self, body: CallPlacement, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[CallPlacementResult]]:
        import re

        if self._kind != "client_token" and not body.get("connection", "").strip():
            raise ValidationError("A server call requires connection.")
        self._participant(body.get("participant"))
        to, participants, group = body.get("to"), body.get("participants"), body.get("groupId")

        def valid(value: object) -> bool:
            return isinstance(value, str) and bool(
                re.fullmatch(r"(?:\+[1-9]\d{1,14}|[1-9][0-9]{0,18})", value)
            )

        if group is not None:
            if (
                to is not None
                or participants is not None
                or not re.fullmatch(r"[1-9][0-9]{0,18}", group)
            ):
                raise ValidationError("Provide groupId without to or participants.")
        elif participants is not None:
            if (
                to is not None
                or not 2 <= len(participants) <= 31
                or len(set(participants)) != len(participants)
                or not all(valid(value) for value in participants)
            ):
                raise ValidationError("Provide 2 to 31 distinct participants.")
        elif not valid(to):
            raise ValidationError("Provide a valid call target.")
        return await self._request("POST", "/messaging/voip/calls", body=body, options=options)

    async def accept(
        self, call_id: str, body: CallAcceptance | None = None, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[CallAcceptanceResult]]:
        self._participant((body or {}).get("participant"))
        return await self._request(
            "POST",
            f"/messaging/voip/calls/{segment(call_id)}/accept",
            body=body or {},
            options=options,
        )

    async def reject(
        self, call_id: str, *, participant: str | None = None, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        self._participant(participant)
        return await self._request(
            "POST",
            f"/messaging/voip/calls/{segment(call_id)}/reject",
            body=None if participant is None else {"participant": participant},
            options=options,
        )

    async def leave(
        self,
        call_id: str,
        connection_id: str,
        *,
        participant: str | None = None,
        options: RequestOptions = O,
    ) -> ApiResponse[Success]:
        import re

        self._participant(participant)
        if not re.fullmatch(r"[A-Za-z0-9_-]{8,64}", connection_id):
            raise ValidationError("Invalid connectionId.")
        body = {"connectionId": connection_id}
        if participant is not None:
            body["participant"] = participant
        return await self._request(
            "POST", f"/messaging/voip/calls/{segment(call_id)}/leave", body=body, options=options
        )

    async def end(self, call_id: str, *, options: RequestOptions = O) -> ApiResponse[Success]:
        return await self._request(
            "DELETE", f"/messaging/voip/calls/{segment(call_id)}", options=options
        )

    async def add_participant(
        self, call_id: str, to: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[CallParticipant]]:
        return await self._request(
            "POST",
            f"/messaging/voip/calls/{segment(call_id)}/participants",
            body={"to": to},
            options=options,
        )

    async def ring_participant(
        self, call_id: str, to: str, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        return await self._request(
            "POST",
            f"/messaging/voip/calls/{segment(call_id)}/participants/ring",
            body={"to": to},
            options=options,
        )

    async def retrieve_call_permission(
        self, connection: str, to: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[CallPermission]]:
        self._server()
        if not connection.strip():
            raise ConfigurationError("connection")
        if not to.strip():
            raise ConfigurationError("to")
        return await self._request(
            "GET",
            f"/messaging/{segment(connection)}/call-permissions/{segment(to)}",
            options=options,
        )

    async def retrieve_call_settings(
        self, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[ConnectionCallSettings]]:
        self._server()
        return await self._request(
            "GET", f"/platform/connections/{segment(connection)}/call-settings", options=options
        )

    async def update_call_settings(
        self, connection: str, body: UpdateCallSettings, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[ConnectionCallSettings]]:
        self._server()
        if (
            not any(
                key in body
                for key in (
                    "callsEnabled",
                    "conferenceMode",
                    "inboundRoute",
                    "sipTrunkId",
                    "sipClaim",
                    "hostCloudApiCalls",
                    "simultaneousCalls",
                )
            )
            or "includeSelfAudio" in body
        ):
            raise ValidationError("Provide a supported call setting.")
        # The API accepts only these keys; simultaneousCallsCoverageExcludedUntil is response-only.
        if not set(body) <= _CALL_SETTING_KEYS:
            raise ValidationError("Unknown or read-only call setting.")
        for key in (
            "callsEnabled",
            "conferenceMode",
            "sipClaim",
            "hostCloudApiCalls",
            "simultaneousCalls",
            "acknowledgeRisk",
        ):
            if key in body and not isinstance(body[key], bool):
                raise ValidationError("Call switches must be booleans.")
        if "inboundRoute" in body and body["inboundRoute"] not in ("clients", "sip_trunk"):
            raise ValidationError("Invalid inbound call route.")
        if "acceptTerms" in body and (
            not isinstance(body["acceptTerms"], str)
            or not body["acceptTerms"].strip()
            or len(body["acceptTerms"]) > 100
        ):
            raise ValidationError("acceptTerms must be a terms version of 1 to 100 characters.")
        if "termsLocale" in body and body["termsLocale"] not in ("en", "pt-BR"):
            raise ValidationError("termsLocale must be en or pt-BR.")
        revision = body.get("expectedRevision")
        if revision is not None and (
            isinstance(revision, bool)
            or not isinstance(revision, int)
            or not 0 <= revision <= 9007199254740991
        ):
            raise ValidationError("Invalid expected call-settings revision.")
        return await self._request(
            "PUT",
            f"/platform/connections/{segment(connection)}/call-settings",
            body=body,
            options=options,
        )

    def _call_link(self, body: CallLinkRequest, options: RequestOptions) -> None:
        self._server()
        if (
            not isinstance(body.get("connection"), str)
            or not body["connection"].strip()
            or len(body["connection"]) > 128
            or ("video" in body and not isinstance(body["video"], bool))
        ):
            raise ValidationError("Call links require a connection and optional video flag.")
        if options.idempotency_key is not None or any(
            name.lower() == "idempotency-key" for name in options.headers
        ):
            raise ValidationError("Call links do not support Idempotency-Key.")

    async def create_call_link(
        self, body: CallLinkRequest, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[CreatedCallLink]]:
        self._call_link(body, options)
        return await self._request(
            "POST",
            "/messaging/voip/call-links",
            body=body,
            options=replace(options, max_network_retries=0),
        )

    async def preview_call_link(
        self, body: PreviewCallLinkRequest, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[PreviewedCallLink]]:
        self._call_link(body, options)
        if not isinstance(body.get("token"), str) or not re.fullmatch(
            r"[A-Za-z0-9_-]{1,256}", body["token"]
        ):
            raise ValidationError("Invalid call-link token.")
        return await self._request(
            "POST",
            "/messaging/voip/call-links/preview",
            body=body,
            options=replace(options, max_network_retries=0),
        )

    async def check(
        self, body: CallCheckRequest, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[CallCheck]]:
        self._server()
        if not body.get("connection", "").strip() or not body.get("to", "").strip():
            raise ValidationError("Call checks require connection and destination.")
        return await self._request(
            "POST", "/messaging/voip/calls/check", body=body, options=options
        )

    async def send_reaction(
        self, call_id: str, body: CallReaction, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        self._participant(body.get("participant"))
        self._connection(body.get("connectionId"))
        if body.get("emoji") not in ("", "👍", "❤️", "😂", "😮", "😢", "🙏"):
            raise ValidationError("Invalid call reaction.")
        return await self._request(
            "POST",
            f"/messaging/voip/calls/{segment(call_id)}/reaction",
            body=body,
            options=replace(options, max_network_retries=0),
        )

    async def moderate_waiting_room(
        self, call_id: str, body: WaitingRoomControlRequest, *, options: RequestOptions = O
    ) -> ApiResponse[Envelope[WaitingRoomControlResult]]:
        """Reauthorize through the API. Inspect data.ok; uncertain outcomes are never replayed."""
        self._participant(body.get("participant"))
        self._connection(body.get("connectionId"))
        control = body["control"]
        self._connection(control.get("requestId"))
        operation = control.get("operation")
        valid = control.get("type") == "waiting_room_control"
        if operation == "toggle":
            valid = (
                valid
                and isinstance(control.get("enabled"), bool)
                and "participantId" not in control
            )
        else:
            target = control.get("participantId")
            valid = (
                valid
                and operation in ("admit", "deny")
                and "enabled" not in control
                and isinstance(target, str)
                and re.fullmatch(r"[1-9][0-9]{0,18}", target) is not None
            )
        if not valid:
            raise ValidationError("Invalid waiting-room control.")
        return await self._request(
            "POST",
            f"/messaging/voip/calls/{segment(call_id)}/waiting-room",
            body=body,
            options=replace(options, max_network_retries=0),
        )

    async def set_hand_raised(
        self, call_id: str, body: HandRaised, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        self._participant(body.get("participant"))
        self._connection(body.get("connectionId"))
        if not isinstance(body.get("raised"), bool):
            raise ValidationError("Invalid raised hand state.")
        return await self._request(
            "POST",
            f"/messaging/voip/calls/{segment(call_id)}/hand",
            body=body,
            options=replace(options, max_network_retries=0),
        )

    async def report(
        self, call_id: str, body: CallReport, *, options: RequestOptions = O
    ) -> ApiResponse[Success]:
        value = cast(JsonObject, body)
        self._connection(value.get("connectionId"))
        kind = value.get("kind")
        if kind not in ("quality", "error") or set(value) - {
            "kind",
            "connectionId",
            "participant",
            "client",
            kind,
        }:
            raise ValidationError("Invalid call report fields.")
        client = value.get("client")
        if client is not None:
            self._report_client(client)
        if kind == "error":
            error = value.get("error")
            if (
                not isinstance(error, dict)
                or set(error) != {"code"}
                or error.get("code")
                not in (
                    "media_permission_denied",
                    "device_not_found",
                    "device_in_use",
                    "ice_failed",
                    "negotiation_failed",
                    "media_timeout",
                    "reconnect_exhausted",
                    "token_refresh_failed",
                    "unsupported_browser",
                    "other",
                )
            ):
                raise ValidationError("Invalid call report error.")
        else:
            quality = value.get("quality")
            if not isinstance(quality, dict) or not quality:
                raise ValidationError("A quality report requires measured figures.")
            bounds = {
                "rttMs": 60000,
                "jitterMs": 60000,
                "packetsLost": 2147483647,
                "packetsReceived": 2147483647,
                "reconnects": 1000,
            }
            for name, figure in quality.items():
                if name in bounds:
                    valid = (
                        isinstance(figure, int)
                        and not isinstance(figure, bool)
                        and 0 <= figure <= bounds[name]
                    )
                elif name in ("audioCodec", "videoCodec"):
                    valid = isinstance(figure, str) and bool(
                        re.fullmatch(r"[A-Za-z0-9/.-]{1,32}", figure)
                    )
                elif name == "candidateType":
                    valid = figure in ("host", "srflx", "prflx", "relay")
                else:
                    valid = False
                if not valid:
                    raise ValidationError("Invalid call quality figure.")
        participant = value.get("participant")
        if participant is not None and not isinstance(participant, str):
            raise ValidationError("Invalid participant.")
        self._participant(participant)
        return await self._request(
            "POST", f"/messaging/voip/calls/{segment(call_id)}/reports", body=body, options=options
        )

    @staticmethod
    def _connection(value: object) -> None:
        if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_-]{8,64}", value):
            raise ValidationError("Invalid connectionId.")

    @staticmethod
    def _report_client(value: object) -> None:
        if not isinstance(value, dict) or set(value) - {"sdk", "version", "platform"}:
            raise ValidationError("Invalid call report client.")
        sdk, version = value.get("sdk"), value.get("version")
        if not isinstance(sdk, str) or not re.fullmatch(r"[a-z0-9@/._-]{1,32}", sdk):
            raise ValidationError("Invalid call report SDK.")
        if (
            not isinstance(version, str)
            or len(version) > 32
            or not re.fullmatch(
                r"[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}(?:[-+][0-9A-Za-z.+-]{1,24})?", version
            )
        ):
            raise ValidationError("Invalid call report version.")
        if value.get("platform") not in ("browser", "node", "other"):
            raise ValidationError("Invalid call report platform.")
