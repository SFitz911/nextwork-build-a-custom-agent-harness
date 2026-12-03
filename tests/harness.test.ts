import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runAgent } from "../src/agent.ts";
import { ScriptedModel } from "../src/model.ts";
import { SessionStore } from "../src/session.ts";
import { makeTools, resolveInside } from "../src/tools.ts";

async function ws() {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "harness-"));
  await fs.writeFile(path.join(d, "notes.md"), "TODO: fix login\nhello\n");
  return d;
}
const call = (name: string, args: Record<string, unknown>) => ({ content: "", toolCalls: [{ id: name, name, args }] });

test("read-only tools run without approval and results reach the model", async () => {
  const d = await ws(); let asked = 0;
  const m = new ScriptedModel([call("search", { query: "TODO" }), { content: "Found the TODO in notes.md", toolCalls: [] }]);
  const out = await runAgent(m, makeTools(d), async () => { asked++; return true; }, [], "find todos");
  assert.equal(asked, 0); assert.match(out, /notes.md/);
  assert.match(m.seen[1].at(-1)!.content, /notes.md:1: TODO: fix login/);
});

test("consequential tools are gated: denial leaves the file untouched", async () => {
  const d = await ws();
  const m = new ScriptedModel([call("delete_file", { path: "notes.md" }), { content: "ok, not deleted", toolCalls: [] }]);
  await runAgent(m, makeTools(d), async () => false, [], "delete notes");
  await fs.access(path.join(d, "notes.md"));
  assert.match(m.seen[1].at(-1)!.content, /denied/);
});

test("approved edit requires exactly one match", async () => {
  const d = await ws(); const t = makeTools(d).find((x) => x.name === "edit_file")!;
  assert.equal((await t.run({ path: "notes.md", old_text: "l", new_text: "L" })).ok, false);   // ambiguous
  assert.equal((await t.run({ path: "notes.md", old_text: "hello", new_text: "bye" })).ok, true);
  assert.match(await fs.readFile(path.join(d, "notes.md"), "utf8"), /bye/);
});

test("workspace boundary and protected paths", async () => {
  const d = await ws();
  assert.throws(() => resolveInside(d, "../etc/passwd"));
  const w = makeTools(d).find((x) => x.name === "write_file")!;
  await assert.rejects(w.run({ path: ".git/config", content: "x" }), /protected/);
});

test("tool errors are returned to the model instead of crashing", async () => {
  const d = await ws();
  const m = new ScriptedModel([call("read_file", { path: "missing.txt" }), { content: "file does not exist", toolCalls: [] }]);
  assert.equal(await runAgent(m, makeTools(d), async () => true, [], "read it"), "file does not exist");
  assert.match(m.seen[1].at(-1)!.content, /^error: ENOENT/);
});

test("sessions persist across runs", async () => {
  const d = await ws(); const s = new SessionStore(d);
  const h = await s.load("demo");
  await runAgent(new ScriptedModel([{ content: "hi", toolCalls: [] }]), [], async () => true, h, "remember me");
  await s.save("demo", h);
  const again = await s.load("demo");
  assert.equal(again.length, 3); assert.equal(again[1].content, "remember me");
  assert.deepEqual(await s.list(), ["demo"]);
});
