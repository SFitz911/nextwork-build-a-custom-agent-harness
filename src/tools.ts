// Workspace tools. Read-only tools run freely; consequential ones are marked and gated by the runtime.
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Tool } from "./types.ts";

const SKIP = new Set([".git", "node_modules", ".agent"]);

export function resolveInside(root: string, rel: string): string {
  const abs = path.resolve(root, String(rel ?? "."));
  const r = path.resolve(root);
  if (abs !== r && !abs.startsWith(r + path.sep)) throw new Error(`path escapes workspace: ${rel}`);
  return abs;
}
function guardMutation(root: string, rel: string) {
  const abs = resolveInside(root, rel);
  for (const seg of path.relative(root, abs).split(path.sep)) if (SKIP.has(seg)) throw new Error(`refusing to modify protected path: ${rel}`);
  return abs;
}
async function walk(root: string, dir: string, out: string[], limit = 500) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (out.length >= limit || SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(root, p, out, limit); else out.push(path.relative(root, p));
  }
  return out;
}
const obj = (props: Record<string, unknown>, required: string[]) => ({ type: "object", properties: props, required });
const str = { type: "string" };

export function makeTools(root: string): Tool[] {
  return [
    { name: "list_files", description: "List files under a folder of the workspace", consequential: false,
      parameters: obj({ dir: str }, []),
      async run(a) { return { ok: true, output: (await walk(root, resolveInside(root, String(a.dir ?? ".")), [])).join("\n") || "(empty)" }; } },
    { name: "read_file", description: "Read a text file (first 20000 chars)", consequential: false,
      parameters: obj({ path: str }, ["path"]),
      async run(a) { return { ok: true, output: (await fs.readFile(resolveInside(root, String(a.path)), "utf8")).slice(0, 20000) }; } },
    { name: "search", description: "Find lines containing a string", consequential: false,
      parameters: obj({ query: str }, ["query"]),
      async run(a) {
        const hits: string[] = [];
        for (const f of await walk(root, root, [])) {
          const lines = (await fs.readFile(path.join(root, f), "utf8").catch(() => "")).split("\n");
          lines.forEach((l, i) => { if (hits.length < 50 && l.includes(String(a.query))) hits.push(`${f}:${i + 1}: ${l.trim()}`); });
        }
        return { ok: true, output: hits.join("\n") || "no matches" };
      } },
    { name: "write_file", description: "Create or overwrite a file", consequential: true,
      parameters: obj({ path: str, content: str }, ["path", "content"]),
      async run(a) { const p = guardMutation(root, String(a.path)); await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, String(a.content)); return { ok: true, output: `wrote ${a.path}` }; } },
    { name: "edit_file", description: "Replace exactly one occurrence of old_text with new_text", consequential: true,
      parameters: obj({ path: str, old_text: str, new_text: str }, ["path", "old_text", "new_text"]),
      async run(a) {
        const p = guardMutation(root, String(a.path)); const src = await fs.readFile(p, "utf8");
        const n = src.split(String(a.old_text)).length - 1;
        if (n !== 1) return { ok: false, output: `old_text must match exactly once (matched ${n} times)` };
        await fs.writeFile(p, src.replace(String(a.old_text), String(a.new_text))); return { ok: true, output: `edited ${a.path}` };
      } },
    { name: "delete_file", description: "Delete one file", consequential: true,
      parameters: obj({ path: str }, ["path"]),
      async run(a) { await fs.unlink(guardMutation(root, String(a.path))); return { ok: true, output: `deleted ${a.path}` }; } },
    { name: "run_command", description: "Run a program with arguments in the workspace (no shell)", consequential: true,
      parameters: obj({ cmd: str, args: { type: "array", items: str } }, ["cmd"]),
      run(a) {
        return new Promise((res) => execFile(String(a.cmd), (a.args as string[]) ?? [], { cwd: root, timeout: 20000, maxBuffer: 1 << 20 },
          (err, so, se) => res({ ok: !err, output: (so + se).slice(-4000) + (err ? `\nexit: ${err.message.split("\n")[0]}` : "") })));
      } },
  ];
}
