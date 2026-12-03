// Minimal terminal UI: readline prompt, y/N approvals, --session for persistence.
// MODEL_BASE_URL defaults to local Ollama; set it to https://openrouter.ai/api/v1 with OPENROUTER_API_KEY to match the guide.
import readline from "node:readline/promises";
import { runAgent } from "./agent.ts";
import { OpenAICompatibleModel } from "./model.ts";
import { SessionStore } from "./session.ts";
import { makeTools } from "./tools.ts";

const args = process.argv.slice(2);
const root = process.env.WORKSPACE ?? process.cwd();
const session = args.includes("--session") ? args[args.indexOf("--session") + 1] : "default";
const once = args.includes("--once") ? args[args.indexOf("--once") + 1] : null;
const autoDeny = args.includes("--deny-all");
const model = new OpenAICompatibleModel(process.env.MODEL_BASE_URL ?? "http://127.0.0.1:11434/v1",
  process.env.MODEL ?? "qwen2.5:1.5b", process.env.OPENROUTER_API_KEY ?? "");
const store = new SessionStore(root);
const history = await store.load(session);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const approve = async (c: { name: string; args: unknown }) => {
  if (autoDeny) { console.log(`  [approval] ${c.name} denied (--deny-all)`); return false; }
  return (await rl.question(`  approve ${c.name} ${JSON.stringify(c.args)}? [y/N] `)).trim().toLowerCase() === "y";
};
const turn = async (input: string) => {
  const out = await runAgent(model, makeTools(root), approve, history, input, { log: (l) => console.log("  " + l) });
  await store.save(session, history);
  console.log(`agent> ${out}`);
};
console.log(`harness: workspace=${root} session=${session} (${history.length} saved messages)`);
if (once) await turn(once);
else for (;;) { const q = await rl.question("you> "); if (!q || q === "/exit") break; await turn(q); }
rl.close();
