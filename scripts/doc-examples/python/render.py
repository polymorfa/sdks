"""Renders one complete Python program for a request case."""

import base64
import builtins
import json
import keyword
import re
from datetime import datetime, timezone
from typing import Any, NamedTuple

import model

PLACEHOLDER = re.compile(r"\{\{\w+\}\}")
# Names the program already uses.
TAKEN = {
    "credential",
    "response",
    "error",
    "main",
    *(name for name, _ in model.CLIENTS.values()),
}

# Two operations sit behind one method that encrypts the file with a new random
# key, so the ciphertext hash in the request is different on every run.
ENCRYPTED = (
    "whatsapp_media.upload encrypts the file with a new random key and computes "
    "fileEncSha256 itself, so a program cannot send the value in this request."
)
OMITTED = {
    "createMediaUploadGrant": ENCRYPTED,
    "uploadEncryptedMedia": ENCRYPTED,
}

# Query parameters that the method always sends and gives no option for.
FIXED_QUERY = {"getQRCode": ["format"]}


class Unsupported(Exception):
    """A request the published method has no way to make."""


class Program:
    """The parts of the program that its expressions add."""

    def __init__(self) -> None:
        self.imports: set[str] = {"import asyncio", "import sys"}
        self.names: set[str] = {"PolymorfaError"}
        self.constants: list[str] = []
        self.replaced: dict[str, Any] = {}

    def typed(self, hint: Any, value: Any) -> Any:
        """A value the type restricts cannot stay text or a placeholder."""
        if not isinstance(value, str):
            return value
        if item := model.element(hint):
            return [self.typed(item, part) for part in value.split(",")]
        placeholder = value if PLACEHOLDER.fullmatch(value) else None
        if placeholder and (options := model.choices(hint)):
            self.replaced[placeholder] = options[0]
        elif model.holds(hint, int) and not model.holds(hint, str):
            if value in ("true", "false") and model.holds(hint, bool):
                return value == "true"
            if not placeholder:
                return int(value)
            self.replaced[placeholder] = 2
        elif value in ("true", "false") and model.holds(hint, bool):
            return value == "true"
        return self.replaced.get(value, value)

    def body(self, hint: Any, value: Any) -> Any:
        """Python cannot name a field `from`, so the package calls it `from_`."""
        if isinstance(value, list):
            return [self.body(model.element(hint), item) for item in value]
        if not isinstance(value, dict):
            return value
        return {
            f"{key}_" if model.accepts(hint, f"{key}_") else key: self.body(
                model.field_type(hint, key), item
            )
            for key, item in value.items()
        }

    def literal(self, value: Any, name: str = "") -> str:
        if isinstance(value, dict):
            items = (
                f"{json.dumps(key)}: {self.literal(item, key)}"
                for key, item in value.items()
            )
            return f"{{{', '.join(items)}}}"
        if isinstance(value, list):
            return f"[{', '.join(self.literal(item, name) for item in value)}]"
        if isinstance(value, str):
            return self._text(name, value)
        if isinstance(value, int | float) and not isinstance(value, bool):
            return self._timestamp(name, value) or repr(value)
        return repr(value)

    def _timestamp(self, name: str, value: float) -> str | None:
        """A timestamp in a number is unreadable, so write the date it stands for."""
        if not re.search(r"(At|Ts|After|Before|timestamp|^start|^end)$", name):
            return None
        is_seconds = 1e9 < value < 1e10
        if not is_seconds and not 1e12 < value < 1e13:
            return None
        moment = datetime.fromtimestamp(
            value if is_seconds else value / 1000, timezone.utc
        )
        if moment.microsecond:
            return None
        self.imports.add("from datetime import datetime, timezone")
        parts = [moment.year, moment.month, moment.day, moment.hour, moment.minute]
        if moment.second:
            parts.append(moment.second)
        date = f"datetime({', '.join(map(str, parts))}, tzinfo=timezone.utc)"
        return f"int({date}.timestamp(){'' if is_seconds else ' * 1000'})"

    def _text(self, name: str, value: str) -> str:
        if re.search(r"base64$", name, re.I):
            decoded = base64.b64decode(value)
            if decoded.isascii() and re.fullmatch(
                r"[\x20-\x7e\n\r\t]+", decoded.decode()
            ):
                self.imports.add("import base64")
                text = self._text(
                    re.sub(r"_?base64$", "", name, flags=re.I), decoded.decode()
                )
                source = f"b{text}" if text.startswith('"') else f"{text}.encode()"
                return f"base64.b64encode({source}).decode()"
        if value.count("\n") > 1 and "\\" not in value and '"""' not in value:
            constant = model.snake(name).upper()
            self.constants.append(f'{constant} = """\\\n{value}"""')
            return constant
        return json.dumps(value, ensure_ascii=False)


