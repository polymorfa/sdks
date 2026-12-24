"""WhatsApp username rules. Errors name the field and never the value."""

from __future__ import annotations

import logging
import re
from collections.abc import Mapping

import httpx

from .errors import ValidationError

# Lowercase is refused because WhatsApp never uppercases a key.
_USERNAME_KEY = re.compile(r"[0-9]{4}|[A-Z0-9]{6}")


def _invalid(param: str, message: str) -> ValidationError:
    return ValidationError(message, code="invalid_parameter", param=param)


def validate_username(value: object, param: str) -> None:
    if not isinstance(value, str) or not 3 <= len(value.encode("utf-16-le")) // 2 <= 35:
        raise _invalid(param, "A username has 3 to 35 characters.")


def validate_username_key(value: object, param: str) -> None:
    if not isinstance(value, str) or not _USERNAME_KEY.fullmatch(value):
        raise _invalid(param, "A username key is 4 digits, or 6 uppercase letters and digits.")


def validate_conversation(body: Mapping[str, object]) -> None:
    """Apply the API's rules for selecting a conversation."""
    conversation = body.get("conversation")
    if not isinstance(conversation, Mapping):
        return
    username = conversation.get("username")
    if "usernameKey" in conversation:
        if username is None:
            raise _invalid("conversation.usernameKey", "usernameKey requires username.")
        validate_username_key(conversation["usernameKey"], "conversation.usernameKey")
    if any(conversation.get(name) for name in ("id", "phoneNumber", "bsuid")):
        return
    if username is None:
        raise _invalid("conversation", "Supply id, phoneNumber, bsuid or username.")
    validate_username(username, "conversation.username")


def _hide_username_key(record: logging.LogRecord) -> bool:
    """httpx logs each request URL, and identity lookups carry the key in the query."""
    if isinstance(record.args, tuple):
        record.args = tuple(
            arg.copy_set_param("usernameKey", "REDACTED")
            if isinstance(arg, httpx.URL) and "usernameKey" in arg.params
            else arg
            for arg in record.args
        )
    return True


logging.getLogger("httpx").addFilter(_hide_username_key)
