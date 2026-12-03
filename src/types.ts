// Contracts shared by the runtime, model adapters and tools.
export type Role = "system" | "user" | "assistant" | "tool";
export interface ToolCall { id: string; name: string; args: Record<string, unknown>; }
export interface Message { role: Role; content: string; toolCalls?: ToolCall[]; toolCallId?: string; }
export interface ToolResult { ok: boolean; output: string; }
export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;          // JSON schema
  consequential: boolean;                         // true => needs human approval before running
  run(args: Record<string, unknown>): Promise<ToolResult>;
}
export interface ModelReply { content: string; toolCalls: ToolCall[]; }
export interface ModelAdapter { complete(messages: Message[], tools: Tool[]): Promise<ModelReply>; }
export type Approver = (call: ToolCall) => Promise<boolean>;