def resolve(example: dict[str, Any]) -> str:
    """The method to call. The project client sends the project that a team method cannot."""
    path = str(example["sdk"]["python"])
    body = example.get("body")
    names_project = "projectId" in example["query"] or (
        isinstance(body, dict) and "projectId" in body
    )
    method = model.method(path)
    if not (names_project and path.startswith("AsyncClient.") and method):
        return path
    if any(
        parameter.name == "project_id"
        or model.accepts(parameter.type, "projectId")
        or model.is_mapping(parameter.type)
        for parameter in method.parameters
    ):
        return path
    return path.replace("AsyncClient.", "AsyncProjectClient.")


def arguments(
    program: Program, method: model.Method, example: dict[str, Any], is_project: bool
) -> list[str]:
    """Matches the case's path, query and body to the method's parameters."""
    path = dict(example["pathParams"])
    query = dict(example["query"])
    body = example.get("body")
    if isinstance(body, dict):
        body = dict(body)
    if is_project:
        for source in (path, query, body):
            if isinstance(source, dict):
                source.pop("projectId", None)
    for name in FIXED_QUERY.get(example["operationId"], []):
        query.pop(name, None)
    call = example["sdk"]["typescript"]

    scalars = {
        parameter.name
        for parameter in method.parameters
        if model.is_scalar(parameter.type)
    }
    later = {
        name
        for parameter in method.parameters
        if not model.is_scalar(parameter.type)
        for name in model.fields(parameter.type)
    }

    def take(source: Any, name: str) -> Any:
        if isinstance(source, dict):
            for key in source:
                if model.snake(key) == name:
                    return source.pop(key)
        return None

    def split(source: dict[str, Any], hint: Any) -> dict[str, Any]:
        """Takes the fields of one object, and leaves those that another parameter holds."""
        names = [
            key
            for key in source
            if model.accepts(hint, key)
            or model.accepts(hint, f"{key}_")
            or model.snake(key) not in scalars
        ]
        return {key: source.pop(key) for key in names}

    def take_path(name: str) -> Any:
        found = take(path, name)
        if found is None and (
            key := next((key for key in path if key not in later), None)
        ):
            found = path.pop(key)
        return found

    values: list[str] = []
    is_query_used = is_body_used = is_skipped = False

    def add(parameter: model.Parameter, source: str) -> None:
        is_named = parameter.is_keyword or is_skipped
        values.append(f"{parameter.name}={source}" if is_named else source)

    for parameter in method.parameters:
        name, hint = parameter.name, parameter.type
        if model.holds_bytes(hint):
            if parameter.is_optional:
                continue
            program.imports.add("from pathlib import Path")
            is_body_used = True
            add(parameter, 'Path("group-picture.jpg").read_bytes()')
            continue
        if name == "manual_ack":
            if query.pop("ack", None) == "manual":
                add(parameter, "True")
            continue
        if model.is_scalar(hint) or (
            model.element(hint) and not isinstance(body, list)
        ):
            value = take_path(name) if not parameter.is_keyword else take(path, name)
            for source in (query, body):
                value = take(source, name) if value is None else value
            if value is None:
                if not parameter.is_optional:
                    raise Unsupported(
                        f"{call} requires {name}, which this request does not have."
                    )
                is_skipped = True
                continue
            key = re.sub(r"_(\w)", lambda match: match[1].upper(), name)
            add(parameter, program.literal(program.typed(hint, value), key))
            continue
        # An object: one field of the body, the query, or the body itself.
        if (
            isinstance(body, dict)
            and isinstance(body.get(name), dict)
            and not model.accepts(hint, name)
        ):
            add(parameter, program.literal(body.pop(name), name))
            continue
        takes_query = (
            name in ("params", "query", "scope")
            or is_body_used
            or (bool(query) and body is None)
        )
        value = None
        if takes_query and not is_query_used:
            is_query_used = True
            value = {
                key: program.typed(model.field_type(hint, key), item)
                for key, item in split(query, hint).items()
            }
        elif not takes_query and not is_body_used:
            is_body_used = True
            value = program.body(
                hint, split(body, hint) if isinstance(body, dict) else body
            )
        for key in list(path):
            if model.accepts(hint, key):
                item = program.typed(model.field_type(hint, key), path.pop(key))
                value = {key: item, **(value or {})}
        missing = [key for key in model.required(hint) if key not in (value or {})]
        if missing and (value or not parameter.is_optional):
            raise Unsupported(
                f"{call} requires {' and '.join(missing)}, which this request does not have."
            )
        if not value and parameter.is_optional:
            is_skipped = True
            continue
        add(parameter, program.literal({} if value is None else value))

    if path:
        raise Unsupported(f"The method has no parameter for {', '.join(path)}.")
    if query:
        raise Unsupported(
            f"The method has no parameter for the query {', '.join(query)}."
        )
    if body and (isinstance(body, dict) or not is_body_used):
        raise Unsupported(
            f"The method has no parameter for the body field {', '.join(body)}."
        )

    retry_key = example.get("idempotencyKey")
    if retry_key or example["acceptsIdempotencyKey"]:
        if not method.takes_options:
            raise Unsupported("The method does not accept request options.")
        program.names.add("RequestOptions")
        if not retry_key:
            program.imports.add("from uuid import uuid4")
        source = json.dumps(retry_key) if retry_key else "str(uuid4())"
        values.append(f"options=RequestOptions(idempotency_key={source})")
    return values


