import type { GameScenario } from "./wiro";

interface GameData {
  scenario: GameScenario;
  suspectImages: Record<string, string>;
  suspectAudio: Record<string, string>;
  suspectVoices: Record<string, string>;
}

let data: GameData | null = null;

export function setGameData(d: GameData) {
  data = d;
}

export function getGameData(): GameData | null {
  return data;
}
