import React, { createContext, useContext } from 'react';
import { GameId, GameModeId } from '../../data/games';
import { RewardedPlacement, RewardedResult } from '../../services/ads';

export interface PartyRunState {
  active: boolean;
  round: number;
  totalRounds: number;
  queue: GameId[];
  points: Record<1 | 2 | 3 | 4, number>;
  completedRounds: number;
}

export interface GameModeContextValue {
  selectedMode: GameModeId;
  onlineActive: boolean;
  localSlotId: 1 | 2 | 3 | 4;
  partyRun: PartyRunState;
  onRestartPartyRun: () => void;
  winStreaks: Record<1 | 2 | 3 | 4, number>;
  lastWinCallout: string | null;
  canClaimRewardedBonus: boolean;
  onClaimRewardedBonus: (
    placement: RewardedPlacement,
    onGranted: () => void
  ) => Promise<RewardedResult>;
}

const DEFAULT_CONTEXT: GameModeContextValue = {
  selectedMode: '2p',
  onlineActive: false,
  localSlotId: 1,
  partyRun: {
    active: false,
    round: 1,
    totalRounds: 4,
    queue: [],
    points: { 1: 0, 2: 0, 3: 0, 4: 0 },
    completedRounds: 0,
  },
  onRestartPartyRun: () => {},
  winStreaks: { 1: 0, 2: 0, 3: 0, 4: 0 },
  lastWinCallout: null,
  canClaimRewardedBonus: false,
  onClaimRewardedBonus: async (placement) => ({ status: 'unavailable', placement }),
};

const GameModeContext = createContext<GameModeContextValue>(DEFAULT_CONTEXT);

export const GameModeProvider: React.FC<{
  value: GameModeContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <GameModeContext.Provider value={value}>{children}</GameModeContext.Provider>
);

export function useGameModeContext(): GameModeContextValue {
  return useContext(GameModeContext);
}
