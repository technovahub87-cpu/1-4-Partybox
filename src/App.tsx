import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArcadeBackground } from './components/ArcadeBackground';
import { SplashScreen } from './components/SplashScreen';
import { MainScreen } from './components/MainScreen';
import { PlayerSelectScreen } from './components/PlayerSelectScreen';
import { GameLobbyScreen } from './components/GameLobbyScreen';
import { StatsModal } from './components/StatsModal';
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
import { FarkleGame } from './components/games/FarkleGame';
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
import { GameModeProvider, PartyRunState } from './components/games/modeContext';
import { MatchResult } from './components/games/types';
import {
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
  const [partyRun, setPartyRun] = useState<PartyRunState>(EMPTY_PARTY_RUN);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => soundEngine.isEnabled());
  const [statsOpen, setStatsOpen] = useState<boolean>(false);
  const [stats, setStats] = useState<HubStats>(() => loadHubStats());

  const selectedPlayers: PlayerCount = useMemo(
    () => modeToPlayerCount(selectedMode),
    [selectedMode]
  );

  useEffect(() => {
    saveHubStats(stats);
  }, [stats]);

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

  const handleStartPartyRun = useCallback(() => {
    const queue = buildPartyQueue(4);
    if (queue.length === 0) return;
    soundEngine.playSurpriseWin();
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
    setScreen('MAIN');
  }, []);

  const handleBackToPlayers = useCallback(() => {
    soundEngine.playBack();
    setPartyRun(EMPTY_PARTY_RUN);
    setScreen('PLAYER_SELECT');
  }, []);

  const handleLaunchGame = useCallback((id: GameId) => {
    soundEngine.playStartGame();
    setPartyRun(EMPTY_PARTY_RUN);
    setActiveGameId(id);
    setScreen('PLAYING');
  }, []);

  const handleExitToLobby = useCallback(() => {
    soundEngine.playBack();
    setPartyRun(EMPTY_PARTY_RUN);
    setActiveGameId(null);
    setScreen('LOBBY');
  }, []);

  const handleSurpriseNextGame = useCallback(() => {
    if (partyRun.active) {
      if (partyRun.round < partyRun.totalRounds) {
        const nextRound = partyRun.round + 1;
        const nextId = partyRun.queue[nextRound - 1];
        if (nextId) {
          soundEngine.playStartGame();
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
    const candidates = PLAYABLE_IDS.filter((id) => id !== activeGameId);
    const pool = candidates.length > 0 ? candidates : PLAYABLE_IDS;
    const nextId = pool[Math.floor(Math.random() * pool.length)];
    setActiveGameId(nextId);
    setScreen('PLAYING');
  }, [activeGameId, partyRun]);

  const handleMatchComplete = useCallback((result: MatchResult) => {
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

    if (result.winningHumanIds.length === 0) return;
    setStats((prev) => {
      const nextWins = { ...prev.wins };
      for (const pid of result.winningHumanIds) {
        nextWins[pid] = (nextWins[pid] ?? 0) + 1;
      }
      return {
        ...prev,
        wins: nextWins,
      };
    });
  }, []);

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
    setStats({ ...DEFAULT_STATS, sessionsLaunched: 1 });
  }, []);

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

  const modeContextValue = useMemo(
    () => ({
      selectedMode,
      partyRun,
      onRestartPartyRun: handleStartPartyRun,
    }),
    [selectedMode, partyRun, handleStartPartyRun]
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

    const keySuffix = partyRun.active ? `party-r${partyRun.round}-${activeGameId}` : activeGameId;

    switch (activeGameId) {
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
      case 'farkle':
        return <FarkleGame key={`fk-${keySuffix}`} {...sharedProps} />;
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
      default:
        return null;
    }
  };

  const isLightTheme = screen === 'LOBBY' || screen === 'PLAYING';

  return (
    <GameModeProvider value={modeContextValue}>
      <div
        className={`relative min-h-[100dvh] w-full overflow-x-hidden transition-colors duration-300 ${
          isLightTheme ? 'bg-[#F4F1EA] text-[#141824]' : 'bg-[#0B0B10] text-slate-100'
        }`}
      >
        <ArcadeBackground
          intense={screen === 'SPLASH' || screen === 'MAIN'}
          variant={isLightTheme ? 'light' : 'dark'}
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
          />
        )}

        {screen === 'PLAYING' && renderPlayableGame()}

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
