/**
 * Generic OpenAI-compatible function-calling adapter.
 */

import type { ToolDescriptor } from "@omnimcp/core";

export interface ChatCompletionTool {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export class GenericProvider {
  name = "generic";

  adaptTools(tools: ToolDescriptor[]): ChatCompletionTool[] {
    return tools.map((t) => ({
      type: "function" as const,
      function: {
        name: t.name,
        description: t.description || t.name,
        parameters: t.inputSchema ?? {
          type: "object",
          properties: {},
          additionalProperties: true,
        },
      },
    }));
  }

  parseToolCalls(
    message: {
      tool_calls?: Array<{
        id: string;
        function: { name: string; arguments: string };
      }>;
    },
  ): Array<{ id: string; name: string; args: Record<string, unknown> }> {
    return (message.tool_calls ?? []).map((c) => {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(c.function.arguments || "{}") as Record<
          string,
          unknown
        >;
      } catch {
        args = {};
      }
      return { id: c.id, name: c.function.name, args };
    });
  }
}

export default GenericProvider;
