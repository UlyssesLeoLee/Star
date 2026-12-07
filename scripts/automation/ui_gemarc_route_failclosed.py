#!/usr/bin/env python3
"""Fail closed for the unauthenticated GemArc route until Star auth is wired."""

from __future__ import annotations

# @cypher schema=1 source_sha256=786687ce602485109f506fe62ab8e6b13989c111804bac3ddbfd8f30cdf1437c
# MERGE (self:File {path:"scripts/automation/ui_gemarc_route_failclosed.py"})
# MERGE (main:Symbol {id:"scripts/automation/ui_gemarc_route_failclosed.py::main",kind:"function"})
# MERGE (apply:Symbol {id:"scripts/automation/ui_gemarc_route_failclosed.py::apply_outputs",kind:"function"})
# MERGE (check:Symbol {id:"scripts/automation/ui_gemarc_route_failclosed.py::check_outputs",kind:"function"})
# MERGE (normalize:Symbol {id:"scripts/automation/ui_gemarc_route_failclosed.py::normalized_text",kind:"function"})
# MERGE (comparable:Symbol {id:"scripts/automation/ui_gemarc_route_failclosed.py::comparable_source",kind:"function"})
# MERGE (matches:Symbol {id:"scripts/automation/ui_gemarc_route_failclosed.py::sources_match",kind:"function"})
# MERGE (writeExact:Symbol {id:"scripts/automation/ui_gemarc_route_failclosed.py::write_exact",kind:"function"})
# MERGE (route:File {path:"frontend/src/app/api/gemarc/route.ts"})
# MERGE (test:File {path:"frontend/src/app/api/gemarc/route.test.ts"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(apply)
# MERGE (self)-[:DEFINES]->(check)
# MERGE (self)-[:DEFINES]->(normalize)
# MERGE (self)-[:DEFINES]->(comparable)
# MERGE (self)-[:DEFINES]->(matches)
# MERGE (self)-[:DEFINES]->(writeExact)
# MERGE (main)-[:CALLS]->(apply)
# MERGE (main)-[:CALLS]->(check)
# MERGE (apply)-[:CALLS]->(normalize)
# MERGE (apply)-[:CALLS]->(matches)
# MERGE (apply)-[:CALLS]->(writeExact)
# MERGE (check)-[:CALLS]->(normalize)
# MERGE (check)-[:CALLS]->(matches)
# MERGE (matches)-[:CALLS]->(comparable)
# MERGE (apply)-[:READS]->(route)
# MERGE (apply)-[:READS]->(test)
# MERGE (apply)-[:WRITES]->(route)
# MERGE (apply)-[:WRITES]->(test)
# MERGE (check)-[:READS]->(route)
# MERGE (check)-[:READS]->(test)
# @endcypher

import argparse
import hashlib
import re
import sys
from pathlib import Path

ROUTE_RELATIVE = Path("frontend/src/app/api/gemarc/route.ts")
TEST_RELATIVE = Path("frontend/src/app/api/gemarc/route.test.ts")
BASELINE_ROUTE_SHA256 = "bbcecb977e07ccfd4f4b2c2a3d146795774461adb20b640db7a24ec897ad0186"

ROUTE_SOURCE = '''/*
GRAPHMARKERcypher schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/app/api/gemarc/route.ts"})
MERGE (get:Symbol {id:"frontend/src/app/api/gemarc/route.ts::GET",kind:"route"})
MERGE (post:Symbol {id:"frontend/src/app/api/gemarc/route.ts::POST",kind:"route"})
MERGE (response:Symbol {id:"frontend/src/app/api/gemarc/route.ts::notConnectedResponse",kind:"function"})
MERGE (self)-[:DEFINES]->(get)
MERGE (self)-[:DEFINES]->(post)
MERGE (self)-[:DEFINES]->(response)
MERGE (get)-[:CALLS]->(response)
MERGE (post)-[:CALLS]->(response)
GRAPHMARKERendcypher
*/

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOT_CONNECTED = {
  status: "not_connected",
  error: {
    code: "GEMARC_NOT_CONNECTED",
    message: "GemArc is unavailable until Star authorization is connected.",
  },
  local: { status: "not_connected" },
  remote: { status: "not_connected" },
} as const;

function notConnectedResponse(): Response {
  return Response.json(NOT_CONNECTED, {
    status: 503,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(): Promise<Response> {
  return notConnectedResponse();
}

export async function POST(_request: Request): Promise<Response> {
  return notConnectedResponse();
}
'''
ROUTE_SOURCE = ROUTE_SOURCE.replace("GRAPHMARKER", chr(64))

