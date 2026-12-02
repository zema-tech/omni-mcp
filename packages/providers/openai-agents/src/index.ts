/**
 * OpenAI Agents SDK adapter for OmniMCP.
 * Converts session tools into function tools usable with @openai/agents.
 */

import type { ToolDescriptor } from "@omnimcp/core";

/** Shape close to OpenAI function tools / Agents SDK */
export interface OpenAIAgentTool {
  type: "function";
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  /** Optional execute bound by adaptSession */
  execute?: (args: Record<string, unknown>) => Promise<unknown>;
}

export interface AdaptOptions {
  /** Prefix tool names: github__create_issue */
  namespace?: boolean;
}

export class OpenAIAgentsProvider {
  name = "openai-agents";

  adaptTools(
    tools: ToolDescriptor[],
    opts: AdaptOptions = {},
  ): OpenAIAgentTool[] {
    return tools.map((t) => {
      const name = opts.namespace ? `${t.appId}__${t.name}` : t.name;
      return {
        type: "function" as const,
        name,
        description: t.description || t.name,
        parameters: t.inputSchema ?? {
          type: "object",
          properties: {},
          additionalProperties: true,
        },
      };
    });
  }

  /**
   * Bind tools to session.execute so Agents SDK can call them directly.
   */
  adaptSession(
    tools: ToolDescriptor[],
    execute: (name: string, args: Record<string, unknown>) => Promise<unknown>,
    opts: AdaptOptions = {},
  ): OpenAIAgentTool[] {
    return this.adaptTools(tools, opts).map((t) => ({
      ...t,
      execute: async (args: Record<string, unknown>) => execute(t.name, args),
    }));
  }
}

export default OpenAIAgentsProvider;
