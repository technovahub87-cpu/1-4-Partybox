import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArcadeBackground } from './components/ArcadeBackground';
import { SplashScreen } from './components/SplashScreen';
import { MainScreen } from './components/MainScreen';
import { PlayerSelectScreen } from './components/PlayerSelectScreen';
import { GameLobbyScreen } from './components/GameLobbyScreen';
import { StatsModal } from './components/StatsModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { GameResultOverlay } from './components/games/GameResultOverlay';
import { UltimateGamePack } from './components/games/UltimateGamePack';
import { SpinnerWarGame } from './components/games/SpinnerWarGame';
import { PaintFightGame } from './components/games/PaintFightGame';
import { TugOfWarGame } from './components/games/TugOfWarGame';
import { HappyHipposGame } from './components/games/HappyHipposGame';
import { KnifeHitGame } from './components/games/KnifeHitGame';
import { TankBattleGame } from './components/games/TankBattleGame';
import { CarRacingGame } from './components/games/CarRacingGame';
import { SnakesArenaGame } from './components/games/SnakesArenaGame';
import { AirHockeyGame } from './components/games/AirHockeyGame';
import { ArcheryGame } from './components/games/ArcheryGame';
import { SoccerPenaltyGame } from './components/games/SoccerPenaltyGame';
import { MemoryGame } from './components/games/MemoryGame';
import { FiveFruitsGame } from './components/games/FiveFruitsGame';
import { ReflexRaceGame } from './components/games/ReflexRaceGame';
import { PinballBumperClashGame } from './components/games/PinballBumperClashGame';
import { TripleGame } from './components/games/TripleGame';
import { GuessPersonGame } from './components/games/GuessPersonGame';
import { GuessAnimalGame } from './components/games/GuessAnimalGame';
import { GolfGame } from './components/games/GolfGame';
import { ThrowGame } from './components/games/ThrowGame';
import { OopsGame } from './components/games/OopsGame';
import { FindMatchGame } from './components/games/FindMatchGame';
import { CrashItGame } from './components/games/CrashItGame';
import { PizzaMemoryGame } from './components/games/PizzaMemoryGame';
import { CupPongGame } from './components/games/CupPongGame';
import { WheelieGame } from './components/games/WheelieGame';
import { AnimalStackGame } from './components/games/AnimalStackGame';
import { BasketballHoopsGame } from './components/games/BasketballHoopsGame';
import { GravityRunGame } from './components/games/GravityRunGame';
import { SeaBattleGame } from './components/games/SeaBattleGame';
import { DartsGame } from './components/games/DartsGame';
import { WrestleGame } from './components/games/WrestleGame';
import { BrokenTilesGame } from './components/games/BrokenTilesGame';
import { LudoGame } from './components/games/LudoGame';
import { PoolGame } from './components/games/PoolGame';
import { TicTacToeGame } from './components/games/TicTacToeGame';
import { TrafficJamGame } from './components/games/TrafficJamGame';
import { DotsAndBoxesGame } from './components/games/DotsAndBoxesGame';
import { HotPotatoGame } from './components/games/HotPotatoGame';
import { FruitDuelGame } from './components/games/FruitDuelGame';
import { WhackAMoleGame } from './components/games/WhackAMoleGame';
import { MiniGolfGame } from './components/games/MiniGolfGame';
import { StarCatcherGame } from './components/games/StarCatcherGame';
import { FrogsFightGame } from './components/games/FrogsFightGame';
import { ChessGame } from './components/games/ChessGame';
import { MoneyGrabberGame } from './components/games/MoneyGrabberGame';
import { LaserMirrorDuelGame } from './components/games/LaserMirrorDuelGame';
import { ExplosiveFestivalGame } from './components/games/ExplosiveFestivalGame';
import { PiranhaRushGame } from './components/games/PiranhaRushGame';
import { FrozenBeaksGame } from './components/games/FrozenBeaksGame';
import { YazyGame } from './components/games/YazyGame';
import { LightFingersGame } from './components/games/LightFingersGame';
import { HappyBirdsGame } from './components/games/HappyBirdsGame';
import { RatRaceGame } from './components/games/RatRaceGame';
import { MathQuizGame } from './components/games/MathQuizGame';
import { LavaSurfersGame } from './components/games/LavaSurfersGame';
import { GhostBustersDashGame } from './components/games/GhostBustersDashGame';
import { SkyGlidersGame } from './components/games/SkyGlidersGame';
import { GemMinerRushGame } from './components/games/GemMinerRushGame';
import { MeteorShieldGame } from './components/games/MeteorShieldGame';
import { GameModeProvider, PartyRunState } from './components/games/modeContext';
import { MatchResult } from './components/games/types';
import {
  DEFAULT_LOBBY_SCORES,
  DEFAULT_STATS,
  GAMES_CATALOG,
  GameId,
  GameModeId,
  HubStats,
  PlayerCount,
  loadHubStats,
  saveHubStats,
} from './data/games';
import { soundEngine } from './utils/sound';
import { adController, RewardedPlacement, RewardedResult } from './services/ads';
import { multiplayerService, useOnlineRoomState } from './services/multiplayer';

