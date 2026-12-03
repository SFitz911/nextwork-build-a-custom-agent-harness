// Live demo against a real local model through the OpenAI-compatible endpoint (Ollama). Approvals scripted: allow writes, deny deletes.
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runAgent } from "../src/agent.ts";
import { OpenAICompatibleModel } from "../src/model.ts";
import { makeTools } from "../src/tools.ts";

const d = await fs.mkdtemp(path.join(os.tmpdir(), "harness-live-"));
await fs.writeFile(path.join(d, "app.py"), "def add(a, b):\n    return a - b  # BUG\n");
const model = new OpenAICompatibleModel(process.env.MODEL_BASE_URL ?? "http://127.0.0.1:11434/v1", process.env.MODEL ?? "qwen2.5:1.5b");
const approvals: string[] = [];
const out = await runAgent(model, makeTools(d), async (c) => { approvals.push(c.name); return c.name !== "delete_file"; }, [],
  "Read app.py. The add function has a bug: it subtracts. Use edit_file to change 'return a - b' to 'return a + b'. Then reply with a one-line summary.",
  { log: (l) => console.log(l), maxSteps: 6 });
console.log("FINAL:", out);
console.log("approval requests:", approvals);
console.log("app.py now:\n" + await fs.readFile(path.join(d, "app.py"), "utf8"));
