/**
 * Anthropic Messages API tool adapter for OmniMCP.
 */

import type { ToolDescriptor } from "@omnimcp/core";

export interface AnthropicTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export class AnthropicProvider {
  name = "anthropic";

  adaptTools(tools: ToolDescriptor[]): AnthropicTool[] {
    return tools.map((t) => ({
      name: t.name,
      description: t.description || t.name,
      input_schema: t.inputSchema ?? {
        type: "object",
        properties: {},
      },
    }));
  }

  /**
   * Handle a tool_use block from Claude and return tool_result content.
   */
  async handleToolUse(
    block: { id: string; name: string; input: Record<string, unknown> },
    execute: (name: string, args: Record<string, unknown>) => Promise<unknown>,
  ): Promise<{ type: "tool_result"; tool_use_id: string; content: string }> {
    try {
      const result = await execute(block.name, block.input ?? {});
      return {
        type: "tool_result",
        tool_use_id: block.id,
        content:
          typeof result === "string" ? result : JSON.stringify(result, null, 2),
      };
    } catch (e) {
      return {
        type: "tool_result",
        tool_use_id: block.id,
        content: `Error: ${e instanceof Error ? e.message : String(e)}`,
      };
    }
  }
}

export default AnthropicProvider;
