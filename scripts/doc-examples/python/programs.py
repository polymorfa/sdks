"""Renders, checks and runs every program. `generate.mjs` starts this file.

Reads the cases with their mock responses from the first path and writes the
programs with the requests that each one sent to the second path.
"""

import contextlib
import io
import json
import os
import re
import shutil
import ssl
import subprocess
import sys
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, unquote, urlsplit

import httpx
from httpx._transports import default

import render

HOSTS = {"eu.platform.polymorfa.com", "eu.messaging.polymorfa.com"}


class Server(ThreadingHTTPServer):
    """Records each request and answers with the operation's success response."""

    daemon_threads = True
    requests: list[dict[str, Any]]
    response: dict[str, Any]


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server: Server

    def log_message(self, *_: object) -> None:
        """Keeps the output to the results."""

    def answer(self) -> None:
        raw = self.rfile.read(int(self.headers.get("content-length", 0)))
        url = urlsplit(self.path)
        query: dict[str, str] = {}
        for name, value in parse_qsl(url.query, keep_blank_values=True):
            query[name] = f"{query[name]},{value}" if name in query else value
        content_type = self.headers.get("content-type")
        request: dict[str, Any] = {
            "method": self.command,
            "path": unquote(url.path),
            "query": query,
            "contentType": content_type,
        }
        if raw and content_type and "json" in content_type:
            request["body"] = json.loads(raw)
        if key := self.headers.get("idempotency-key"):
            request["idempotencyKey"] = key
        self.server.requests.append(request)
        response = self.server.response
        body = response["body"].encode()
        self.send_response(response["status"])
        if response["type"]:
            self.send_header("content-type", response["type"])
        if response["status"] != 204:
            self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = answer


def redirect_to(server: Server, hosts: set[str]) -> None:
    """The programs use the real API hosts. Only the network call is redirected."""
    send = httpx.AsyncHTTPTransport.handle_async_request

    async def redirected(
        transport: httpx.AsyncHTTPTransport, request: httpx.Request
    ) -> httpx.Response:
        hosts.add(request.url.host)
        host, port = server.server_address[:2]
        request.url = request.url.copy_with(scheme="http", host=str(host), port=port)
        return await send(transport, request)

    vars(httpx)["AsyncHTTPTransport"].handle_async_request = redirected
    # Reading the certificate store once is enough, since no request uses TLS.
    context = ssl.create_default_context()
    vars(default)["create_ssl_context"] = lambda *_, **__: context


def run(
    server: Server, hosts: set[str], example: dict[str, Any], code: str
) -> dict[str, Any]:
    server.requests = []
    server.response = example["response"]
    hosts.clear()
    for placeholder, value in example["values"]:
        code = code.replace(placeholder, value)
    output, errors = io.StringIO(), io.StringIO()
    problems = []
    with contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
        try:
            exec(compile(code, example["id"], "exec"), {"__name__": "__main__"})
        except SystemExit as stop:
            problems.append(f"exited with {stop.code}")
        except Exception:
            problems.append(traceback.format_exc(limit=-3))
    if errors.getvalue():
        problems.append(errors.getvalue())
    if hosts - HOSTS:
        problems.append(f"called {hosts - HOSTS}")
    return {
        "requests": server.requests,
        "output": output.getvalue(),
        "problems": problems,
    }


def check(*command: str) -> list[str]:
    done = subprocess.run(
        [sys.executable, "-m", *command], capture_output=True, text=True, check=False
    )
    return (
        [] if done.returncode == 0 else (done.stdout + done.stderr).strip().splitlines()
    )


def main(source: Path, target: Path) -> None:
    folder = source.parent / "programs"
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir()
    config = str(Path(__file__).with_name("pyproject.toml"))
    programs, omitted = [], {}
    for example in json.loads(source.read_text()):
        try:
            code, replaced = render.render(example, example["noun"])
        except render.Unsupported as reason:
            omitted[example["id"]] = str(reason)
            continue
        name = re.sub(r"\W", "_", example["id"])
        file = folder / f"{name}.py"
        file.write_text(code)
        programs.append({"example": example, "file": file, "replaced": replaced})
    problems = check("ruff", "format", "--quiet", "--config", config, str(folder))
    problems += check(
        "ruff", "check", "--output-format=concise", "--config", config, str(folder)
    )
    cache = str(source.parent / "mypy")
    problems += check(
        "mypy", "--config-file", config, "--cache-dir", cache, str(folder)
    )

    server = Server(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    hosts: set[str] = set()
    redirect_to(server, hosts)
    files = source.parent / "files"
    files.mkdir(exist_ok=True)
    os.chdir(files)
    Path("group-picture.jpg").write_bytes(b"\xff\xd8\xff\xe0example\xff\xd9")
    results = {}
    for program in programs:
        code = program["file"].read_text()
        result = run(server, hosts, program["example"], code)
        results[program["example"]["id"]] = {
            "code": code,
            "replaced": program["replaced"],
            **result,
        }
    server.shutdown()
    target.write_text(
        json.dumps({"results": results, "omitted": omitted, "checkProblems": problems})
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
