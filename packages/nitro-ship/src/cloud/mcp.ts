import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ErrorCode,
} from "@modelcontextprotocol/sdk/types.js";

export async function proxyMcp(
  url: URL,
  token: string,
  fetchImpl: (input: string | URL | Request, init?: RequestInit) => Promise<Response>,
): Promise<void> {
  const client = new Client({ name: "nitro-ship", version: "1.0.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
        fetch: fetchImpl,
      }),
    );
  } catch {
    await client.close();
    throw new Error("Could not connect to Nitro Cloud MCP. Check the URL and credential.");
  }

  const server = new Server(
    { name: "nitro-cloud", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async (request, { signal }) => {
    try {
      return await client.listTools(request.params, { signal });
    } catch {
      throw new McpError(ErrorCode.InternalError, "Could not list Nitro Cloud tools.");
    }
  });
  server.setRequestHandler(CallToolRequestSchema, async (request, { signal }) => {
    try {
      return await client.callTool(request.params, undefined, { signal });
    } catch {
      throw new McpError(ErrorCode.InternalError, "Could not call the Nitro Cloud tool.");
    }
  });
  server.onclose = () => {
    void client.close();
  };
  await server.connect(new StdioServerTransport());
}
