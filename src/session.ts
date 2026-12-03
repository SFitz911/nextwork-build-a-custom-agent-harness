// Secret mission: persistent sessions. Each session's message history is saved as JSON under .agent/sessions/.
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Message } from "./types.ts";

export class SessionStore {
  dir: string;
  constructor(root: string) { this.dir = path.join(root, ".agent", "sessions"); }
  file(id: string) { if (!/^[\w-]+$/.test(id)) throw new Error("bad session id"); return path.join(this.dir, `${id}.json`); }
  async load(id: string): Promise<Message[]> { try { return JSON.parse(await fs.readFile(this.file(id), "utf8")); } catch { return []; } }
  async save(id: string, h: Message[]) { await fs.mkdir(this.dir, { recursive: true }); await fs.writeFile(this.file(id), JSON.stringify(h, null, 2)); }
  async list() { try { return (await fs.readdir(this.dir)).map((f) => f.replace(/\.json$/, "")); } catch { return []; } }
}
