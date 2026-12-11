import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Compass, Hand, Leaf, Sparkles, Timer } from 'lucide-react';
import lionImg from '../../assets/images/wildlife_savanna_lion_1796987702359.jpg';
import penguinImg from '../../assets/images/wildlife_emperor_penguin_1796987702760.jpg';
import pandaImg from '../../assets/images/wildlife_giant_panda_1796987700936.jpg';
import foxImg from '../../assets/images/wildlife_red_fox_1796987703240.jpg';
import elephantImg from '../../assets/images/wildlife_african_elephant_1796987702543.jpg';
import owlImg from '../../assets/images/wildlife_horned_owl_1796987701979.jpg';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface WildlifeDef {
  id: string;
  name: string;
  scientific: string;
  habitat: string;
  clue: string;
  accent: string;
  imageSrc: string;
  bgGradient: string;
}

const WILDLIFE: WildlifeDef[] = [
  {
    id: 'lion',
    name: 'Savanna Lion',
    scientific: 'Panthera leo',
    habitat: 'African Grasslands',
    clue: 'Apex feline crowned with a thick golden-brown mane',
    accent: '#FACC15',
    imageSrc: lionImg,
    bgGradient: 'linear-gradient(145deg, #422006 0%, #78350F 100%)',
  },
  {
    id: 'penguin',
    name: 'Emperor Penguin',
    scientific: 'Aptenodytes forsteri',
    habitat: 'Antarctic Sea Ice',
    clue: 'Sleek polar swimmer with golden-amber throat plumage',
    accent: '#38BDF8',
    imageSrc: penguinImg,
    bgGradient: 'linear-gradient(145deg, #082F49 0%, #0E7490 100%)',
  },
  {
    id: 'panda',
    name: 'Giant Panda',
    scientific: 'Ailuropoda melanoleuca',
    habitat: 'Misty Bamboo Forest',
    clue: 'Thick black-and-cream mountain bear gripping bamboo stalks',
    accent: '#4ADE80',
    imageSrc: pandaImg,
    bgGradient: 'linear-gradient(145deg, #052E16 0%, #166534 100%)',
  },
  {
    id: 'fox',
    name: 'Red Fox',
    scientific: 'Vulpes vulpes',
    habitat: 'Autumn Woodlands',
    clue: 'Sharp-eyed russet hunter with white chest & dark ear tips',
    accent: '#FB923C',
    imageSrc: foxImg,
    bgGradient: 'linear-gradient(145deg, #431407 0%, #9A3412 100%)',
  },
  {
    id: 'elephant',
    name: 'African Elephant',
    scientific: 'Loxodonta africana',
    habitat: 'Savanna Riverbank',
    clue: 'Towering giant with curved ivory tusks & sweeping ears',
    accent: '#C084FC',
    imageSrc: elephantImg,
    bgGradient: 'linear-gradient(145deg, #1E1B4B 0%, #4338CA 100%)',
  },
  {
    id: 'owl',
    name: 'Great Horned Owl',
    scientific: 'Bubo virginianus',
    habitat: 'Twilight Pine Canopy',
    clue: 'Silent nocturnal raptor with piercing amber eyes & ear tufts',
    accent: '#FBBF24',
    imageSrc: owlImg,
    bgGradient: 'linear-gradient(145deg, #271A0C 0%, #573B1A 100%)',
  },
];

const RealisticWildlifePhoto: React.FC<{ animal: WildlifeDef; className?: string }> = ({
  animal,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div
        style={{ background: animal.bgGradient }}
        className={`flex h-full w-full flex-col items-center justify-center p-2 text-center ${className}`}
      >
        <Camera className="h-7 w-7 text-amber-300/85" aria-hidden="true" />
        <span className="mt-1 font-display text-xs font-extrabold text-white">{animal.name}</span>
      </div>
    );
  }

  return (
    <img
      src={animal.imageSrc}
      alt={animal.name}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`h-full w-full object-cover select-none ${className}`}
      draggable={false}
    />
  );
};

interface SafariPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  metallicGradient: string;
  metallicRim: string;
  score: number;
  lockedOut: boolean;
}

const TOTAL_ROUNDS = 6;
const TILE_COUNT = 9;

