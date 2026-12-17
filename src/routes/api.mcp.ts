/**
 * Server-side MCP endpoint at /api/mcp (issue #40 item 1) -- the app's
 * first TanStack Start "Server Route" (every other server-side entry
 * point in this codebase is a `createServerFn` RPC; this needs raw
 * GET/POST/DELETE dispatch on one path, which `createServerFn` doesn't
 * support).
 *
 * `createMcpHandler` (MCP SDK 2.x) takes a real `Request` -- exactly what
 * TanStack Start server routes hand the handler -- and builds a fresh
 * server per request, so nothing leaks between calls. See
 * src/lib/mcp-http.ts for the handler and the Skills extension wiring.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createGraphMcpHandler } from "../lib/mcp-http.ts";

const handler = createGraphMcpHandler();

export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: {
      GET: ({ request }) => handler.fetch(request),
      POST: ({ request }) => handler.fetch(request),
      DELETE: ({ request }) => handler.fetch(request),
    },
  },
});
