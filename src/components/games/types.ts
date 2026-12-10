import { GameId, PlayerCount } from '../../data/games';

export interface PlayerScoreEntry {
  slotId: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  colorHex: string;
  scoreLabel: string;
  numericScore: number;
  isWinner: boolean;
}

export interface MatchResult {
  headline: string;
  subline: string;
  highlights?: string[];
  winningHumanIds: Array<1 | 2 | 3 | 4>;
  entries: PlayerScoreEntry[];
}

export interface ActiveGameProps {
  gameId: GameId;
  playerCount: PlayerCount;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onExitLobby: () => void;
  onSurpriseNextGame: () => void;
  onMatchComplete: (result: MatchResult) => void;
}