class Node(NamedTuple):
    """An expression, its type, and the lines that must come before it."""

    source: str
    type: Any
    name: str = ""
    lines: tuple[str, ...] = ()
    guard: str = ""

    @property
    def value(self) -> str:
        return f"{self.source} if {self.guard} else None" if self.guard else self.source


def typed_view(node: Node) -> Node:
    view = model.known(node.type)
    return node._replace(source=f"{node.source}.known", type=view) if view else node


def follow(start: Node, path: str) -> Node | None:
    """Follows a dotted path. A value that can be missing gets a name and a check."""
    node = typed_view(start)
    for name in filter(None, path.split(".")):
        if model.is_nullable(node.type) and node.name:
            variable = safe(model.snake(node.name))
            if re.match(rf"{variable}\b", node.source):
                variable += "_value"
            line = f"{variable} = {node.value}"
            node = Node(
                variable,
                model.bare(node.type),
                node.name,
                (*node.lines, line),
                variable,
            )
        field = model.field(node.type, name)
        if field is None:
            return None
        hint = field.type
        if model.is_record(node.type):
            source = f"{node.source}.{model.snake(name)}"
        elif field.is_required:
            source = f'{node.source}["{name}"]'
        else:
            source = f'{node.source}.get("{name}")'
            hint = hint | None
        if node.guard and "[" not in node.source and node.guard != node.source:
            return None
        node = Node(source, hint, name, node.lines, node.guard)
    return node


