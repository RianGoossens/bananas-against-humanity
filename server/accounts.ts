// Players are remembered between games in data/accounts.json, avatars in data/avatars.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Game, Player } from "./game.ts";
import { DATA, pathOf } from "./store.ts";

export type Account = Pick<Player, "id" | "token" | "name" | "avatar"> & { lastSeen: string };

const FILE = join(DATA, "accounts.json");
export const avatarPath = (id: string, version: number) => join(DATA, "avatars", `${id}-${version}.jpg`);

export const accounts: Account[] = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : fromOldGames();

function save() {
  mkdirSync(DATA, { recursive: true });
  writeFileSync(`${FILE}.tmp`, JSON.stringify(accounts, null, 1));
  renameSync(`${FILE}.tmp`, FILE);
}

export function remember({ id, token, name, avatar }: Player) {
  const account = { id, token, name, avatar, lastSeen: new Date().toISOString() };
  const i = accounts.findIndex((a) => a.id === id);
  if (i < 0) accounts.push(account);
  else accounts[i] = account;
  save();
}

/** Games from before accounts existed: collect their players once. */
function fromOldGames(): Account[] {
  const root = join(DATA, "games");
  const found: Account[] = [];
  if (!existsSync(root)) return found;
  mkdirSync(join(DATA, "avatars"), { recursive: true });
  for (const gameId of readdirSync(root).sort().reverse()) {
    try {
      const game: Game = JSON.parse(readFileSync(pathOf(gameId, "game.json"), "utf8"));
      for (const { id, token, name, avatar } of game.players) {
        if (found.some((a) => a.id === id || a.name.toLowerCase() === name.toLowerCase())) continue;
        const old = pathOf(gameId, `avatars/${id}-${avatar}.jpg`);
        const has = avatar > 0 && existsSync(old);
        if (has) copyFileSync(old, avatarPath(id, avatar));
        found.push({ id, token, name, avatar: has ? avatar : 0, lastSeen: gameId });
      }
    } catch {
      // unreadable or empty game folder
    }
  }
  return found;
}
