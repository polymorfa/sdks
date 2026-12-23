"""Native raw-body HMAC validation before JSON parsing.

Native signatures have no timestamp or replay fence. Applications can deduplicate
event IDs after verification; the CLI forwarding protocol is a separate contract.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import math
import re
import time
from collections.abc import Mapping
from dataclasses import dataclass, field
from types import MappingProxyType
from typing import cast

from ._json import loads
from .errors import ValidationError, WebhookSignatureError
from .transport import Json, JsonObject
from .webhook_models import TypedWebhookEvent

KNOWN_EVENT_TYPES = frozenset(
    [
        "bansafe.action",
        "bansafe.claim",
        "bansafe.health_threshold",
        "bansafe.incident",
        "blocklist.update",
        "business.quick_reply.update",
        "call.accepted",
        "call.connection_joined",
        "call.connection_left",
        "call.ended",
        "call.missed",
        "call.participant_joined",
        "call.participant_left",
        "call.participant_state",
        "call.permission_changed",
        "call.received",
        "call.rejected",
        "call.telemetry",
        "campaign.cap_reached",
        "campaign.cold_blocked",
        "campaign.completed",
        "campaign.failed",
        "campaign.launched",
        "campaign.paused",
        "campaign.recipient_failed",
        "campaign.recipient_delivered",
        "campaign.recipient_link_opened",
        "campaign.recipient_read",
        "campaign.recipient_replied",
        "campaign.recipient_sent",
        "campaign.recipient_skipped",
        "campaign.rescheduled",
        "campaign.resumed",
        "campaign.stopped",
        "campaign.throttled",
        "chat.archive",
        "chat.clear",
        "chat.delete",
        "chat.mute",
        "chat.read",
        "command.result",
        "contact.opted_in",
        "contact.opted_out",
        "contact.sync",
        "contact.update",
        "contact.username_updated",
        "marketing.onboarding_updated",
        "contact.marketing_preference_updated",
        "customer.archived",
        "customer.archiving",
        "customer.created",
        "customer.enabled",
        "customer.connection.attached",
        "customer.connection.disconnected",
        "customer.connection.transferred",
        "customer.pairing_link.connected",
        "customer.pairing_link.created",
        "customer.pairing_link.expired",
        "customer.pairing_link.failed",
        "customer.pairing_link.opened",
        "customer.pairing_link.revoked",
        "customer.restored",
        "customer.updated",
        "group.participant",
        "group.update",
        "history.sync",
        "labels.update",
        "message.ack",
        "message.delete",
        "message.echo",
        "message.edited",
        "message.failed",
        "message.reaction",
        "message.received",
        "message.revoked",
        "message.sent",
        "message.update",
        "message.vote",
        "newsletter.update",
        "order.payment_updated",
        "presence.update",
        "profile.username_updated",
        "connection.capabilities_updated",
        "connection.connected",
        "connection.logged_out",
        "connection.phone_offline",
        "connection.restriction_updated",
        "connection.status",
        "sticker.update",
        "template.status",
        "usage.recorded",
        "voice.asset_failed",
        "voice.asset_ready",
    ]
)


class WebhookEvent(TypedWebhookEvent[str, Json]):
    pass


def verify_webhook_signature(raw_body: bytes, signature: str, secret: str) -> bool:
    normalized = signature.removeprefix("sha256=")
    if not secret or re.fullmatch(r"[a-fA-F0-9]{64}", normalized) is None:
        return False
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).digest()
    return hmac.compare_digest(expected, bytes.fromhex(normalized))


def parse_verified_webhook_event(raw_body: bytes) -> WebhookEvent:
    def reject_constant(value: str) -> None:
        raise ValueError("Invalid JSON number.")

    try:
        text = raw_body.decode("utf-8", errors="strict")
    except UnicodeDecodeError:
        raise ValidationError(
            "Webhook body must contain valid UTF-8.", code="invalid_webhook_body"
        ) from None
    try:
        value = json.loads(text, parse_constant=reject_constant)
    except ValueError:
        raise ValidationError(
            "Webhook body must be valid UTF-8 JSON.", code="invalid_webhook_json"
        ) from None
    if (
        not isinstance(value, dict)
        or not all(
            isinstance(value.get(key), str) and value[key] for key in ("id", "timestamp", "event")
        )
        or not isinstance(value.get("connection"), str)
        or "payload" not in value
    ):
        raise ValidationError("Invalid webhook envelope.", code="invalid_webhook_event")
    return WebhookEvent(
        value["id"],
        value["connection"],
        value["timestamp"],
        value["event"],
        cast(Json, value["payload"]),
        cast(JsonObject, value),
        value["event"] in KNOWN_EVENT_TYPES,
    )


def construct_webhook_event(raw_body: bytes, signature: str, secret: str) -> WebhookEvent:
    if not verify_webhook_signature(raw_body, signature, secret):
        raise WebhookSignatureError(
            "Webhook signature verification failed.", code="invalid_webhook_signature"
        )
    return parse_verified_webhook_event(raw_body)


def verify_local_webhook_signature(
    raw_body: bytes,
    signature: str,
    secret: str,
    *,
    tolerance_seconds: int = 300,
    now_unix_seconds: float | None = None,
) -> bool:
    """CLI forwarding HMAC protocol. This is separate from native signatures."""
    if re.fullmatch(r"[A-Za-z0-9_-]{43}", secret) is None:
        return False
    match = re.fullmatch(r"t=([0-9]+),v1=([a-f0-9]{64})", signature)
    if (
        match is None
        or isinstance(tolerance_seconds, bool)
        or not isinstance(tolerance_seconds, int)
        or not 0 <= tolerance_seconds <= 2**53 - 1
    ):
        return False
    timestamp = int(match.group(1))
    now = time.time() // 1 if now_unix_seconds is None else now_unix_seconds
    if timestamp > 2**53 - 1 or not math.isfinite(now) or abs(now - timestamp) > tolerance_seconds:
        return False
    key = base64.urlsafe_b64decode(secret + "=")
    expected = hmac.new(key, str(timestamp).encode() + b"." + raw_body, hashlib.sha256).digest()
    return hmac.compare_digest(expected, bytes.fromhex(match.group(2)))


def construct_local_webhook_event(
    raw_body: bytes,
    signature: str,
    secret: str,
    *,
    tolerance_seconds: int = 300,
    now_unix_seconds: float | None = None,
) -> WebhookEvent:
    if not verify_local_webhook_signature(
        raw_body,
        signature,
        secret,
        tolerance_seconds=tolerance_seconds,
        now_unix_seconds=now_unix_seconds,
    ):
        raise WebhookSignatureError(
            "Local-forward webhook signature verification failed.", code="invalid_webhook_signature"
        )
    return _parse_retained_stream_webhook(raw_body)


@dataclass(frozen=True)
class WebhookFixture:
    body: bytes = field(repr=False)
    signature: str = field(repr=False)
    headers: Mapping[str, str] = field(repr=False)
    content_type: str = "application/json"


def create_webhook_fixture(
    event: TypedWebhookEvent[str, object] | JsonObject, secret: str
) -> WebhookFixture:
    value = event.raw if isinstance(event, TypedWebhookEvent) else event
    body = json.dumps(value, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode(
        "utf-8"
    )
    signature = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return WebhookFixture(
        body,
        signature,
        MappingProxyType({"content-type": "application/json", "x-webhook-signature": signature}),
    )


@dataclass(frozen=True)
class WebhookEventBatch:
    object: str
    version: int
    id: str
    events: tuple[WebhookEvent, ...]


WebhookDelivery = WebhookEvent | WebhookEventBatch


def construct_webhook_delivery(raw_body: bytes, signature: str, secret: str) -> WebhookDelivery:
    """Authenticate the original body once before decoding any member."""
    if not verify_webhook_signature(raw_body, signature, secret):
        raise WebhookSignatureError(
            "Webhook signature verification failed.", code="invalid_webhook_signature"
        )
    return parse_verified_webhook_delivery(raw_body)


def parse_verified_webhook_delivery(raw_body: bytes) -> WebhookDelivery:
    try:
        value = json.loads(raw_body.decode("utf-8", errors="strict"))
    except (ValueError, UnicodeDecodeError):
        return parse_verified_webhook_event(raw_body)
    if not isinstance(value, dict) or value.get("object") != "event_batch":
        return parse_verified_webhook_event(raw_body)
    if (
        set(value) != {"object", "version", "id", "events"}
        or type(value.get("version")) is not int
        or value["version"] != 1
        or not isinstance(value.get("id"), str)
        or re.fullmatch(
            r"[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}",
            value["id"],
        )
        is None
        or not isinstance(value.get("events"), list)
        or not 1 <= len(value["events"]) <= 100
    ):
        raise ValidationError("Invalid version 1 event batch.", code="invalid_webhook_batch")
    events = []
    for member in value["events"]:
        if not isinstance(member, dict) or "object" in member:
            raise ValidationError("Nested or invalid event batch.", code="invalid_webhook_batch")
        events.append(parse_verified_webhook_event(json.dumps(member, allow_nan=False).encode()))
    return WebhookEventBatch("event_batch", 1, value["id"], tuple(events))


def _parse_retained_stream_webhook(raw: bytes) -> WebhookEvent:
    """Read projection; the event's encoded payload keeps the original bytes."""
    value = loads(raw.decode("utf-8", errors="strict"))
    if isinstance(value, dict) and "session" in value:
        if "connection" in value or not isinstance(value["session"], str):
            raise ValueError("Ambiguous retained event selector")
        original = value.copy()
        value = {key: item for key, item in value.items() if key != "session"}
        value["connection"] = original["session"]
        return parse_verified_webhook_event(json.dumps(value, allow_nan=False).encode())
    return parse_verified_webhook_event(raw)
