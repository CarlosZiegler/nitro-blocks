import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { management, managementOperations, type ManagementOperation } from "nitro-blocks-cloud-contract";
import { hasScope, tokenFromRequest } from "./auth.ts";
import { HttpError, json, readJson, type Env } from "./http.ts";
import { runManagement } from "./management.ts";

export async function handleMcp(env: Env, request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new HttpError(403, "Origin refused.");
  const principal = await tokenFromRequest(env, request);
  if (request.method !== "POST")
    return json(405, { error: "Method not allowed." }, { allow: "POST" });

  const body = await readJson(request, 64 * 1024);
  const server = new Server(
    { name: "nitro-cloud", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  const allowed = managementOperations.filter(
    (name) =>
      hasScope(principal, management[name].scope) &&
      (name !== "projects_create" || !principal.projectId),
  );
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: allowed.map((name) => ({
      name,
      description: management[name].description,
      inputSchema: z.toJSONSchema(toolInput(name)) as { type: "object" },
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const name = allowed.find((entry) => entry === params.name);
    if (!name) return toolError("Tool unavailable for this token.");
    const input = toolInput(name).safeParse(params.arguments ?? {});
    if (!input.success) return toolError("Invalid tool inputs.");
    try {
      const result = await runManagement({ env, principal }, name, input.data);
      return { content: [{ type: "text", text: safeOutput(result, env) }] };
    } catch (error) {
      return toolError(error instanceof HttpError ? error.message : "Internal error.");
    }
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  try {
    const response = await transport.handleRequest(request, { parsedBody: body });
    const headers = new Headers(response.headers);
    headers.set("cache-control", "no-store");
    return new Response(response.body, { status: response.status, headers });
  } finally {
    await server.close();
  }
}

function toolInput(name: ManagementOperation) {
  return name === "tokens_create"
    ? management.tokens_create.input.required({ tokenHash: true })
    : management[name].input;
}

function toolError(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

function safeOutput(result: unknown, env: Env): string {
  const secrets = [env.OTA_ADMIN_TOKEN, env.GITHUB_CLIENT_SECRET, env.INSTALL_HASH_SALT].filter(
    Boolean,
  ) as string[];
  return JSON.stringify(result, (_key, value: unknown) => {
    if (typeof value !== "string") return value;
    let text = value.replace(/nct_[0-9a-z]{40}/g, "[redacted]");
    for (const secret of secrets) text = text.replaceAll(secret, "[redacted]");
    return text;
  });
}
