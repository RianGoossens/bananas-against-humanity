// Games on disk. Layout is documented in .claude/skills/debug-game/SKILL.md.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Game } from "./game.ts";

export const DATA = process.env.DATA_DIR ?? join(import.meta.dir, "..", "data");
const ROOT = join(DATA, "games");
const RESTORE_WITHIN_MS = 12 * 60 * 60 * 1000;

export const pathOf = (gameId: string, file: string) => join(ROOT, gameId, file);

export function newGameId() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${crypto.randomUUID().slice(0, 4)}`;
}

export function saveFile(gameId: string, file: string, data: Uint8Array | string) {
  const path = pathOf(gameId, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

export function saveGame(game: Game) {
  saveFile(game.id, "game.json.tmp", JSON.stringify(game, null, 1));
  renameSync(pathOf(game.id, "game.json.tmp"), pathOf(game.id, "game.json"));
}

export function logEvent(game: Game, type: string, data: Record<string, unknown> = {}) {
  mkdirSync(join(ROOT, game.id), { recursive: true });
  appendFileSync(
    pathOf(game.id, "events.jsonl"),
    JSON.stringify({ t: new Date().toISOString(), type, phase: game.phase, turn: game.turns.length, ...data }) + "\n",
  );
}

/** The most recent game, if it was played in the last hours. */
export function loadLatest(): Game | null {
  if (!existsSync(ROOT)) return null;
  for (const id of readdirSync(ROOT).sort().reverse()) {
    const file = pathOf(id, "game.json");
    if (!existsSync(file)) continue;
    if (Date.now() - statSync(file).mtimeMs > RESTORE_WITHIN_MS) return null;
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
      console.error(`Could not read ${file}, trying an older game`, e);
    }
  }
  return null;
}