type AppScreen = 'SPLASH' | 'MAIN' | 'PLAYER_SELECT' | 'LOBBY' | 'PLAYING';

const PLAYABLE_IDS = GAMES_CATALOG.filter((g) => g.status === 'playable').map((g) => g.id);

const EMPTY_PARTY_RUN: PartyRunState = {
  active: false,
  round: 1,
  totalRounds: 4,
  queue: [],
  points: { 1: 0, 2: 0, 3: 0, 4: 0 },
  completedRounds: 0,
};

function modeToPlayerCount(mode: GameModeId): PlayerCount {
  switch (mode) {
    case '1p':
      return 1;
    case '2p':
      return 2;
    case '3p':
      return 3;
    case '4p':
    case '2v2':
    case 'party':
    default:
      return 4;
  }
}

function buildPartyQueue(total = 4): GameId[] {
  const pool = [...PLAYABLE_IDS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(total, pool.length));
}

export function App() {
  const [screen, setScreen] = useState<AppScreen>('SPLASH');
  const [selectedMode, setSelectedMode] = useState<GameModeId>('2p');
  const [activeGameId, setActiveGameId] = useState<GameId | null>(null);
  const [rematchSeq, setRematchSeq] = useState(0);
  const [remoteMatchResult, setRemoteMatchResult] = useState<MatchResult | null>(null);
  const [partyRun, setPartyRun] = useState<PartyRunState>(EMPTY_PARTY_RUN);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => soundEngine.isEnabled());
  const [statsOpen, setStatsOpen] = useState<boolean>(false);
  const [stats, setStats] = useState<HubStats>(() => loadHubStats());
  const [winStreaks, setWinStreaks] = useState<Record<1 | 2 | 3 | 4, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
  });
  const [lastWinCallout, setLastWinCallout] = useState<string | null>(null);
  const onlineRoom = useOnlineRoomState();

  const selectedPlayers: PlayerCount = useMemo(() => {
    const requestedCount = onlineRoom.active
      ? multiplayerService.getEffectivePlayerCount()
      : modeToPlayerCount(selectedMode);
    const activeGame = activeGameId
      ? GAMES_CATALOG.find((game) => game.id === activeGameId)
      : undefined;
    return Math.min(requestedCount, activeGame?.maxPlayers ?? requestedCount) as PlayerCount;
  }, [activeGameId, onlineRoom, selectedMode]);

  useEffect(() => {
    saveHubStats(stats);
  }, [stats]);

  // Policy-friendly banner lifecycle: only show on MAIN / PLAYER_SELECT / LOBBY when no modal covers UI
  useEffect(() => {
    if (
      !statsOpen &&
      (screen === 'MAIN' || screen === 'PLAYER_SELECT' || screen === 'LOBBY')
    ) {
      adController.setBannerPlacement(screen, true);
    } else {
      adController.hideBanner();
    }
  }, [screen, statsOpen]);

  // Attach global remote input relay during active online gameplay
  useEffect(() => {
    if (screen !== 'PLAYING' || !onlineRoom.active) return;
    return multiplayerService.attachGameplayInputBridge();
  }, [screen, onlineRoom.active]);


  const handleToggleSound = useCallback(() => {
    const next = soundEngine.toggle();
    setSoundEnabled(next);
  }, []);

  const handleSplashComplete = useCallback(() => {
    setScreen('MAIN');
  }, []);

  const handlePlay = useCallback(() => {
    soundEngine.playStartGame();
    setScreen('PLAYER_SELECT');
  }, []);

  const handleSelectMode = useCallback((mode: GameModeId) => {
    const count = modeToPlayerCount(mode);
    soundEngine.playSelectPlayer(count);
    setSelectedMode(mode);
    setStats((prev) => {
      if (prev.selectedModesUsed.includes(count)) return prev;
      return {
        ...prev,
        selectedModesUsed: [...prev.selectedModesUsed, count],
      };
    });
  }, []);

  const handleEnterLobby = useCallback(() => {
    soundEngine.playStartGame();
    setPartyRun(EMPTY_PARTY_RUN);
    setScreen('LOBBY');
  }, []);

  const handleEnterOnlineLobby = useCallback((roomPlayerCount: PlayerCount) => {
    const mode: GameModeId =
      roomPlayerCount <= 2 ? '2p' : roomPlayerCount === 3 ? '3p' : '4p';
    setSelectedMode(mode);
    setPartyRun(EMPTY_PARTY_RUN);
    setActiveGameId(null);
    setScreen('LOBBY');
  }, []);

  const handleStartPartyRun = useCallback(() => {
    const queue = buildPartyQueue(4);
    if (queue.length === 0) return;
    soundEngine.playSurpriseWin();
    adController.markMatchStarted();
    setSelectedMode('party');
    setPartyRun({
      active: true,
      round: 1,
      totalRounds: queue.length,
      queue,
      points: { 1: 0, 2: 0, 3: 0, 4: 0 },
      completedRounds: 0,
    });
    setActiveGameId(queue[0]);
    setScreen('PLAYING');
  }, []);

  const handleBackToMain = useCallback(() => {
    soundEngine.playBack();
    if (onlineRoom.active) {
      multiplayerService.leaveRoom();
    }
    setScreen('MAIN');
  }, [onlineRoom.active]);

  const handleBackToPlayers = useCallback(() => {
    soundEngine.playBack();
    if (onlineRoom.active) {
      multiplayerService.leaveRoom();
    }
    setPartyRun(EMPTY_PARTY_RUN);
    setScreen('PLAYER_SELECT');
  }, [onlineRoom.active]);

  const handleLaunchGame = useCallback(
    (id: GameId) => {
      if (onlineRoom.active && !onlineRoom.isHost) {
        soundEngine.playLocked();
        return;
      }
      soundEngine.playStartGame();
      adController.markMatchStarted();
      if (onlineRoom.active) {
        multiplayerService.syncGameLaunch(id);
      }
      setPartyRun(EMPTY_PARTY_RUN);
      setActiveGameId(id);
      setScreen('PLAYING');
    },
    [onlineRoom.active, onlineRoom.isHost]
  );

  const handleExitToLobby = useCallback(() => {
    if (onlineRoom.active && !onlineRoom.isHost) {
      if (onlineRoom.status === 'error') {
        soundEngine.playBack();
        multiplayerService.leaveRoom();
        setPartyRun(EMPTY_PARTY_RUN);
        setActiveGameId(null);
        setScreen('PLAYER_SELECT');
        return;
      }
      soundEngine.playLocked();
      return;
    }
    const finishExit = () => {
      soundEngine.playBack();
      if (onlineRoom.active) {
        multiplayerService.syncExitToLobby();
      }
      setPartyRun(EMPTY_PARTY_RUN);
      setActiveGameId(null);
      setScreen('LOBBY');
    };

    if (!adController.hasNativeBridge()) {
      finishExit();
      return;
    }

    void adController
      .maybeShowPostMatchInterstitial('match_complete_exit')
      .catch(() => ({ shown: false, reason: 'error' as const }))
      .finally(finishExit);
  }, [onlineRoom.active, onlineRoom.isHost, onlineRoom.status]);

  const handleSurpriseNextGame = useCallback(() => {
    if (onlineRoom.active && !onlineRoom.isHost) {
      soundEngine.playLocked();
      return;
    }

    const advanceNext = () => {
      if (partyRun.active) {
        if (partyRun.round < partyRun.totalRounds) {
          const nextRound = partyRun.round + 1;
          const nextId = partyRun.queue[nextRound - 1];
          if (nextId) {
            if (onlineRoom.active) {
              multiplayerService.syncGameLaunch(nextId);
            }
            soundEngine.playStartGame();
            adController.markMatchStarted();
            setPartyRun((prev) => ({
              ...prev,
              round: nextRound,
            }));
            setActiveGameId(nextId);
            setScreen('PLAYING');
            return;
          }
        }
        // After Round 4, "Freeplay Random" exits Party Run into standard random play
        setPartyRun(EMPTY_PARTY_RUN);
      }

      soundEngine.playSurpriseWin();
      adController.markMatchStarted();
      const candidates = PLAYABLE_IDS.filter((id) => id !== activeGameId);
      const pool = candidates.length > 0 ? candidates : PLAYABLE_IDS;
      const nextId = pool[Math.floor(Math.random() * pool.length)];
      if (onlineRoom.active) {
        multiplayerService.syncGameLaunch(nextId);
      }
      setActiveGameId(nextId);
      setScreen('PLAYING');
    };

    if (!adController.hasNativeBridge()) {
      advanceNext();
      return;
    }

    const reason =
      partyRun.active && partyRun.round >= partyRun.totalRounds
        ? 'party_cup_complete'
        : 'match_complete_next';
    void adController
      .maybeShowPostMatchInterstitial(reason)
      .catch(() => ({ shown: false, reason: 'error' as const }))
      .finally(advanceNext);
  }, [activeGameId, onlineRoom.active, onlineRoom.isHost, partyRun]);

  const handleMatchComplete = useCallback((result: MatchResult, fromServer = false) => {
    if (onlineRoom.active && !onlineRoom.isHost && !fromServer) return;
    if (onlineRoom.active && onlineRoom.isHost && !fromServer) {
      multiplayerService.syncMatchResult(result);
    }
    adController.recordMatchCompleted();
    const winnerSlots = result.entries.filter((e) => e.isWinner).map((e) => e.slotId);
    const nonTieWinners = winnerSlots.length < result.entries.length ? winnerSlots : [];
    setWinStreaks((prev) => {
      const next: Record<1 | 2 | 3 | 4, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
      let bestStreak = 0;
      let brokenStreakOwner: number | null = null;
      ([1, 2, 3, 4] as const).forEach((id) => {
        if (nonTieWinners.includes(id)) {
          next[id] = (prev[id] ?? 0) + 1;
          if (next[id] > bestStreak) bestStreak = next[id];
        } else if ((prev[id] ?? 0) >= 2 && nonTieWinners.length > 0) {
          brokenStreakOwner = id;
        }
      });

      const sortedScores = [...result.entries].sort((a, b) => b.numericScore - a.numericScore);
      const closeMargin =
        sortedScores.length >= 2 &&
        sortedScores[0].numericScore > 0 &&
        sortedScores[0].numericScore - sortedScores[1].numericScore <= 2;

      if (bestStreak >= 2) {
        const hotWinners = nonTieWinners
          .filter((id) => next[id] >= 2)
          .map((id) => `P${id}`)
          .join(' & ');
        setLastWinCallout(`🔥 ${hotWinners || 'Winner'} on a ${bestStreak}-Win Streak!`);
        soundEngine.playStreakChime(bestStreak);
      } else if (brokenStreakOwner !== null) {
        setLastWinCallout(`⚡ Streak Breaker! P${brokenStreakOwner}'s hot streak ended!`);
      } else if (closeMargin && nonTieWinners.length > 0) {
        setLastWinCallout(`⚡ Photo Finish Clutch Win!`);
      } else {
        setLastWinCallout(null);
      }
      return next;
    });

    // Award Party Run placement points (3 / 2 / 1 / 0) once per round
    setPartyRun((prev) => {
      if (!prev.active || prev.completedRounds >= prev.round) return prev;
      const sortedEntries = [...result.entries].sort((a, b) => {
        if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
        return b.numericScore - a.numericScore;
      });
      const nextPoints = { ...prev.points };
      sortedEntries.forEach((entry, idx) => {
        const award = entry.isWinner ? 3 : Math.max(0, 3 - idx);
        nextPoints[entry.slotId] = (nextPoints[entry.slotId] ?? 0) + award;
      });
      return {
        ...prev,
        points: nextPoints,
        completedRounds: prev.round,
      };
    });

    setStats((prev) => {
      const nextWins = { ...prev.wins };
      for (const pid of result.winningHumanIds) {
        nextWins[pid] = (nextWins[pid] ?? 0) + 1;
      }

      const prevLs = prev.lobbyScores ?? DEFAULT_LOBBY_SCORES;
      const nextLs = {
        solo: { ...prevLs.solo },
        p2: { ...prevLs.p2 },
        p3: { ...prevLs.p3 },
        p4: { ...prevLs.p4 },
        team2v2: { ...prevLs.team2v2 },
      };

      const winnerEntries = result.entries.filter((e) => e.isWinner);
      if (selectedMode === '1p') {
        if (winnerEntries.some((e) => !e.isAi && e.slotId === 1)) {
          nextLs.solo.player += 1;
        }
        if (winnerEntries.some((e) => e.isAi)) {
          nextLs.solo.ai += 1;
        }
      } else if (selectedMode === '2p') {
        for (const e of winnerEntries) {
          if (e.slotId === 1 || e.slotId === 2) {
            nextLs.p2[e.slotId] += 1;
          }
        }
      } else if (selectedMode === '3p') {
        for (const e of winnerEntries) {
          if (e.slotId === 1 || e.slotId === 2 || e.slotId === 3) {
            nextLs.p3[e.slotId] += 1;
          }
        }
      } else if (selectedMode === '2v2') {
        if (winnerEntries.some((e) => e.slotId === 1 || e.slotId === 3)) {
          nextLs.team2v2.teamA += 1;
        }
        if (winnerEntries.some((e) => e.slotId === 2 || e.slotId === 4)) {
          nextLs.team2v2.teamB += 1;
        }
      } else {
        for (const e of winnerEntries) {
          nextLs.p4[e.slotId] += 1;
        }
      }

      return {
        ...prev,
        wins: nextWins,
        lobbyScores: nextLs,
      };
    });
  }, [onlineRoom.active, onlineRoom.isHost, selectedMode]);

  // Keep remote devices in the same room flow and apply the host's final match result once.
  useEffect(() => {
    return multiplayerService.subscribeEvents((ev) => {
      if (ev.type === 'room:start_lobby') {
        const count = multiplayerService.getEffectivePlayerCount();
        setSelectedMode(count === 2 ? '2p' : count === 3 ? '3p' : '4p');
        setPartyRun(EMPTY_PARTY_RUN);
        setActiveGameId(null);
        setScreen('LOBBY');
      } else if (ev.type === 'game:launch') {
        soundEngine.playStartGame();
        adController.markMatchStarted();
        setPartyRun(EMPTY_PARTY_RUN);
        setActiveGameId(ev.gameId);
        setRematchSeq(0);
        setRemoteMatchResult(null);
        setScreen('PLAYING');
      } else if (ev.type === 'game:rematch') {
        soundEngine.playStartGame();
        adController.markMatchStarted();
        setActiveGameId(ev.gameId);
        setRemoteMatchResult(null);
        setRematchSeq((n) => n + 1);
        setScreen('PLAYING');
      } else if (ev.type === 'match:complete') {
        // The host's result is authoritative. Unmount the guest's local simulation
        // immediately so it cannot keep accepting input or produce a different score.
        if (multiplayerService.getState().active && !multiplayerService.getState().isHost) {
          setRemoteMatchResult(ev.result);
        }
        handleMatchComplete(ev.result, true);
      } else if (ev.type === 'game:exit_lobby') {
        soundEngine.playBack();
        setPartyRun(EMPTY_PARTY_RUN);
        setActiveGameId(null);
        setRemoteMatchResult(null);
        setScreen('LOBBY');
      }
    });
  }, [handleMatchComplete]);

  const handleOpenStats = useCallback(() => {
    soundEngine.playTrophy();
    setStatsOpen(true);
  }, []);

  const handleInspectGame = useCallback((id: GameId) => {
    soundEngine.playLocked();
    setStats((prev) => {
      if (prev.inspectedGames.includes(id)) return prev;
      return {
        ...prev,
        inspectedGames: [...prev.inspectedGames, id],
      };
    });
  }, []);

  const handleToggleBookmark = useCallback((id: GameId) => {
    soundEngine.playClick();
    setStats((prev) => {
      const exists = prev.bookmarkedGames.includes(id);
      return {
        ...prev,
        bookmarkedGames: exists
          ? prev.bookmarkedGames.filter((item) => item !== id)
          : [...prev.bookmarkedGames, id],
      };
    });
  }, []);

  const handleResetStats = useCallback(() => {
    soundEngine.playBack();
    setStats({
      ...DEFAULT_STATS,
      wins: { 1: 0, 2: 0, 3: 0, 4: 0 },
      lobbyScores: {
        solo: { ...DEFAULT_LOBBY_SCORES.solo },
        p2: { ...DEFAULT_LOBBY_SCORES.p2 },
        p3: { ...DEFAULT_LOBBY_SCORES.p3 },
        p4: { ...DEFAULT_LOBBY_SCORES.p4 },
        team2v2: { ...DEFAULT_LOBBY_SCORES.team2v2 },
      },
      sessionsLaunched: 1,
    });
  }, []);

  const handleResetLobbyScores = useCallback(() => {
    soundEngine.playClick();
    setStats((prev) => {
      const prevLs = prev.lobbyScores ?? DEFAULT_LOBBY_SCORES;
      const nextLs = {
        solo: { ...prevLs.solo },
        p2: { ...prevLs.p2 },
        p3: { ...prevLs.p3 },
        p4: { ...prevLs.p4 },
        team2v2: { ...prevLs.team2v2 },
      };
      if (selectedMode === '1p') nextLs.solo = { player: 0, ai: 0 };
      else if (selectedMode === '2p') nextLs.p2 = { 1: 0, 2: 0 };
      else if (selectedMode === '3p') nextLs.p3 = { 1: 0, 2: 0, 3: 0 };
      else if (selectedMode === '2v2') nextLs.team2v2 = { teamA: 0, teamB: 0 };
      else nextLs.p4 = { 1: 0, 2: 0, 3: 0, 4: 0 };
      return { ...prev, lobbyScores: nextLs };
    });
  }, [selectedMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (statsOpen) {
          setStatsOpen(false);
          return;
        }
        if (screen === 'LOBBY') {
          handleBackToPlayers();
        } else if (screen === 'PLAYER_SELECT') {
          handleBackToMain();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, statsOpen, handleBackToMain, handleBackToPlayers]);

  const handleClaimRewardedBonus = useCallback(
    async (placement: RewardedPlacement, onGranted: () => void): Promise<RewardedResult> => {
      return adController.requestRewardedAd(placement, () => {
        setStats((prev) => ({
          ...prev,
          wins: {
            ...prev.wins,
            1: (prev.wins[1] ?? 0) + 1,
          },
        }));
        onGranted();
      });
    },
    []
  );

  const activeGameDefinition = activeGameId
    ? GAMES_CATALOG.find((game) => game.id === activeGameId)
    : undefined;
  const effectiveGameMode: GameModeId =
    activeGameDefinition?.maxPlayers === 2 &&
    selectedMode !== '1p' &&
    selectedMode !== 'party'
      ? '2p'
      : selectedMode;

  const modeContextValue = useMemo(
    () => ({
      selectedMode: effectiveGameMode,
      partyRun,
      onRestartPartyRun: handleStartPartyRun,
      winStreaks,
      lastWinCallout,
      canClaimRewardedBonus: adController.canShowRewarded(),
      onClaimRewardedBonus: handleClaimRewardedBonus,
    }),
    [effectiveGameMode, partyRun, handleStartPartyRun, winStreaks, lastWinCallout, handleClaimRewardedBonus]
  );

  const renderPlayableGame = () => {
    if (!activeGameId) return null;
    const sharedProps = {
      gameId: activeGameId,
      playerCount: selectedPlayers,
      soundEnabled,
      onToggleSound: handleToggleSound,
      onExitLobby: handleExitToLobby,
      onSurpriseNextGame: handleSurpriseNextGame,
      onMatchComplete: handleMatchComplete,
    };

    const keySuffix = `${partyRun.active ? `party-r${partyRun.round}-` : ''}${activeGameId}-rematch-${rematchSeq}`;

    switch (activeGameId) {
      case 'crystal-heist':
        return <UltimateGamePack key={`crystal-${keySuffix}`} {...sharedProps} />;
      case 'orbital-knockout':
        return <UltimateGamePack key={`orbital-${keySuffix}`} {...sharedProps} />;
      case 'neon-goal-rush':
        return <UltimateGamePack key={`neon-goal-${keySuffix}`} {...sharedProps} />;
      case 'lava-bridge-blitz':
        return <UltimateGamePack key={`lava-bridge-${keySuffix}`} {...sharedProps} />;
      case 'cannon-clash':
        return <UltimateGamePack key={`cannon-${keySuffix}`} {...sharedProps} />;
      case 'shadow-tag':
        return <UltimateGamePack key={`shadow-${keySuffix}`} {...sharedProps} />;
      case 'rocket-relay':
        return <UltimateGamePack key={`rocket-${keySuffix}`} {...sharedProps} />;
      case 'portal-panic':
        return <UltimateGamePack key={`portal-${keySuffix}`} {...sharedProps} />;
      case 'treasure-train':
        return <UltimateGamePack key={`treasure-${keySuffix}`} {...sharedProps} />;
      case 'skyhook-capture':
        return <UltimateGamePack key={`skyhook-${keySuffix}`} {...sharedProps} />;
      case 'spinner-war':
        return <SpinnerWarGame key={`sw-${keySuffix}`} {...sharedProps} />;
      case 'paint-fight':
        return <PaintFightGame key={`pf-${keySuffix}`} {...sharedProps} />;
      case 'tug-of-war':
        return <TugOfWarGame key={`tw-${keySuffix}`} {...sharedProps} />;
      case 'happy-hippos':
        return <HappyHipposGame key={`hh-${keySuffix}`} {...sharedProps} />;
      case 'knife-hit':
        return <KnifeHitGame key={`kh-${keySuffix}`} {...sharedProps} />;
      case 'tank-battle':
        return <TankBattleGame key={`tb-${keySuffix}`} {...sharedProps} />;
      case 'car-racing':
        return <CarRacingGame key={`cr-${keySuffix}`} {...sharedProps} />;
      case 'snakes-arena':
        return <SnakesArenaGame key={`sa-${keySuffix}`} {...sharedProps} />;
      case 'air-hockey':
        return <AirHockeyGame key={`ah-${keySuffix}`} {...sharedProps} />;
      case 'archery-targets':
        return <ArcheryGame key={`ar-${keySuffix}`} {...sharedProps} />;
      case 'soccer-penalty':
        return <SoccerPenaltyGame key={`sp-${keySuffix}`} {...sharedProps} />;
      case 'memory-match':
        return <MemoryGame key={`mm-${keySuffix}`} {...sharedProps} />;
      case '5-fruits':
        return <FiveFruitsGame key={`ff-${keySuffix}`} {...sharedProps} />;
      case 'reflex-race':
        return <ReflexRaceGame key={`rr-${keySuffix}`} {...sharedProps} />;
      case 'pinball-bumper-clash':
        return <PinballBumperClashGame key={`pbc-${keySuffix}`} {...sharedProps} />;
      case 'triple':
        return <TripleGame key={`tr-${keySuffix}`} {...sharedProps} />;
      case 'guess-the-person':
        return <GuessPersonGame key={`gp-${keySuffix}`} {...sharedProps} />;
      case 'guess-the-animal':
        return <GuessAnimalGame key={`ga-${keySuffix}`} {...sharedProps} />;
      case 'golf':
        return <GolfGame key={`gf-${keySuffix}`} {...sharedProps} />;
      case 'throw':
        return <ThrowGame key={`th-${keySuffix}`} {...sharedProps} />;
      case 'oops':
        return <OopsGame key={`op-${keySuffix}`} {...sharedProps} />;
      case 'find-match':
        return <FindMatchGame key={`fm-${keySuffix}`} {...sharedProps} />;
      case 'crash-it':
        return <CrashItGame key={`ci-${keySuffix}`} {...sharedProps} />;
      case 'pizza-memory':
        return <PizzaMemoryGame key={`pm-${keySuffix}`} {...sharedProps} />;
      case 'cup-pong':
        return <CupPongGame key={`cp-${keySuffix}`} {...sharedProps} />;
      case 'wheelie':
        return <WheelieGame key={`wh-${keySuffix}`} {...sharedProps} />;
      case 'animal-stack':
        return <AnimalStackGame key={`as-${keySuffix}`} {...sharedProps} />;
      case 'basketball-hoops':
        return <BasketballHoopsGame key={`bh-${keySuffix}`} {...sharedProps} />;
      case 'gravity-run':
        return <GravityRunGame key={`gr-${keySuffix}`} {...sharedProps} />;
      case 'sea-battle':
        return <SeaBattleGame key={`sb-${keySuffix}`} {...sharedProps} />;
      case 'darts':
        return <DartsGame key={`dt-${keySuffix}`} {...sharedProps} />;
      case 'wrestle':
        return <WrestleGame key={`wr-${keySuffix}`} {...sharedProps} />;
      case 'broken-tiles':
        return <BrokenTilesGame key={`bt-${keySuffix}`} {...sharedProps} />;
      case 'ludo':
        return <LudoGame key={`ld-${keySuffix}`} {...sharedProps} />;
      case 'pool':
        return <PoolGame key={`pl-${keySuffix}`} {...sharedProps} />;
      case 'tic-tac-toe':
        return <TicTacToeGame key={`tt-${keySuffix}`} {...sharedProps} />;
      case 'traffic-jam':
        return <TrafficJamGame key={`tj-${keySuffix}`} {...sharedProps} />;
      case 'dots-and-boxes':
        return <DotsAndBoxesGame key={`db-${keySuffix}`} {...sharedProps} />;
      case 'hot-potato':
        return <HotPotatoGame key={`hp-${keySuffix}`} {...sharedProps} />;
      case 'fruit-duel':
        return <FruitDuelGame key={`fd-${keySuffix}`} {...sharedProps} />;
      case 'whack-a-mole':
        return <WhackAMoleGame key={`wm-${keySuffix}`} {...sharedProps} />;
      case 'mini-golf':
        return <MiniGolfGame key={`mg-${keySuffix}`} {...sharedProps} />;
      case 'star-catcher':
        return <StarCatcherGame key={`sc-${keySuffix}`} {...sharedProps} />;
      case 'frogs-fight':
        return <FrogsFightGame key={`ffg-${keySuffix}`} {...sharedProps} />;
      case 'chess':
        return <ChessGame key={`ch-${keySuffix}`} {...sharedProps} />;
      case 'money-grabber':
        return <MoneyGrabberGame key={`mgr-${keySuffix}`} {...sharedProps} />;
      case 'laser-mirror-duel':
        return <LaserMirrorDuelGame key={`lmd-${keySuffix}`} {...sharedProps} />;
      case 'explosive-festival':
        return <ExplosiveFestivalGame key={`exf-${keySuffix}`} {...sharedProps} />;
      case 'piranha-rush':
        return <PiranhaRushGame key={`prr-${keySuffix}`} {...sharedProps} />;
      case 'frozen-beaks':
        return <FrozenBeaksGame key={`frb-${keySuffix}`} {...sharedProps} />;
      case 'yazy':
        return <YazyGame key={`yzy-${keySuffix}`} {...sharedProps} />;
      case 'light-fingers':
        return <LightFingersGame key={`ltf-${keySuffix}`} {...sharedProps} />;
      case 'happy-birds':
        return <HappyBirdsGame key={`hpb-${keySuffix}`} {...sharedProps} />;
      case 'rat-race':
        return <RatRaceGame key={`rtr-${keySuffix}`} {...sharedProps} />;
      case 'math-quiz':
        return <MathQuizGame key={`mtq-${keySuffix}`} {...sharedProps} />;
      case 'lava-surfers':
        return <LavaSurfersGame key={`lvs-${keySuffix}`} {...sharedProps} />;
      case 'ghost-busters-dash':
        return <GhostBustersDashGame key={`gbd-${keySuffix}`} {...sharedProps} />;
      case 'sky-gliders':
        return <SkyGlidersGame key={`skg-${keySuffix}`} {...sharedProps} />;
      case 'gem-miner-rush':
        return <GemMinerRushGame key={`gmr-${keySuffix}`} {...sharedProps} />;
      case 'meteor-shield':
        return <MeteorShieldGame key={`mts-${keySuffix}`} {...sharedProps} />;
      default:
        return null;
    }
  };

  return (
    <GameModeProvider value={modeContextValue}>
      <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-[#080B14] text-slate-100 transition-colors duration-300">
        <ArcadeBackground
          intense={screen === 'SPLASH' || screen === 'MAIN'}
          variant={
            screen === 'SPLASH'
              ? 'splash'
              : screen === 'MAIN'
                ? 'main'
                : screen === 'PLAYER_SELECT'
                  ? 'mode'
                  : screen === 'LOBBY'
                    ? 'lobby'
                    : 'dark'
          }
        />

        {screen === 'SPLASH' && <SplashScreen onComplete={handleSplashComplete} />}

        {screen === 'MAIN' && (
          <MainScreen
            soundEnabled={soundEnabled}
            stats={stats}
            onPlay={handlePlay}
            onToggleSound={handleToggleSound}
            onOpenStats={handleOpenStats}
          />
        )}

        {screen === 'PLAYER_SELECT' && (
          <PlayerSelectScreen
            selectedMode={selectedMode}
            selectedPlayers={selectedPlayers}
            soundEnabled={soundEnabled}
            stats={stats}
            onSelectMode={handleSelectMode}
            onContinue={handleEnterLobby}
            onStartPartyRun={handleStartPartyRun}
            onEnterOnlineLobby={handleEnterOnlineLobby}
            onBack={handleBackToMain}
            onToggleSound={handleToggleSound}
            onOpenStats={handleOpenStats}
          />
        )}

        {screen === 'LOBBY' && (
          <GameLobbyScreen
            selectedMode={selectedMode}
            selectedPlayers={selectedPlayers}
            soundEnabled={soundEnabled}
            stats={stats}
            onBackToPlayers={handleBackToPlayers}
            onToggleSound={handleToggleSound}
            onOpenStats={handleOpenStats}
            onLaunchGame={handleLaunchGame}
            onStartPartyRun={handleStartPartyRun}
            onInspectGame={handleInspectGame}
            onToggleBookmark={handleToggleBookmark}
            onResetLobbyScores={handleResetLobbyScores}
          />
        )}

        {screen === 'PLAYING' && (remoteMatchResult ? (
          <GameResultOverlay
            gameTitle={GAMES_CATALOG.find((game) => game.id === activeGameId)?.title ?? 'Match'}
            result={remoteMatchResult}
            showRemoteResult
            onPlayAgain={() => {}}
            onSurpriseNext={() => {}}
            onBackToLobby={handleExitToLobby}
          />
        ) : renderPlayableGame())}

        {screen !== 'PLAYING' && <OfflineIndicator />}

        {statsOpen && (
          <StatsModal
            stats={stats}
            onClose={() => {
              soundEngine.playClick();
              setStatsOpen(false);
            }}
            onResetStats={handleResetStats}
          />
        )}
      </div>
    </GameModeProvider>
  );
}

export default App;