def locate(root: Node, path: str) -> Node | None:
    """The value the case wants read. Some methods return the inner `data`."""
    return follow(root, path) or follow(root, re.sub(r"^(data|page)\.?", "", path))


def safe(name: str) -> str:
    """A name that hides no builtin and no name of the program."""
    if name in TAKEN:
        return "result"
    return f"{name}_" if hasattr(builtins, name) or keyword.iskeyword(name) else name


UPPER = set(
    "id url qr sip api jid csv lid pin otp sha bsuid waba iso eu br ux ok utc ip "
    "e2ee dtmf tts ai ws uri mime rp".split()
)


def words(name: str) -> str:
    """`createdAt` becomes `created at`, `operationId` becomes `operation ID`."""
    parts = re.sub(
        r"([A-Z]+)([A-Z][a-z])", r"\1 \2", re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", name)
    )
    parts = re.sub(r"(per)(\d)", r"\1 \2", parts)
    return " ".join(
        "IDs" if part == "ids" else part.upper() if part in UPPER else part
        for part in re.split(r"[\s_.]+", parts.lower())
        if part
    )


def title(text: str) -> str:
    return text[0].upper() + text[1:]


def label(path: str) -> str:
    """`lastMessage.type` becomes `last message type`."""
    parts = words(".".join(path.split(".")[-2:])).split(" ")
    return " ".join(
        part
        for index, part in enumerate(parts)
        if index == 0 or part != parts[index - 1]
    )


def singular(word: str) -> str:
    if re.search(
        r"(analytics|business|status|media|sms|access|address|ss)$", word, re.I
    ):
        return word
    if word.endswith("ies"):
        return f"{word[:-3]}y"
    if re.search(r"(ch|sh|x|ss)es$", word):
        return word[:-2]
    return word.removesuffix("s")


SECRET = re.compile(
    r"(secret|token|password|apikey|mediakey|privatekey|credential$|authorization|signature"
    r"|paircode|pairingcode)",
    re.I,
)
PUBLIC = re.compile(r"(count|type|id|last4|expires|expiry|status|at)$", re.I)
PREFERRED = "id _id name status state operationId createdAt total count enabled".split()


def pick(names: list[str]) -> list[str]:
    """The fields worth printing when the case names none that the model has."""
    # `_creationTime` is milliseconds, and a URL can be signed.
    public = [
        name
        for name in names
        if not (SECRET.search(name) and not PUBLIC.search(name))
        and not re.search(r"^_(?!id$)|url$|^success$", name, re.I)
    ]
    first = [name for name in PREFERRED if name in public]
    return [*first, *(name for name in public if name not in PREFERRED)][:3]


def is_printable(hint: Any) -> bool:
    item = model.element(hint)
    return model.is_scalar(hint) or (item is not None and model.is_scalar(item))


def readable(node: Node, wanted: list[str]) -> list[tuple[str, Node]]:
    """The fields to print: those the case names, or a few when it names none."""

    def find(paths: list[str]) -> list[tuple[str, Node]]:
        found = ((path, follow(node, path)) for path in paths)
        return [
            (path, item) for path, item in found if item and is_printable(item.type)
        ]

    return find(wanted) or find(
        pick(
            [
                name
                for name, field in model.fields(node.type).items()
                if model.is_scalar(field.type)
            ]
        )
    )


def indent(text: str) -> str:
    return "\n".join(f"    {line}" if line else line for line in text.split("\n"))


def unique(lines: list[str]) -> list[str]:
    return list(dict.fromkeys(lines))


