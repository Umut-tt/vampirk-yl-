export type NarratorCue =
  | "roleReveal"
  | "night"
  | "day"
  | "daySaved"
  | "dayQuiet"
  | "voting"
  | "hunterChoice"
  | "gameOver";

export const NARRATOR_ASSETS: Record<NarratorCue, readonly string[]> = {
  roleReveal: ["/audio/narrator/role-reveal-01.mp3", "/audio/narrator/role-reveal-02.mp3"],
  night: ["/audio/narrator/night-01.mp3", "/audio/narrator/night-02.mp3"],
  day: ["/audio/narrator/day-01.mp3", "/audio/narrator/day-02.mp3"],
  daySaved: ["/audio/narrator/day-saved-01.mp3", "/audio/narrator/day-saved-02.mp3"],
  dayQuiet: ["/audio/narrator/day-quiet-01.mp3", "/audio/narrator/day-quiet-02.mp3"],
  voting: ["/audio/narrator/voting-01.mp3", "/audio/narrator/voting-02.mp3"],
  hunterChoice: ["/audio/narrator/hunter-choice-01.mp3", "/audio/narrator/hunter-choice-02.mp3"],
  gameOver: ["/audio/narrator/game-over-01.mp3", "/audio/narrator/game-over-02.mp3"],
};
