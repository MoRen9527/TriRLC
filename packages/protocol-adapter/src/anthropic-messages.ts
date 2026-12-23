// ── Anthropic wire → internal Message/ToolDefinition conversion（DEM-055 A2 拆包·
// 原体自 TriRLC src/server/app.ts:5463-5490/5791-5884 逐字迁·零行为变更）──
// 类型真源=trimodel（app.ts:41 同形直引·agent-core 不 re-export）。
import type { Message, ToolDefinition } from 'trimodel';

export interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicContentBlock[];
}

export interface AnthropicContentBlock {
  type: 'text' | 'tool_use' | 'tool_result';
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: string | AnthropicContentBlock[];
  is_error?: boolean;
}

export interface AnthropicTool {
  name: string;
  description?: string;
  input_schema?: Record<string, unknown>;
}

export function convertAnthropicMessages(anthropicMessages: AnthropicMessage[]): Message[] {
  const result: Message[] = [];

  for (const msg of anthropicMessages) {
    if (typeof msg.content === 'string') {
      // Simple text message
      result.push({
        role: msg.role,
        content: msg.content,
      });
    } else if (Array.isArray(msg.content)) {
      // Content blocks — may contain text AND tool results
      const textBlocks: string[] = [];
      const toolResults: Array<{ tool_call_id: string; content: string }> = [];
      const toolUses: Array<{ id: string; name: string; input: Record<string, unknown> }> = [];

      for (const block of msg.content) {
        if (block.type === 'text' && block.text) {
          textBlocks.push(block.text);
        } else if (block.type === 'tool_use') {
          toolUses.push({
            id: block.id ?? '',
            name: block.name ?? '',
            input: block.input ?? {},
          });
        } else if (block.type === 'tool_result') {
          const resultContent = typeof block.content === 'string'
            ? block.content
            : (Array.isArray(block.content)
              ? block.content.map((c) => c.text ?? '').join('\n')
              : '');
          toolResults.push({
            tool_call_id: block.tool_use_id ?? '',
            content: resultContent,
          });
        }
      }

      // Emit assistant text + tool_use as ONE assistant message carrying tool_calls,
      // so following role:'tool' messages (from tool_result) pair by tool_call_id.
      if (msg.role === 'assistant' && toolUses.length > 0) {
        result.push({
          role: 'assistant',
          content: textBlocks.join('\n'),
          tool_calls: toolUses.map((tu) => ({
            id: tu.id,
            type: 'function' as const,
            function: { name: tu.name, arguments: JSON.stringify(tu.input) },
          })),
        });
      } else if (textBlocks.length > 0) {
        result.push({
          role: msg.role,
          content: textBlocks.join('\n'),
        });
      }

      // Emit tool results as tool messages
      for (const tr of toolResults) {
        result.push({
          role: 'tool',
          content: tr.content,
          tool_call_id: tr.tool_call_id,
        });
      }
    }
  }

  return result;
}

/**
 * Convert Anthropic tool definitions to internal ToolDefinition format.
 */
export function convertAnthropicTools(tools: AnthropicTool[]): ToolDefinition[] {
  return tools.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description ?? '',
      parameters: t.input_schema ?? { type: 'object', properties: {} },
    },
  }));
}