def print_item(item: str, hint: Any, wanted: list[str]) -> list[str]:
    if model.is_scalar(hint) and not model.is_mapping(hint):
        return [f"print({item})"]
    fields = readable(Node(item, hint), wanted)
    if not fields:
        return [f"print({item})"] if model.is_mapping(hint) else []
    lines = unique([line for _, node in fields for line in node.lines])

    def inner(node: Node) -> str:
        source = node.source.replace('"', "'")
        return (
            f"{{{source} if {node.guard} else 'none'}}"
            if node.guard
            else f"{{{source}}}"
        )

    heading = title(words(item.rstrip("_")))
    (_, first), *rest = fields
    if model.members(first.type) == [bool]:
        rest = fields
    else:
        heading += f" {inner(first)}"
    parts = [heading, *(f"{label(path)} {inner(node)}" for path, node in rest)]
    text = [
        part
        + (": " if index == 0 and rest else "" if index == len(parts) - 1 else ", ")
        for index, part in enumerate(parts)
    ]
    if len(whole := "".join(text)) <= 78:
        return [*lines, f'print(f"{whole}")']
    body = "\n".join(f'    f"{part}"' for part in text)
    return [*lines, f"print(\n{body}\n)"]


GENERIC = {"data", "items", "records", "results", "entries"}


def loop(
    node: Node, noun: str, wanted: list[str], *, is_async: bool = False
) -> list[str]:
    hint = model.element(node.type) if not is_async else node.type
    item = singular(
        model.snake(node.name if node.name and node.name not in GENERIC else noun)
    )
    if item == model.snake(node.name) or item == node.source.split("[")[0]:
        item = "item"
    item = safe(item)
    lines = print_item(item, hint, wanted)
    if not lines:
        return []
    source = (
        f"{node.value} or []"
        if model.is_nullable(node.type) and not node.guard
        else node.source
    )
    opening = f"{'async ' if is_async else ''}for {item} in {source}:"
    return [*node.lines, "\n".join([opening, *map(indent, lines)])]


def show_cursor(cursor: Node | None) -> list[str]:
    if cursor is None:
        return []
    check = f"if {f'{cursor.guard} and ' if cursor.guard else ''}{cursor.source}:"
    return [*cursor.lines, f'{check}\n    print("Next cursor:", {cursor.source})']


def show_object(
    node: Node, root: Node, noun: str, wanted: list[str], *, is_bulk: bool = False
) -> list[str]:
    """Prints the fields of one object."""
    fields = readable(node, wanted)
    # `webhook.id` and `webhook.url` are read from `webhook`.
    prefixes = {path.split(".")[0] for path, _ in fields}
    if len(fields) > 1 and len(prefixes) == 1 and (inner := follow(node, *prefixes)):
        node, noun = inner, inner.name
        fields = readable(node, [path.split(".", 1)[1] for path, _ in fields])
    if not fields:
        children = [follow(node, name) for name in model.fields(node.type)]
        for child in filter(None, children):
            item = model.element(child.type)
            if item and not model.is_scalar(item):
                return loop(child, noun, [])
        for child in filter(None, children):
            if not model.element(child.type) and readable(child, []):
                return show_object(child, root, child.name, [])
        return []

    paths = [path for path, _ in fields]
    lines = [*node.lines]
    is_nullable = model.is_nullable(node.type)
    # A bulk change returns counts, not the thing it changed.
    name = "result" if is_bulk and "id" not in paths else safe(model.snake(noun))
    is_named = len(paths) > 1 and not {"success", "message"}.issuperset(paths)
    if is_nullable or (is_named and node.source not in ("response", name)):
        if not is_nullable:
            node = typed_view(node)
        lines.append(f"{name} = {node.value}")
        node = Node(name, model.bare(node.type))
    found = [(path, item) for path in paths if (item := follow(node, path))]
    full = "id" if f"{noun}Id" in paths else f"{noun}Id"
    prints = unique([line for _, item in found for line in item.lines])
    prints += [
        f"print({json.dumps(title(label(full if path == 'id' else path)) + ':')}, {item.value})"
        for path, item in found
    ]
    secrets = [
        field
        for holder in (node, root)
        if not model.is_mapping(holder.type)
        for key in (
            "secret",
            "token",
            "password",
            "key",
            "signingSecret",
            "clientToken",
        )
        if (field := follow(holder, key)) and model.holds(field.type, str)
    ]
    if secrets and secrets[0].source not in {item.source for _, item in found}:
        secret = secrets[0]
        source = re.sub(r"\.get\((.+)\)$", r"[\1]", secret.source)
        prints.append(
            f"# Pass {source} to the app that needs it. Do not log it."
            if "token" in secret.name.lower()
            else f"# Save {source} in your secret store. Do not log it."
        )
    if not is_nullable:
        return [*lines, *prints]
    body = "\n".join(map(indent, prints))
    return [*lines, f'if {name}:\n{body}\nelse:\n    print("No {words(noun)} found")']


