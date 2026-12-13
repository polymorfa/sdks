"""Controls for Test Connections. Real Connections answer ``resource_not_found``."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Generic, Literal, TypeVar, cast

from typing_extensions import NotRequired, TypedDict

from . import campaign_contract_validation as V
from .business_account_modes import (
    TestingAccountMode,
    TestingAccountModeInput,
    validate_testing_account_mode,
)
from .campaign_contract_response import acknowledged
from .errors import ValidationError
from .messaging import O, Resource, segment
from .transport import ApiResponse, QueryValue, RequestOptions

T = TypeVar("T")
TestingMethod = Literal["linked_device", "cloud_api", "hybrid"]
TestingTier = Literal["standard", "pro"]
TestingAction = Literal[
    "phone.read",
    "phone.send",
    "phone.unlink",
    "phone.account_mode",
    "cloud.read",
    "cloud.inbound",
    "cloud.messages.read",
    "cloud.outbound.read",
    "cloud.status",
    "cloud.override",
    "events.trigger",
    "history.fixture",
]


class TestingConnection(TypedDict):
    connection: str
    method: TestingMethod
    tier: TestingTier
    actions: list[TestingAction]


class HistoryMessage(TypedDict):
    id: str
    senderPhone: str
    text: str
    timestamp: int
    fromMe: bool


class HistoryFixture(TypedDict):
    messages: list[HistoryMessage]


class CreatedHistoryFixture(TypedDict):
    fixtureId: str


TestEvent = Literal[
    "message.received",
    "message.ack",
    "message.failed",
    "call.received",
    "call.missed",
    "call.ended",
    "connection.status",
    "connection.restriction_updated",
    "template.status",
]
TEST_EVENT_FIXTURES: tuple[TestEvent, ...] = (
    "message.received",
    "message.ack",
    "message.failed",
    "call.received",
    "call.missed",
    "call.ended",
    "connection.status",
    "connection.restriction_updated",
    "template.status",
)


class EventOverrides(TypedDict, total=False):
    text: str
    from_: str
    pushName: str
    mediaType: Literal["image", "video", "audio", "document", "sticker"]
    caption: str
    ackStatus: Literal["delivered", "read", "played", "error"]
    messageId: str
    failureReason: Literal[
        "invalid_recipient",
        "connection_not_connected",
        "ack_timeout",
        "send_failed",
        "blocked_by_safety",
    ]
    video: bool
    durationSeconds: int
    callEndReason: Literal[
        "user_hangup", "timeout", "lost_connection", "rejected", "call_restricted"
    ]
    restrictionActive: bool
    status: Literal["CONNECTING", "CONNECTED", "DISCONNECTED"]
    statusReason: Literal[
        "SCAN_QR",
        "AUTO_RECONNECT",
        "FAILED",
        "MANUAL_STOP",
        "QR_TIMEOUT",
        "LOGGED_OUT",
        "TEMPORARY_BAN",
        "STREAM_ERROR",
    ]
    templateName: str
    templateStatus: Literal["APPROVED", "REJECTED"]
    reason: str


class TriggerEvent(TypedDict):
    event: TestEvent
    overrides: NotRequired[EventOverrides]
    fromConnection: NotRequired[str]


class TriggeredEvent(TypedDict):
    event: TestEvent
    connection: str
    delivery: Literal["generated", "simulated"]
    eventId: str | None
    source: Literal["test", "runtime"]


class EventFixture(TypedDict):
    name: TestEvent
    description: str
    overrides: list[str]


class EventFixtures(TypedDict):
    fixtures: list[EventFixture]


class Device(TypedDict):
    deviceId: int


class TestingPhone(TypedDict):
    connection: str
    phone: str
    online: bool
    devices: list[Device]


class PhoneMessage(TypedDict):
    to: str
    text: str


class PhoneMessageResult(TypedDict):
    connection: str
    to: str
    messageId: str | None


class UnlinkedDevice(TypedDict):
    connection: str
    deviceId: int
    unlinked: Literal[True]


CloudFailureCode = Literal[131026, 131047, 131049, 131051, 130472]
CloudHandler = Literal["linked_device", "cloud_api"]


class CloudErrorCode(TypedDict):
    code: int


class CloudError(CloudErrorCode):
    title: str


class CloudFailure(TypedDict):
    code: CloudFailureCode


class CloudDeliveryOverride(TypedDict):
    overrideId: str
    to: str
    outcome: Literal["hold", "fail"]
    error: NotRequired[CloudErrorCode]
    expiresAt: str


class CloudDeliveryOverrideInput(TypedDict):
    to: str
    outcome: Literal["hold", "fail"]
    error: NotRequired[CloudFailure]
    expiresInSeconds: NotRequired[int]


class CloudOutboundMessage(TypedDict):
    messageId: str
    to: str
    type: str
    text: NotRequired[str]
    status: Literal["sent", "held", "delivered", "read", "failed"]
    handledBy: CloudHandler
    overrideId: NotRequired[str]
    error: NotRequired[CloudError]
    createdAt: str
    updatedAt: str


class ListedCloudOutboundMessage(CloudOutboundMessage):
    direction: Literal["outbound"]


CloudInboundMessage = TypedDict(
    "CloudInboundMessage",
    {
        "direction": Literal["inbound"],
        "messageId": str,
        "from": str,
        "type": str,
        "text": NotRequired[str],
        "status": Literal["pending", "received", "read", "failed"],
        "handledBy": CloudHandler,
        "createdAt": str,
        "updatedAt": str,
    },
)
CloudMessage = ListedCloudOutboundMessage | CloudInboundMessage


class TestingCloud(TypedDict):
    connection: str
    businessNumber: str
    method: Literal["cloud_api", "hybrid"]
    overrides: list[CloudDeliveryOverride]
    messages: list[CloudOutboundMessage]
    failureCodes: NotRequired[list[CloudError]]


class CloudPage(TypedDict, Generic[T]):
    data: list[T]
    nextCursor: str | None


class CloudPageParams(TypedDict, total=False):
    after: str
    limit: int


class CloudMessagesParams(CloudPageParams, total=False):
    customer: str


class CloudTextMessage(TypedDict):
    type: Literal["text"]
    text: str


class CloudInbound(TypedDict):
    from_: str
    message: CloudTextMessage


class CloudInboundAccepted(TypedDict):
    messageId: str
    acceptedAt: str


class CloudStatus(TypedDict):
    status: Literal["delivered", "read", "failed"]
    error: NotRequired[CloudFailure]


def _sender(value: Mapping[str, object]) -> dict[str, object]:
    wire = dict(value)
    if "from_" in wire:
        wire["from"] = wire.pop("from_")
    return wire


class Testing(Resource):
    """Every call names the project and one of its Test Connections."""

    def _project(self, project_id: str) -> str:
        self._server()
        return f"/messaging/testing/projects/{segment(project_id)}"

    def _connection(self, project_id: str, connection: str) -> str:
        return f"{self._project(project_id)}/connections/{segment(connection)}"

    async def get_connection(
        self, project_id: str, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[TestingConnection]:
        """Read the method, tier and Testing calls a Test Connection accepts."""
        return await self._request("GET", self._connection(project_id, connection), options=options)

    async def create_history_fixture(
        self, project_id: str, body: HistoryFixture, *, options: RequestOptions = O
    ) -> ApiResponse[CreatedHistoryFixture]:
        return await self._request(
            "POST",
            self._project(project_id) + "/scenarios/history-fixtures",
            body=body,
            options=options,
        )

    async def list_event_fixtures(
        self, project_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[EventFixtures]:
        return await self._request(
            "GET", self._project(project_id) + "/scenarios/event-fixtures", options=options
        )

    async def trigger_event(
        self,
        project_id: str,
        connection: str,
        body: TriggerEvent,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[TriggeredEvent]:
        """Fire a signed test event. Set an idempotency key to make retries safe."""
        wire: dict[str, object] = dict(body)
        if "overrides" in body:
            wire["overrides"] = _sender(cast(Mapping[str, object], body["overrides"]))
        return await self._request(
            "POST",
            self._connection(project_id, connection) + "/events",
            body=wire,
            options=options,
        )

    @acknowledged()
    async def get_phone(
        self, project_id: str, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[TestingPhone]:
        return await self._request(
            "GET", self._connection(project_id, connection) + "/phone", options=options
        )

    @acknowledged(202)
    async def send_phone_message(
        self,
        project_id: str,
        connection: str,
        body: PhoneMessage,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[PhoneMessageResult]:
        """Send text from the simulated phone to another Test Connection in the project."""
        path = self._connection(project_id, connection) + "/phone/messages"
        data = V.fields(body, ["to", "text"], ["to", "text"])
        V.text(data["to"], "to")
        V.text(data["text"], "text")
        return await self._request("POST", path, body=V.capture(body), options=options)

    @acknowledged()
    async def unlink_phone_device(
        self, project_id: str, connection: str, device_id: int, *, options: RequestOptions = O
    ) -> ApiResponse[UnlinkedDevice]:
        """Unlink a companion device. The phone itself, device 0, cannot be unlinked."""
        path = self._connection(project_id, connection)
        if (
            isinstance(device_id, bool)
            or not isinstance(device_id, int)
            or not 1 <= device_id <= 99
        ):
            raise ValidationError("device_id must be a companion device ID from 1 to 99.")
        return await self._request(
            "POST", f"{path}/phone/devices/{device_id}/unlink", options=options
        )

    @acknowledged()
    async def set_account_mode(
        self,
        project_id: str,
        connection: str,
        body: TestingAccountModeInput,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[TestingAccountMode]:
        """Change the account mode. A change unlinks every companion device."""
        path = self._connection(project_id, connection) + "/phone/account-mode"
        V.text(connection, "connection", 1, 256)
        validate_testing_account_mode(body)
        return await self._request("PUT", path, body=V.capture(body), options=options)

    async def get_cloud(
        self, project_id: str, connection: str, *, options: RequestOptions = O
    ) -> ApiResponse[TestingCloud]:
        """Read the simulated Cloud API: recent messages and delivery overrides."""
        return await self._request(
            "GET", self._connection(project_id, connection) + "/cloud", options=options
        )

    async def list_cloud_messages(
        self,
        project_id: str,
        connection: str,
        params: CloudMessagesParams | None = None,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[CloudPage[CloudMessage]]:
        """List messages in both directions. Pass ``nextCursor`` back as ``after``."""
        return await self._request(
            "GET",
            self._connection(project_id, connection) + "/cloud/messages",
            query=cast(Mapping[str, QueryValue], params or {}),
            options=options,
        )

    async def list_cloud_outbound(
        self,
        project_id: str,
        connection: str,
        params: CloudPageParams | None = None,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[CloudPage[CloudOutboundMessage]]:
        """List messages the Test Connection sent."""
        return await self._request(
            "GET",
            self._connection(project_id, connection) + "/cloud/outbound",
            query=cast(Mapping[str, QueryValue], params or {}),
            options=options,
        )

    async def get_cloud_outbound(
        self, project_id: str, connection: str, message_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[CloudOutboundMessage]:
        return await self._request(
            "GET",
            f"{self._connection(project_id, connection)}/cloud/outbound/{segment(message_id)}",
            options=options,
        )

    async def set_cloud_outbound_status(
        self,
        project_id: str,
        connection: str,
        message_id: str,
        body: CloudStatus,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[CloudOutboundMessage]:
        """Move a message to ``delivered`` or ``read``, or a held one to ``failed``."""
        path = f"{self._connection(project_id, connection)}/cloud/outbound/{segment(message_id)}"
        return await self._request("POST", path + "/status", body=body, options=options)

    async def send_cloud_inbound(
        self,
        project_id: str,
        connection: str,
        body: CloudInbound,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[CloudInboundAccepted]:
        """Send a message from a simulated customer to the Test Connection."""
        return await self._request(
            "POST",
            self._connection(project_id, connection) + "/cloud/inbound",
            body=_sender(body),
            options=options,
        )

    async def create_cloud_delivery_override(
        self,
        project_id: str,
        connection: str,
        body: CloudDeliveryOverrideInput,
        *,
        options: RequestOptions = O,
    ) -> ApiResponse[CloudDeliveryOverride]:
        """Hold or fail future messages to one number."""
        return await self._request(
            "POST",
            self._connection(project_id, connection) + "/cloud/delivery-overrides",
            body=body,
            options=options,
        )

    async def delete_cloud_delivery_override(
        self, project_id: str, connection: str, override_id: str, *, options: RequestOptions = O
    ) -> ApiResponse[None]:
        path = f"{self._connection(project_id, connection)}/cloud/delivery-overrides"
        return await self._request("DELETE", f"{path}/{segment(override_id)}", options=options)
