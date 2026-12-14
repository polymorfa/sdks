"""Reads the published package's type hints: parameters, typed fields and results."""

import base64
import dataclasses
import functools
import inspect
import operator
import re
import types
import typing
import zlib
from typing import Any, Literal, NamedTuple, TypeVar, Union

import polymorfa
import typing_extensions
from polymorfa.transport import Json
from typing_extensions import NotRequired, Required, is_typeddict

CLIENTS = {
    "AsyncMessagingClient": ("messaging", "team_api_key"),
    "AsyncClient": ("platform", "team_api_key"),
    "AsyncProjectClient": ("project", "team_api_key"),
    "AsyncBridgeClient": ("bridge", "project_token"),
    "AsyncSystemClient": ("system", None),
}


def _hints(item: Any) -> dict[str, Any]:
    # Some modules import `Json` only for type checkers.
    return typing_extensions.get_type_hints(
        item, localns={"Json": Json}, include_extras=True
    )


class Field(NamedTuple):
    type: Any
    is_required: bool


class Parameter(NamedTuple):
    name: str
    type: Any
    is_optional: bool
    is_keyword: bool


class Method(NamedTuple):
    parameters: list[Parameter]
    result: Any
    takes_options: bool


def snake(name: str) -> str:
    return re.sub(r"(?<=[a-z0-9])([A-Z])", r"_\1", name).lower()


def members(hint: Any) -> list[Any]:
    """The parts of a union. `None` is left out."""
    if typing.get_origin(hint) in (Union, types.UnionType):
        return [part for item in typing.get_args(hint) for part in members(item)]
    return [] if hint is type(None) else [hint]


def is_nullable(hint: Any) -> bool:
    return hint is type(None) or type(None) in typing.get_args(hint)


def bare(hint: Any) -> Any:
    """The type without `None`."""
    parts = members(hint)
    return union(parts) if parts else hint


def is_scalar(hint: Any) -> bool:
    return any(
        part in (str, int, float, bool) or typing.get_origin(part) is Literal
        for part in members(hint)
    )


def holds(hint: Any, kind: type) -> bool:
    return any(
        part is kind
        or (
            typing.get_origin(part) is Literal
            and isinstance(typing.get_args(part)[0], kind)
        )
        for part in members(hint)
    )


def choices(hint: Any) -> list[Any]:
    """The values a string must have, when the type lists them."""
    parts = members(hint)
    if not parts or any(typing.get_origin(part) is not Literal for part in parts):
        return []
    return [value for part in parts for value in typing.get_args(part)]


def element(hint: Any) -> Any:
    """The item type of a list, or None."""
    for part in members(hint):
        if typing.get_origin(part) in (
            list,
            tuple,
            typing.get_origin(typing.Sequence[int]),
        ):
            return typing.get_args(part)[0]
    return None


def is_mapping(hint: Any) -> bool:
    """`dict[str, Json]`: the package does not describe the fields."""
    parts = members(hint)
    return bool(parts) and all(typing.get_origin(part) is dict for part in parts)


def _fields(hint: Any) -> dict[str, Field] | None:
    origin = typing.get_origin(hint) or hint
    if dataclasses.is_dataclass(origin) and isinstance(origin, type):
        hints = _hints(origin)
        return {
            item.name: Field(hints[item.name], True)
            for item in dataclasses.fields(origin)
        }
    if not is_typeddict(origin):
        return None
    values = dict(
        zip(getattr(origin, "__parameters__", ()), typing.get_args(hint), strict=False)
    )
    found = {}
    for name, value in _hints(origin).items():
        is_required = name in origin.__required_keys__
        while typing_extensions.get_origin(value) in (NotRequired, Required):
            is_required = typing_extensions.get_origin(value) is Required
            value = typing_extensions.get_args(value)[0]
        if isinstance(value, TypeVar):
            value = values.get(value, value)
        elif wanted := getattr(value, "__parameters__", ()):
            value = value[tuple(values.get(item, item) for item in wanted)]
        found[name] = Field(value, is_required)
    return found


def fields(hint: Any) -> dict[str, Field]:
    """The fields that every part of a union has."""
    parts = [_fields(part) for part in members(hint)]
    if not parts or any(part is None for part in parts):
        return {}
    known = [part for part in parts if part is not None]
    return {
        name: Field(
            union([part[name].type for part in known]),
            all(part[name].is_required for part in known),
        )
        for name in known[0]
        if all(name in part for part in known)
    }


def field(hint: Any, name: str) -> Field | None:
    if is_mapping(hint):
        return Field(Json, False)
    return fields(hint).get(snake(name) if is_record(hint) else name)


def field_type(hint: Any, name: str) -> Any:
    """The type of a request field in any part of a union."""
    for part in members(hint):
        if found := (_fields(part) or {}).get(name):
            return found.type
    return Json


def union(parts: list[Any]) -> Any:
    return functools.reduce(operator.or_, parts)


def known(hint: Any) -> Any:
    """The typed view of a campaign, which is otherwise an open `dict`."""
    parts = members(hint)
    view = getattr(parts[0], "known", None) if len(parts) == 1 else None
    return _hints(view.fget)["return"] if isinstance(view, property) else None


def is_none(hint: Any) -> bool:
    return hint is type(None) or hint is None


def holds_bytes(hint: Any) -> bool:
    return bytes in members(hint)


def name(hint: Any) -> str:
    """The class of a result. A union has the name of its first part."""
    first = members(hint)[0] if members(hint) else hint
    return getattr(typing.get_origin(first) or first, "__name__", "")


def argument(hint: Any) -> Any:
    return typing.get_args(members(hint)[0])[0]


def is_record(hint: Any) -> bool:
    """Whether the fields are attributes."""
    return any(
        dataclasses.is_dataclass(typing.get_origin(part) or part)
        for part in members(hint)
    )


def required(hint: Any) -> list[str]:
    """The fields that a request must have. A union has a separate list for each part."""
    parts = members(hint)
    if len(parts) != 1:
        return []
    return [name for name, field in fields(parts[0]).items() if field.is_required]


def accepts(hint: Any, name: str) -> bool:
    """Whether a request has this field in any part of a union."""
    return any(name in (_fields(part) or {}) for part in members(hint))


@functools.cache
def _client(name: str) -> Any:
    _, kind = CLIENTS[name]
    if kind is None:
        return getattr(polymorfa, name)()
    prefix = "pmfa_pt_" if kind == "project_token" else "pmfa_"
    secret = bytes(24)
    checksum = zlib.crc32(secret).to_bytes(4, "big")
    value = prefix + base64.urlsafe_b64encode(secret + checksum).decode().rstrip("=")
    credential = polymorfa.Credential(typing.cast(Any, kind), value)
    project = ("project",) if name == "AsyncProjectClient" else ()
    return getattr(polymorfa, name)(credential, *project)


def method(path: str) -> Method | None:
    client, *names = path.split(".")
    function = _client(client)
    for name in names:
        function = getattr(function, name, None)
    if function is None:
        return None
    hints = _hints(function)
    signature = inspect.signature(function)
    parameters = [
        Parameter(
            name,
            hints[name],
            item.default is not inspect.Parameter.empty,
            item.kind is inspect.Parameter.KEYWORD_ONLY,
        )
        for name, item in signature.parameters.items()
        if name != "options"
    ]
    return Method(parameters, hints["return"], "options" in signature.parameters)