def show_response(hint: Any, example: dict[str, Any], noun: str) -> list[str]:
    """Statements that print the response the case asks for."""
    read = example["read"]
    wanted = read.get("fields", [])
    if model.name(hint) == "ApiResponse":
        root = Node("response.data", model.argument(hint))
        status = ['print("HTTP status:", response.metadata.status)']
    else:
        root, status = Node("response", hint), []
    if model.is_none(root.type):
        return status
    cursor = show_cursor(locate(root, read["next"]) if read.get("next") else None)
    at = read.get("at", "")
    items = follow(root, "items") if read["kind"] == "list" else None
    node = items or locate(root, at) or root

    parts = model.members(node.type)
    lists = [part for part in parts if model.element(part)]
    outer, _, field = at.rpartition(".")
    either = follow(root, outer)
    if (
        field
        and either
        and len(choices := model.members(either.type)) > 1
        and (lists := [part for part in choices if model.element(part)])
    ):
        # The API returns a list or, with more options, the list in an object.
        name = model.snake(field)
        inner = Node(name, lists[0], field)
        return [
            f"data = {either.source}",
            f'{name} = data if isinstance(data, list) else data["{field}"]',
            *loop(inner, noun, wanted),
        ]
    if lists:
        return [*loop(node, noun, wanted), *cursor] or status
    if read["kind"] == "list" and model.is_mapping(node.type):
        # The package describes this list as an object.
        item = safe(singular(model.snake(noun)))
        return [
            f"data = {node.source}",
            f"if isinstance(data, list):\n    for {item} in data:\n        print({item})",
        ]
    if model.is_scalar(node.type) and not model.is_mapping(node.type):
        return [f"print({node.source})"]
    # WhatsApp accepts some requests first and answers later.
    later = [part for part in parts if model.required(part) == ["requestId"]]
    done = [part for part in parts if part not in later]
    if later and done:
        name = safe(model.snake(noun))
        lines = show_object(Node(name, model.union(done)), root, noun, wanted)
        if not lines:
            return status
        body = "\n".join(map(indent, lines))
        waiting = 'print("Accepted. The result is not ready yet.")'
        return [
            f"{name} = {node.source}",
            f'if "requestId" in {name}:\n    {waiting}\nelse:\n{body}',
        ]
    is_bulk = bool(
        re.search(r"\.(add|import|remove|delete)\w*$", example["sdk"]["python"])
    )
    return [*show_object(node, root, noun, wanted, is_bulk=is_bulk), *cursor] or status


FILES = {"text/csv": "recipients.csv", "text/plain": "metrics.txt"}


def show_file(program: Program, hint: Any, example: dict[str, Any]) -> list[str]:
    program.imports.add("from pathlib import Path")
    root = Node("response.data", model.argument(hint))
    if root.type is bytes:
        return [
            'Path("media.bin").write_bytes(response.data)',
            'print("Saved media.bin,", len(response.data), "bytes")',
        ]
    file = (
        "calls.csv"
        if "Call" in example["operationId"]
        else FILES[example["read"]["kind"]]
    )
    text = follow(root, "csv") or follow(root, "body") or root
    return [
        f'Path("{file}").write_text({text.source})',
        f'print("Saved {file}")',
        *show_cursor(follow(root, "nextCursor")),
    ]


