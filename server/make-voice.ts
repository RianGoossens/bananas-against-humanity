// Makes the missing announcer lines for every voice. FORCE=1 remakes all of them.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { PHRASES } from "../shared/phrases.ts";
import { ASSETS, speak, VOICES, type VoiceName } from "./voice.ts";

await Promise.all(
  (Object.keys(VOICES) as VoiceName[]).map(async (voice) => {
    for (const [key, text] of Object.entries(PHRASES)) {
      const file = join(ASSETS, voice, `${key}.${VOICES[voice].ext}`);
      if (existsSync(file) && process.env.FORCE !== "1") continue;
      await speak(VOICES[voice], text, file);
      console.log(voice, key);
    }
  }),
);