export const GuessAnimalGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const [matchSeed, setMatchSeed] = useState(0);
  const [roundNum, setRoundNum] = useState(1);
  const [players, setPlayers] = useState<SafariPlayer[]>([]);
  const [choices, setChoices] = useState<WildlifeDef[]>([]);
  const [secret, setSecret] = useState<WildlifeDef>(WILDLIFE[0]);
  const [peeledTiles, setPeeledTiles] = useState<number[]>([]);
  const [buzzedId, setBuzzedId] = useState<1 | 2 | 3 | 4 | null>(null);
  const [roundRevealed, setRoundRevealed] = useState(false);
  const [roundTimer, setRoundTimer] = useState(12);
  const [statusLine, setStatusLine] = useState('Spot the hidden wildlife as the shutter opens!');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPad, setPressedPad] = useState<number | null>(null);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;
  const playersRef = useRef(players);
  playersRef.current = players;
  const pendingTimeoutsRef = useRef<Set<number>>(new Set());

  const scheduleSafeTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      pendingTimeoutsRef.current.delete(id);
      fn();
    }, ms);
    pendingTimeoutsRef.current.add(id);
  }, []);

  const clearAllTimeouts = useCallback(() => {
    pendingTimeoutsRef.current.forEach((id) => window.clearTimeout(id));
    pendingTimeoutsRef.current.clear();
  }, []);

  useEffect(() => () => clearAllTimeouts(), [clearAllTimeouts]);

  const setupRound = useCallback((nextRound: number, roster: SafariPlayer[], usedIds?: string[]) => {
    const remainingPool = usedIds
      ? WILDLIFE.filter((w) => !usedIds.includes(w.id))
      : WILDLIFE;
    const targetPool = remainingPool.length > 0 ? remainingPool : WILDLIFE;
    const target = targetPool[Math.floor(Math.random() * targetPool.length)];
    const decoys = WILDLIFE.filter((w) => w.id !== target.id)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
    const four = [target, ...decoys].sort(() => Math.random() - 0.5);
    const firstTile = Math.floor(Math.random() * TILE_COUNT);

    setRoundNum(nextRound);
    setChoices(four);
    setSecret(target);
    setPeeledTiles([firstTile]);
    setBuzzedId(null);
    setRoundRevealed(false);
    setRoundTimer(12);
    setPlayers(roster.map((p) => ({ ...p, lockedOut: false })));
    setStatusLine(`Field Log #${nextRound}/${TOTAL_ROUNDS} · Habitat: ${target.habitat}`);
    soundEngine.playClueReveal();
  }, []);

  const usedSecretsRef = useRef<string[]>([]);

  useEffect(() => {
    clearAllTimeouts();
    usedSecretsRef.current = [];
    const total = playerCount === 1 ? 2 : playerCount;
    const roster: SafariPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        metallicGradient: slot.metallicGradient,
        metallicRim: slot.metallicRim,
        score: 0,
        lockedOut: false,
      };
    });
    setResult(null);
    setupRound(1, roster, usedSecretsRef.current);
  }, [clearAllTimeouts, matchSeed, playerCount, setupRound]);

  useEffect(() => {
    if (!usedSecretsRef.current.includes(secret.id)) {
      usedSecretsRef.current.push(secret.id);
    }
  }, [secret.id]);

  const concludeMatch = useCallback(
    (finalPlayers: SafariPlayer[]) => {
      const top = Math.max(...finalPlayers.map((p) => p.score));
      const winners = finalPlayers.filter((p) => p.score === top);
      let headline =
        winners.length === 1
          ? `${winners[0].name} Wins Safari Hunt!`
          : 'Safari Ranger Draw!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: SafariPlayer) => p.score === top;

      if (selectedMode === '2v2') {
        const teamA = finalPlayers
          .filter((p) => p.id === 1 || p.id === 3)
          .reduce((s, p) => s + p.score, 0);
        const teamB = finalPlayers
          .filter((p) => p.id === 2 || p.id === 4)
          .reduce((s, p) => s + p.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (p) => p.id === 1 || p.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (p) => p.id === 2 || p.id === 4;
        } else {
          headline = `2v2 Safari Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const matchResult: MatchResult = {
        headline,
        subline: `${TOTAL_ROUNDS} Wildlife Expedition rounds complete.`,
        winningHumanIds,
        entries: finalPlayers.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} PTS`,
          numericScore: p.score,
          isWinner: isTeamWinner(p),
        })),
      };
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    },
    [onMatchComplete, selectedMode]
  );

  // Round countdown timer (12s)
  useEffect(() => {
    if (result || isPaused || roundRevealed) return;
    const interval = window.setInterval(() => {
      setRoundTimer((prev) => {
        if (prev <= 1) {
          setRoundRevealed(true);
          setBuzzedId(null);
          setStatusLine(`Time's up! Sighted: ${secret.name}!`);
          soundEngine.playBuzzWrong();
          scheduleSafeTimeout(() => {
            if (roundNum >= TOTAL_ROUNDS) concludeMatch(playersRef.current);
            else setupRound(roundNum + 1, playersRef.current, usedSecretsRef.current);
          }, 1450);
          return 0;
        }
        if (prev <= 4) soundEngine.playCountdownTick(false);
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [concludeMatch, isPaused, result, roundNum, roundRevealed, scheduleSafeTimeout, secret.name, setupRound]);

  // Progressive foliage shutter peel every 1.05s
  useEffect(() => {
    if (result || isPaused || roundRevealed || buzzedId !== null) return;
    if (peeledTiles.length >= TILE_COUNT) return;

    const t = window.setTimeout(() => {
      const remaining = Array.from({ length: TILE_COUNT }, (_, i) => i).filter(
        (i) => !peeledTiles.includes(i)
      );
      if (remaining.length > 0) {
        const pick = remaining[Math.floor(Math.random() * remaining.length)];
        setPeeledTiles((prev) => [...prev, pick]);
        soundEngine.playClueReveal();
      }
    }, 1050);
    return () => window.clearTimeout(t);
  }, [buzzedId, isPaused, peeledTiles, result, roundRevealed]);

  // Smart 1P AI Challenger
  useEffect(() => {
    if (playerCount !== 1 || result || isPaused || roundRevealed || buzzedId !== null) return;
    const ai = players.find((p) => p.isAi);
    if (!ai || ai.lockedOut || peeledTiles.length < 4) return;

    const t = window.setTimeout(() => {
      if (isPausedRef.current || resultRef.current || roundRevealed) return;
      const aiRight = Math.random() < (peeledTiles.length >= 7 ? 0.85 : 0.65);
      const pts = peeledTiles.length <= 3 ? 4 : peeledTiles.length <= 6 ? 3 : 2;
      if (aiRight) {
        soundEngine.playBuzzWrong();
        const nextPlayers = playersRef.current.map((p) =>
          p.id === ai.id ? { ...p, score: p.score + pts } : p
        );
        setPlayers(nextPlayers);
        setRoundRevealed(true);
        setStatusLine(`AI spotted ${secret.name} (+${pts})!`);
        scheduleSafeTimeout(() => {
          if (roundNum >= TOTAL_ROUNDS) concludeMatch(nextPlayers);
          else setupRound(roundNum + 1, nextPlayers, usedSecretsRef.current);
        }, 1500);
      } else {
        soundEngine.playBuzzWrong();
        setPlayers((prev) =>
          prev.map((p) => (p.id === ai.id ? { ...p, lockedOut: true } : p))
        );
        setStatusLine('AI missed the tracks! Buzz in & claim it!');
      }
    }, 1450);

    return () => window.clearTimeout(t);
  }, [
    buzzedId,
    concludeMatch,
    isPaused,
    peeledTiles.length,
    playerCount,
    players,
    result,
    roundNum,
    roundRevealed,
    scheduleSafeTimeout,
    secret.name,
    setupRound,
  ]);

  const handleBuzz = useCallback(
    (slotId: 1 | 2 | 3 | 4) => {
      if (isPausedRef.current || resultRef.current || roundRevealed || buzzedId !== null) return;
      const pl = playersRef.current.find((p) => p.id === slotId);
      if (!pl || pl.isAi || pl.lockedOut) return;
      soundEngine.playCornerPing(slotId);
      setBuzzedId(slotId);
      setStatusLine(`${pl.name} BUZZED IN! Tap the matching wildlife photo!`);
    },
    [buzzedId, roundRevealed]
  );

  const handlePickAnimal = useCallback(
    (picked: WildlifeDef) => {
      if (isPausedRef.current || resultRef.current || roundRevealed) return;
      const actorId: 1 | 2 | 3 | 4 | null = buzzedId ?? (playerCount === 1 ? 1 : null);
      if (!actorId) {
        soundEngine.playLocked();
        setStatusLine('Buzz your corner pad FIRST before choosing!');
        return;
      }

      const actor = playersRef.current.find((p) => p.id === actorId);
      if (!actor || actor.lockedOut) return;

      if (picked.id === secret.id) {
        const speedBonus = roundTimer >= 8 ? 2 : roundTimer >= 4 ? 1 : 0;
        const pts = (peeledTiles.length <= 3 ? 4 : peeledTiles.length <= 6 ? 3 : 2) + speedBonus;
        soundEngine.playBuzzCorrect();
        const nextPlayers = playersRef.current.map((p) =>
          p.id === actorId ? { ...p, score: p.score + pts } : p
        );
        setPlayers(nextPlayers);
        setRoundRevealed(true);
        setBuzzedId(null);
        setStatusLine(
          `${actor.name}: ${secret.name}! (+${pts}${speedBonus > 0 ? ' Speed Bonus!' : ''})`
        );
        scheduleSafeTimeout(() => {
          if (roundNum >= TOTAL_ROUNDS) concludeMatch(nextPlayers);
          else setupRound(roundNum + 1, nextPlayers, usedSecretsRef.current);
        }, 1500);
      } else {
        soundEngine.playBuzzWrong();
        const nextPlayers = playersRef.current.map((p) =>
          p.id === actorId
            ? { ...p, score: Math.max(0, p.score - 1), lockedOut: true }
            : p
        );
        setPlayers(nextPlayers);
        setBuzzedId(null);
        if (nextPlayers.every((p) => p.lockedOut)) {
          setRoundRevealed(true);
          setStatusLine(`No match! The wildlife was ${secret.name}!`);
          scheduleSafeTimeout(() => {
            if (roundNum >= TOTAL_ROUNDS) concludeMatch(nextPlayers);
            else setupRound(roundNum + 1, nextPlayers, usedSecretsRef.current);
          }, 1500);
        } else {
          setStatusLine(`${actor.name} missed (-1)! Rivals can buzz in!`);
        }
      }
    },
    [
      buzzedId,
      concludeMatch,
      peeledTiles.length,
      playerCount,
      roundNum,
      roundRevealed,
      roundTimer,
      scheduleSafeTimeout,
      secret.id,
      secret.name,
      setupRound,
    ]
  );

  const togglePause = useCallback(() => {
    if (resultRef.current) return;
    soundEngine.playClick();
    setIsPaused((prev) => {
      const next = !prev;
      isPausedRef.current = next;
      return next;
    });
  }, []);

  const resumeMatch = useCallback(() => {
    soundEngine.playClick();
    isPausedRef.current = false;
    setIsPaused(false);
  }, []);

  const handleRestart = useCallback(() => {
    soundEngine.playClick();
    isPausedRef.current = false;
    setIsPaused(false);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (isPausedRef.current || resultRef.current || e.repeat) return;
      if (k === ' ') {
        e.preventDefault();
        handleBuzz(1);
      } else if (k === 'enter' && playerCount >= 2) {
        handleBuzz(2);
      } else if (k === 'u' && playerCount >= 3) {
        handleBuzz(3);
      } else if (k === 'r' && playerCount >= 4) {
        handleBuzz(4);
      } else if (k >= '1' && k <= '4') {
        const c = choices[Number(k) - 1];
        if (c) handlePickAnimal(c);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [choices, handleBuzz, handlePickAnimal, playerCount, togglePause]);

  const currentPts = peeledTiles.length <= 3 ? 4 : peeledTiles.length <= 6 ? 3 : 2;

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const p = players.find((pl) => pl.id === slotId);
    if (!p || p.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isBuzzed = buzzedId === slotId;
    const pressed = pressedPad === slotId;

    return (
      <button
        key={slotId}
        type="button"
        disabled={p.lockedOut || roundRevealed}
        onPointerDown={(e) => {
          e.preventDefault();
          soundEngine.unlockNow();
          setPressedPad(slotId);
          handleBuzz(slotId);
        }}
        onPointerUp={() => setPressedPad(null)}
        onPointerCancel={() => setPressedPad(null)}
        aria-label={`${slot.label} buzz in`}
        style={{
          ...(isBuzzed || pressed
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 36px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.7)`,
              }
            : {}),
          opacity: p.lockedOut ? 0.35 : 1,
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Compass className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <div className="font-mono text-xs font-extrabold tabular-nums opacity-95">
          {p.score} pts
        </div>
        <span className="text-[10px] sm:text-[11px] font-bold opacity-90 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {p.lockedOut ? 'Locked' : isBuzzed ? 'Pick!' : 'Buzz!'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Guess The Animal"
        subtitle="Watch the real wildlife trail-cam peel open & buzz fast!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums shadow-xs ${
                roundTimer <= 4
                  ? 'border-rose-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-emerald-500/45 bg-[#141824] text-emerald-200'
              }`}
            >
              <Timer className="h-3 w-3 text-emerald-400" />
              Field {roundNum}/{TOTAL_ROUNDS} · {roundTimer}s
            </span>
            {players.map((p) => (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs ${
                  buzzedId === p.id ? 'ring-2 ring-amber-400' : ''
                }`}
                style={{ borderColor: p.color }}
              >
                <span
                  className={`player-badge-round p${p.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {p.isAi ? 'AI' : `P${p.id}`}
                </span>
                <span>{p.score}</span>
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <div
          className={`flex h-full w-full flex-col items-center justify-evenly gap-2.5 sm:gap-4 overflow-hidden ${
            playerCount === 1
              ? 'px-3 pt-2.5 pb-[132px] sm:px-8 sm:pt-3 sm:pb-[136px]'
              : 'px-3 pt-[122px] pb-[124px] sm:px-[140px] sm:pt-4 sm:pb-5'
          }`}
          style={{
            background:
              'radial-gradient(circle at 50% 25%, #16331F 0%, #0C1A11 65%, #060D08 100%)',
          }}
        >
          {/* Trail-Cam Photorealistic Wildlife Monitor + Clue */}
          <div className="flex w-full max-w-4xl shrink-0 flex-row items-center justify-center gap-3 sm:gap-5">
            <div className="relative h-24 w-24 sm:h-32 sm:w-32 lg:h-36 lg:w-36 shrink-0 overflow-hidden rounded-2xl border-3 border-amber-300/70 bg-black shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
              <RealisticWildlifePhoto animal={secret} />

              {!roundRevealed && (
                <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
                  {Array.from({ length: TILE_COUNT }, (_, idx) => {
                    const peeled = peeledTiles.includes(idx);
                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-center border border-emerald-950/60 transition-all duration-300 ${
                          peeled ? 'scale-75 opacity-0' : 'bg-[#0F2417] opacity-98'
                        }`}
                      >
                        <Leaf className="h-4 w-4 text-emerald-500/45" />
                      </div>
                    );
                  })}
                </div>
              )}

              <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                +{currentPts} PTS
              </span>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-left">
              <div className="font-display text-xs sm:text-base lg:text-lg font-extrabold text-emerald-200 truncate">
                {statusLine}
              </div>

              <div className="rounded-xl border border-amber-300/35 bg-black/45 px-3 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-sm font-semibold text-amber-50 leading-snug">
                <span className="mr-1.5 font-mono text-[10px] sm:text-[11px] font-bold text-amber-300">
                  FIELD CLUE:
                </span>
                {peeledTiles.length >= 2 || roundRevealed
                  ? secret.clue
                  : `Habitat: ${secret.habitat} — focusing...`}
              </div>

              {buzzedId !== null && !roundRevealed && (
                <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-sm font-extrabold text-amber-300 truncate">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Select matching wildlife card below (1–4)!</span>
                </div>
              )}
            </div>
          </div>

          {/* 4 Photorealistic Specimen Cards — Full Height & Clear of Corner Pads */}
          <div className="grid w-full max-w-4xl flex-1 min-h-0 max-h-[340px] sm:max-h-[310px] grid-cols-2 grid-rows-2 sm:grid-cols-4 sm:grid-rows-1 gap-2.5 sm:gap-4">
            {choices.map((animal, idx) => {
              const isWinnerCard = roundRevealed && animal.id === secret.id;
              const canPick = !roundRevealed && (buzzedId !== null || playerCount === 1);
              return (
                <button
                  key={animal.id}
                  type="button"
                  disabled={!canPick}
                  onClick={() => {
                    soundEngine.unlockNow();
                    handlePickAnimal(animal);
                  }}
                  style={{
                    borderColor: isWinnerCard
                      ? '#4ADE80'
                      : canPick
                        ? animal.accent
                        : 'rgba(255,255,255,0.18)',
                    boxShadow: isWinnerCard
                      ? '0 0 28px rgba(74, 222, 128, 0.55)'
                      : '0 10px 24px rgba(0,0,0,0.6)',
                  }}
                  className={`group flex h-full w-full flex-col overflow-hidden rounded-2xl border-2 bg-[#0D1410] transition-all ${
                    canPick ? 'hover:-translate-y-1 active:scale-[0.97] cursor-pointer' : 'cursor-default opacity-90'
                  }`}
                >
                  <div className="relative h-full w-full overflow-hidden bg-black">
                    <RealisticWildlifePhoto
                      animal={animal}
                      className={canPick ? 'transition-transform duration-300 group-hover:scale-105' : ''}
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                    <span className="absolute top-2 left-2 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                      #{idx + 1}
                    </span>
                    <div className="absolute inset-x-2 bottom-2 text-left">
                      <div className="font-display text-xs sm:text-sm font-extrabold text-white leading-tight truncate">
                        {animal.name}
                      </div>
                      <div className="text-[10px] italic text-emerald-200/85 truncate">
                        {animal.habitat}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderRoundCorner(2, 'absolute top-2.5 right-2.5')}
          </>
        ) : (
          <>
            {renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderRoundCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderRoundCorner(3, 'absolute top-2.5 left-2.5')}
            {renderRoundCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Guess The Animal"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Guess The Animal"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