def render(example: dict[str, Any], noun: str) -> tuple[str, dict[str, Any]]:
    if reason := OMITTED.get(example["operationId"]):
        raise Unsupported(reason)
    path = resolve(example)
    method = model.method(path)
    if method is None:
        raise Unsupported(f"{path} is not in the package.")
    program = Program()
    client, *names = path.split(".")
    variable, kind = model.CLIENTS[client]
    program.names.add(client)
    is_project = client == "AsyncProjectClient"
    project = example["pathParams"].get("projectId") or example["query"].get(
        "projectId"
    )
    project = (
        project or (example.get("body") or {}).get("projectId") if is_project else None
    )
    if is_project and not project:
        raise Unsupported("The request names no project.")
    values = arguments(program, method, example, is_project)
    call = f"{variable}.{'.'.join(names)}({', '.join(values)})"
    result = model.name(method.result)

    if result == "EventStream":
        # A stream in manual mode stops after a number of events with no answer.
        note = (
            [
                f"# Call {variable}.events.acknowledge_stream() after you process each event."
            ]
            if example["query"].get("ack") == "manual"
            else []
        )
        statements = [
            f"events = {call}",
            "received = 0",
            *note,
            "async for item in events:\n"
            "    event = item.event\n"
            "    print(f\"Event {event['id']}: type {event['type']}, cursor {item.cursor}\")\n"
            "    received += 1\n"
            "    if received == 10:\n"
            "        events.close()",
        ]
        is_whole = True
    elif result in ("CursorPage", "IndexedEventPage"):
        item = singular(model.snake(noun))
        plural = re.sub(r"ys$", "ies", f"{item}s")
        node = Node(plural, model.argument(method.result))
        wanted = example["read"].get("fields", [])
        statements = [
            f"{plural} = await {call}",
            *loop(node, noun, wanted, is_async=True),
        ]
        is_whole = True
    else:
        is_file = example["read"]["kind"] in FILES or (
            result == "ApiResponse" and model.argument(method.result) is bytes
        )
        prints = (
            show_file(program, method.result, example)
            if is_file
            else show_response(method.result, example, noun)
        )
        is_used = any("response" in line for line in prints)
        statements = [f"{'response = ' if is_used else ''}await {call}"]
        if not is_used:
            prints = [
                f'print("{title(words(noun))} deleted")'
                if names[-1].startswith("delete")
                else 'print("Done")'
            ]
        is_whole = False

    attempt = statements if is_whole else statements[:1]
    if kind:
        arguments_ = [
            "credential",
            *([json.dumps(project)] if project else []),
            'region="eu"',
        ]
        setup = [f'credential = Credential("{kind}", "{{{{POLYMORFA_API_KEY}}}}")']
        program.names.add("Credential")
    else:
        arguments_, setup = ['region="eu"'], []
    handler = [
        "except PolymorfaError as error:",
        "    sys.exit(",
        '        f"Request failed: {error}\\n"',
        '        f"Status {error.status}, code {error.code}, request ID {error.request_id}"',
        "    )",
    ]
    block = ["try:", *map(indent, attempt), *handler]
    if not is_whole:
        block += ["", *prints]
    body = [
        *setup,
        f"async with {client}({', '.join(arguments_)}) as {variable}:",
        *map(indent, block),
    ]
    modules = sorted(line for line in program.imports if line.startswith("import "))
    members = sorted(line for line in program.imports if line.startswith("from "))
    code = "\n".join(
        [
            *modules,
            *members,
            "",
            f"from polymorfa import {', '.join(sorted(program.names))}",
            "",
            *program.constants,
            "",
            "async def main() -> None:",
            *map(indent, body),
            "",
            "",
            "asyncio.run(main())",
            "",
        ]
    )
    return code, program.replaced
