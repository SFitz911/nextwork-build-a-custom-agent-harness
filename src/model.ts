// OpenAI-compatible chat-completions adapter. Works with OpenRouter (the guide) or Ollama's /v1 endpoint (used here).
import type { Message, ModelAdapter, ModelReply, Tool } from "./types.ts";

export class OpenAICompatibleModel implements ModelAdapter {
  baseUrl: string; model: string; apiKey: string;
  constructor(baseUrl: string, model: string, apiKey = "") { this.baseUrl = baseUrl; this.model = model; this.apiKey = apiKey; }

  async complete(messages: Message[], tools: Tool[]): Promise<ModelReply> {
    const body = {
      model: this.model, temperature: 0,
      messages: messages.map((m) => m.role === "tool"
        ? { role: "tool", tool_call_id: m.toolCallId, content: m.content }
        : m.toolCalls?.length
          ? { role: "assistant", content: m.content, tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) }
          : { role: m.role, content: m.content }),
      tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })),
    };
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}) },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`model HTTP ${res.status}: ${await res.text()}`);
    const msg = (await res.json()).choices[0].message;
    return {
      content: msg.content ?? "",
      toolCalls: (msg.tool_calls ?? []).map((c: any, i: number) => ({
        id: c.id ?? `call_${i}`, name: c.function.name,
        args: typeof c.function.arguments === "string" ? JSON.parse(c.function.arguments || "{}") : c.function.arguments ?? {},
      })),
    };
  }
}

// Deterministic model for tests: replays a script of replies.
export class ScriptedModel implements ModelAdapter {
  replies: ModelReply[]; seen: Message[][] = [];
  constructor(replies: ModelReply[]) { this.replies = replies; }
  async complete(messages: Message[]): Promise<ModelReply> {
    this.seen.push(structuredClone(messages));
    return this.replies.shift() ?? { content: "done", toolCalls: [] };
  }
}
