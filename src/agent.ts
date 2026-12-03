// The agent loop: ask the model, run requested tools (gated by approval when consequential), feed results back.
import type { Approver, Message, ModelAdapter, Tool } from "./types.ts";

export const SYSTEM_PROMPT = [
  "You are a careful coding agent working inside one workspace folder.",
  "Use tools to look before you change anything. Prefer read-only tools.",
  "Edits, deletions and commands need the user's approval; if one is denied, do not retry it — explain instead.",
  "When finished, reply with a short summary and no tool calls.",
].join("\n");

export interface RunOptions { maxSteps?: number; log?: (line: string) => void; }

export async function runAgent(model: ModelAdapter, tools: Tool[], approve: Approver, history: Message[], userInput: string, opts: RunOptions = {}) {
  const log = opts.log ?? (() => {});
  if (!history.length) history.push({ role: "system", content: SYSTEM_PROMPT });
  history.push({ role: "user", content: userInput });
  const byName = new Map(tools.map((t) => [t.name, t]));
  for (let step = 0; step < (opts.maxSteps ?? 8); step++) {
    const reply = await model.complete(history, tools);
    history.push({ role: "assistant", content: reply.content, toolCalls: reply.toolCalls });
    if (!reply.toolCalls.length) { log(`assistant: ${reply.content}`); return reply.content; }
    for (const call of reply.toolCalls) {
      const tool = byName.get(call.name);
      let output: string;
      if (!tool) output = `error: unknown tool ${call.name}`;
      else if (tool.consequential && !(await approve(call))) output = "denied: the user did not approve this action";
      else {
        try { const r = await tool.run(call.args); output = (r.ok ? "" : "error: ") + r.output; }
        catch (e) { output = `error: ${(e as Error).message}`; }   // a failing tool never crashes the loop
      }
      log(`tool ${call.name}(${JSON.stringify(call.args)}) -> ${output.slice(0, 200).replace(/\n/g, " | ")}`);
      history.push({ role: "tool", toolCallId: call.id, content: output.slice(0, 8000) });
    }
  }
  return "stopped: step limit reached";
}
