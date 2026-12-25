// Announcer voice through OpenRouter text-to-speech. Fixed lines are committed in
// assets/voice; player names are made once and kept in data/voice.
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isBusy402, retryDelay } from "./openrouter.ts";
import { DATA } from "./store.ts";

interface Voice { body: object; ext: string; text: (s: string) => string }

const eleven = (voice: string) => ({
  body: { model: "elevenlabs/eleven-v4", voice, response_format: "mp3", provider: { options: { elevenlabs: { language_code: "nl" } } } },
  ext: "mp3",
  text: (s: string) => `[excited] ${s}`,
});
const gemini = (voice: string, instructions: string) => ({
  body: { model: "google/gemini-3.8-flash-tts", voice, instructions, response_format: "wav" },
  ext: "wav",
  text: (s: string) => s,
});
const FLEMISH_HOST =
  "Je bent een enthousiaste Vlaamse presentatrice van een tv-quiz op een kerstfeest. Spreek met een duidelijk Vlaams accent uit België, warm, vrolijk en energiek.";
export const VOICES = {
  man: eleven("george"),
  vrouw: eleven("jessica"),
  rustig: { body: { model: "microsoft/mai-voice-2.1", voice: "nl-NL-Sander:MAI-Voice-2.1", response_format: "mp3" }, ext: "mp3", text: (s: string) => s },
  vlaamseman: gemini("Puck", "Je bent een enthousiaste Vlaamse quizmaster op een kerstfeest. Spreek Vlaams Nederlands, vrolijk en energiek."),
  vlaamsevrouw: gemini("Aoede", FLEMISH_HOST),
};
export type VoiceName = keyof typeof VOICES;

/** Chat messages each get a random one of these. */
const CHAT_VOICES = [
  ["Aoede", "een vrolijke jonge vrouw"],
  ["Kore", "een strenge juffrouw"],
  ["Leda", "een giechelend meisje"],
  ["Gacrux", "een deftige oude tante"],
  ["Puck", "een plagerige jongen"],
  ["Charon", "een nieuwslezer die alles bloedserieus neemt"],
  ["Fenrir", "een veel te enthousiaste sportcommentator"],
  ["Algenib", "een nonkel met een schorre stem aan de toog"],
].map(([voice, who]) => gemini(voice!, `Je bent ${who} uit Vlaanderen. Lees de tekst letterlijk voor, in het Nederlands met een sterk en duidelijk Vlaams accent uit België.`));

const wanted = process.env.VOICE || "vlaamsevrouw";
export const VOICE: VoiceName = wanted in VOICES ? (wanted as VoiceName) : "vlaamsevrouw";
if (wanted !== VOICE) console.warn(`Unknown VOICE "${wanted}", using "${VOICE}". Choose from: ${Object.keys(VOICES).join(", ")}`);

export const ASSETS = join(import.meta.dir, "..", "assets", "voice");
const NAMES = join(DATA, "voice", VOICE);

export async function speak(v: Voice, text: string, file: string, tries = 6) {
  let error = "";
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...v.body, input: v.text(text) }),
        signal: AbortSignal.timeout(8_000),
      });
      if (res.ok) return void (await Bun.write(file, await res.arrayBuffer()));
      const body = await res.text();
      error = `${res.status} ${body.slice(0, 500)}`;
      if (res.status < 500 && res.status !== 429 && !isBusy402(res.status, body)) break;
      await Bun.sleep(retryDelay(res, i));
    } catch (e) {
      error = String(e);
      await Bun.sleep(1000);
    }
  }
  throw new Error(error);
}

/** What to say for a name: no emoji or symbols. */
const spoken = (name: string) => name.replace(/[^\p{L}\p{N}' -]/gu, " ").replace(/\s+/g, " ").trim();
const nameFile = (name: string) => join(NAMES, `${Bun.hash(spoken(name).toLowerCase()).toString(36)}.${VOICES[VOICE].ext}`);

export const phraseFile = (key: string) => (/^[a-zA-Z]+$/.test(key) ? join(ASSETS, VOICE, `${key}.${VOICES[VOICE].ext}`) : null);
export const nameClip = (name: string) => (spoken(name) && existsSync(nameFile(name)) ? nameFile(name) : null);

const busy = new Map<string, Promise<void>>();
/** Makes the clip for a name unless we already have it. Throws when it fails. */
export async function ensureName(name: string) {
  if (!spoken(name) || !process.env.OPENROUTER_API_KEY || nameClip(name)) return;
  const file = nameFile(name);
  if (!busy.has(file)) {
    mkdirSync(NAMES, { recursive: true });
    busy.set(file, speak(VOICES[VOICE], `${spoken(name)}!`, file).finally(() => busy.delete(file)));
  }
  await busy.get(file);
}

/** Without emoji; punctuation stays, it changes how a sentence sounds. */
const readable = (text: string) => text.replace(/[^\p{L}\p{N}\p{P}\s]/gu, " ").replace(/\s+/g, " ").trim();
/** A message of only emoji has nothing to read out. */
export const canSay = (text: string) => !!process.env.OPENROUTER_API_KEY && /[\p{L}\p{N}]/u.test(readable(text));
/** Reads a chat message with a random voice. Few tries: an old message is no fun. */
export const sayChat = (text: string, file: string) => speak(CHAT_VOICES[Math.floor(Math.random() * CHAT_VOICES.length)]!, readable(text), file, 2);

export const hasPhrases = () => existsSync(join(ASSETS, VOICE)) && readdirSync(join(ASSETS, VOICE)).length > 0;