TEST_SOURCE = '''/*
GRAPHMARKERcypher schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/app/api/gemarc/route.test.ts"})
MERGE (get:Symbol {id:"frontend/src/app/api/gemarc/route.ts::GET",kind:"route"})
MERGE (post:Symbol {id:"frontend/src/app/api/gemarc/route.ts::POST",kind:"route"})
MERGE (test:Symbol {id:"frontend/src/app/api/gemarc/route.test.ts::GemArc route fail-closed",kind:"test"})
MERGE (self)-[:DEFINES]->(test)
MERGE (test)-[:TESTS]->(get)
MERGE (test)-[:TESTS]->(post)
GRAPHMARKERendcypher
*/
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const fetchSpy = vi.fn();
const unavailableBody = {
  status: "not_connected",
  error: {
    code: "GEMARC_NOT_CONNECTED",
    message: "GemArc is unavailable until Star authorization is connected.",
  },
  local: { status: "not_connected" },
  remote: { status: "not_connected" },
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function expectNotConnected(response: Response): Promise<void> {
  expect(response.status).toBe(503);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body: unknown = await response.json();
  expect(body).toEqual(unavailableBody);
  expect(JSON.stringify(body)).not.toContain("internal.example");
  expect(JSON.stringify(body)).not.toContain("secret-token");
  expect(JSON.stringify(body).length).toBeLessThan(512);
  expect(fetchSpy).not.toHaveBeenCalled();
}

describe("/api/gemarc fail-closed route", () => {
  it("does not probe either upstream for GET", async () => {
    await expectNotConnected(await GET());
  });

  it("does not parse or forward a valid MCP POST", async () => {
    const request = new Request("http://localhost/api/gemarc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "tools/call",
        params: { name: "gemarc_brief", _meta: { token: "secret-token" } },
        endpoint: "https://internal.example/mcp",
      }),
    });
    await expectNotConnected(await POST(request));
  });

  it("does not parse or forward malformed POST bodies", async () => {
    const request = new Request("http://localhost/api/gemarc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{ malformed secret-token https://internal.example/mcp",
    });
    await expectNotConnected(await POST(request));
  });
});
'''
TEST_SOURCE = TEST_SOURCE.replace("GRAPHMARKER", chr(64))

def normalized_text(path: Path) -> str:
    return path.read_text(encoding="utf-8").replace("\r\n", "\n").replace("\r", "\n")


def comparable_source(source: str) -> str:
    placeholder = "source_sha256=" + ("0" * 64)
    return re.sub(r"source_sha256=[0-9a-f]{64}", placeholder, source)


def sources_match(actual: str, expected: str) -> bool:
    return comparable_source(actual) == comparable_source(expected)


def write_exact(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8", newline="\n")


def apply_outputs(root: Path) -> None:
    route = root / ROUTE_RELATIVE
    test = root / TEST_RELATIVE
    current_route = normalized_text(route)
    if sources_match(current_route, ROUTE_SOURCE):
        pass
    elif hashlib.sha256(current_route.encode("utf-8")).hexdigest() == BASELINE_ROUTE_SHA256:
        write_exact(route, ROUTE_SOURCE)
    else:
        raise ValueError("GemArc route differs from the recorded baseline; refusing to overwrite it.")

    if test.exists():
        if not sources_match(normalized_text(test), TEST_SOURCE):
            raise ValueError("GemArc route test already exists with different content; refusing to overwrite it.")
    else:
        write_exact(test, TEST_SOURCE)


def check_outputs(root: Path) -> None:
    route = root / ROUTE_RELATIVE
    test = root / TEST_RELATIVE
    if not route.is_file() or not sources_match(normalized_text(route), ROUTE_SOURCE):
        raise ValueError("GemArc route does not match the reviewed fail-closed implementation.")
    if not test.is_file() or not sources_match(normalized_text(test), TEST_SOURCE):
        raise ValueError("GemArc route test does not match the reviewed fail-closed assertions.")
    forbidden = ("process.env", "fetch(", "request.json(", "request.text(")
    if any(token in ROUTE_SOURCE for token in forbidden):
        raise ValueError("The reviewed route unexpectedly reads credentials, request data, or performs fetch.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="write the exact reviewed route and tests")
    mode.add_argument("--check", action="store_true", help="verify the route and tests match the reviewed contract")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    try:
        if args.apply:
            apply_outputs(root)
            check_outputs(root)
            print("GemArc route and fail-closed tests are current.")
        else:
            check_outputs(root)
            print("GemArc route and fail-closed tests match the reviewed contract.")
    except (OSError, UnicodeDecodeError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
