/**
 * Test-only helpers: drive the MCP HTTP handler the way an external client
 * would (real Request/Response, no mocking), in both protocol eras.
 */
import assert from "node:assert/strict";
import { createGraphMcpHandler } from "./mcp-http.ts";

export type Era = "legacy" | "modern";

const MODERN_VERSION = "2026-07-28";

export async function rpc(
  handler: { fetch: (request: Request) => Promise<Response> },
  method: string,
  params: Record<string, unknown>,
  era: Era,
): Promise<any> {
  const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  let body: Record<string, unknown> = { jsonrpc: "2.0", id: 1, method, params };
  if (era === "modern") {
    headers["mcp-protocol-version"] = MODERN_VERSION;
    headers["mcp-method"] = method;
    if (method === "tools/call" || method === "prompts/get") headers["mcp-name"] = String(params.name);
    if (method === "resources/read") headers["mcp-name"] = String(params.uri);
    body = {
      ...body,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": MODERN_VERSION,
          "io.modelcontextprotocol/clientInfo": { name: "test-client", version: "0.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    };
  }
  const response = await handler.fetch(new Request("http://localhost/api/mcp", { method: "POST", headers, body: JSON.stringify(body) }));
  const text = await response.text();
  let json: any;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const data = text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).filter(Boolean);
    json = JSON.parse(data[data.length - 1]!);
  } else {
    json = JSON.parse(text);
  }
  return json;
}

export async function withHandler<T>(fn: (h: ReturnType<typeof createGraphMcpHandler>) => Promise<T>): Promise<T> {
  const handler = createGraphMcpHandler();
  try {
    return await fn(handler);
  } finally {
    await handler.close();
  }
}

export async function callTool(name: string, args: unknown, era: Era = "legacy"): Promise<{ isError?: boolean; text: string }> {
  return withHandler(async (h) => {
    const body = await rpc(h, "tools/call", { name, arguments: args }, era);
    assert.ok(body.result, `expected a result, got ${JSON.stringify(body)}`);
    return { isError: body.result.isError, text: body.result.content[0]!.text };
  });
}

export async function listTools(era: Era = "legacy"): Promise<string[]> {
  return withHandler(async (h) => {
    const body = await rpc(h, "tools/list", {}, era);
    assert.ok(body.result, `expected a result, got ${JSON.stringify(body)}`);
    return body.result.tools.map((t: { name: string }) => t.name);
  });
}

/** Like callTool but returns the whole result (all content blocks, _meta) and the raw tools/list entries are available via listToolDefs. */
export async function callToolRaw(name: string, args: unknown, era: Era = "legacy"): Promise<any> {
  return withHandler(async (h) => {
    const body = await rpc(h, "tools/call", { name, arguments: args }, era);
    assert.ok(body.result, `expected a result, got ${JSON.stringify(body)}`);
    return body.result;
  });
}

export async function listToolDefs(era: Era = "legacy"): Promise<any[]> {
  return withHandler(async (h) => (await rpc(h, "tools/list", {}, era)).result.tools);
}

export async function initializeInfo(): Promise<{ name: string; version: string }> {
  return withHandler(async (h) => {
    const body = await rpc(h, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } }, "legacy");
    assert.ok(body.result, `expected a result, got ${JSON.stringify(body)}`);
    return body.result.serverInfo;
  });
}
