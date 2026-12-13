"""Regional API origins and the service that answers each route."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, get_args
from urllib.parse import unquote, urlsplit

from ._routes import PLATFORM_ROUTES
from .errors import ConfigurationError

MessagingRegion = Literal["eu", "br"]
ApiService = Literal["platform", "messaging"]
MESSAGING_REGIONS: tuple[MessagingRegion, ...] = get_args(MessagingRegion)

_LOOPBACK = ("localhost", "127.0.0.1", "::1")
_PLATFORM = tuple((method, tuple(path.split("/"))) for method, path in PLATFORM_ROUTES)


@dataclass(frozen=True)
class ApiHosts:
    platform: str
    messaging: str


def messaging_origin(region: MessagingRegion = "eu") -> str:
    if region not in MESSAGING_REGIONS:
        raise ConfigurationError(
            "region", f"region must be one of: {', '.join(MESSAGING_REGIONS)}."
        )
    return f"https://{region}.messaging.polymorfa.com"


def validate_origin(value: str, field: str, *, sockets: bool = False) -> str:
    """Accept an HTTPS origin, or HTTP on loopback, without a path or credentials."""
    secure = ("https", "wss") if sockets else ("https",)
    plain = ("http", "ws") if sockets else ("http",)
    try:
        url = urlsplit(value)
        valid = (
            (url.scheme in secure or (url.scheme in plain and url.hostname in _LOOPBACK))
            and bool(url.hostname)
            and url.username is None
            and url.password is None
            and not url.query
            and not url.fragment
            and url.path.strip("/") == ""
        )
    except (ValueError, AttributeError):
        valid = False
    if not valid:
        raise ConfigurationError(field)
    return value.rstrip("/")


def resolve_hosts(
    region: MessagingRegion = "eu",
    base_url: str | None = None,
    platform_base_url: str | None = None,
    messaging_base_url: str | None = None,
) -> ApiHosts:
    messaging = messaging_origin(region)
    platform = "https://eu.platform.polymorfa.com"
    if base_url is not None:
        platform = messaging = validate_origin(base_url, "base_url")
    if platform_base_url is not None:
        platform = validate_origin(platform_base_url, "platform_base_url")
    if messaging_base_url is not None:
        messaging = validate_origin(messaging_base_url, "messaging_base_url")
    return ApiHosts(platform, messaging)


def api_service_for(method: str, path: str) -> ApiService:
    """Classify a URL path. A route outside the Platform table belongs to Messaging."""
    verb = "GET" if method.upper() == "HEAD" else method.upper()
    segments = [unquote(part) for part in path.split("/")]
    for route_method, route in _PLATFORM:
        if (
            route_method == verb
            and len(route) == len(segments)
            and all(
                bool(actual) if expected == "{}" else actual == expected
                for expected, actual in zip(route, segments)
            )
        ):
            return "platform"
    return "messaging"
