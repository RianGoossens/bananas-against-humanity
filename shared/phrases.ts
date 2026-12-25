/** Pre-made announcer lines. After a change run `bun run voice` to make the audio. */
export const PHRASES = {
  welcome: "Welkom,",
  start: "We gaan beginnen!",
  judge: "jij bent de jury! Kies een foto.",
  /** When the photo comes from their collection. */
  isJudge: "jij bent de jury!",
  think: "Verzin iets geks!",
  waiting: "We wachten op jou,",
  failed: "Oeps, dat lukte niet. Probeer het nog eens,",
  ready: "Alle foto's zijn klaar!",
  choose: "jij mag de winnaar kiezen!",
  winsTurn: "wint deze beurt!",
  standings: "Dit is de tussenstand!",
  leads: "staat op kop!",
  third: "Op de derde plaats,",
  second: "Op de tweede plaats,",
  won: "heeft gewonnen!",
  wonTogether: "staan samen op de eerste plaats!",
  tie: "Het is gelijkspel!",
  audience: "En de publieksprijs gaat naar,",
  and: "en",
} as const;
export type Phrase = keyof typeof PHRASES;
