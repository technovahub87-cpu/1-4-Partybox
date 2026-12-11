import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Eye, Hand, Search, Sparkles, Timer } from 'lucide-react';
import starPilotImg from '../../assets/images/person_star_pilot_1796989171258.jpg';
import masterChefImg from '../../assets/images/person_master_chef_1796989170776.jpg';
import noirDetectiveImg from '../../assets/images/person_noir_detective_1796989172957.jpg';
import synthDjImg from '../../assets/images/person_synth_dj_1796989173324.jpg';
import inventorImg from '../../assets/images/person_steampunk_inventor_1796989174923.jpg';
import monarchImg from '../../assets/images/person_royal_monarch_1796989174351.jpg';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface PersonaDef {
  id: string;
  name: string;
  role: string;
  clues: [string, string, string];
  bgGradient: string;
  accent: string;
  imageSrc: string;
}

const PERSONAS: PersonaDef[] = [
  {
    id: 'nova',
    name: 'Capt. Nova',
    role: 'Starhawk Pilot',
    clues: [
      'Cobalt flight jacket with cyan trim',
      'Dark tinted visor on forehead',
      'Starhawk deep-space squadron leader',
    ],
    bgGradient: 'linear-gradient(145deg, #0F172A 0%, #1E3A8A 100%)',
    accent: '#38BDF8',
    imageSrc: starPilotImg,
  },
  {
    id: 'marco',
    name: 'Chef Marco',
    role: 'Master Chef',
    clues: [
      'Ivory chef coat & crimson neckerchief',
      'Holds gleaming copper tasting spoon',
      'Leads a candlelit gourmet kitchen',
    ],
    bgGradient: 'linear-gradient(145deg, #451A03 0%, #78350F 100%)',
    accent: '#FACC15',
    imageSrc: masterChefImg,
  },
  {
    id: 'marlowe',
    name: 'Insp. Marlowe',
    role: 'Noir Detective',
    clues: [
      'Classic felt fedora & charcoal trench',
      'Crisp collar with burgundy silk tie',
      'Patrols rain-slicked city streets',
    ],
    bgGradient: 'linear-gradient(145deg, #18181B 0%, #3F3F46 100%)',
    accent: '#F59E0B',
    imageSrc: noirDetectiveImg,
  },
  {
    id: 'volt',
    name: 'DJ Volt',
    role: 'Synth Headliner',
    clues: [
      'Amber round shades & violet jacket',
      'Studio headphones around his neck',
      'Performs behind neon turntables',
    ],
    bgGradient: 'linear-gradient(145deg, #3B0764 0%, #6B21A8 100%)',
    accent: '#E879F9',
    imageSrc: synthDjImg,
  },
  {
    id: 'helix',
    name: 'Prof. Helix',
    role: 'Clockwork Inventor',
    clues: [
      'Brass aviator goggles on tweed cap',
      'Mahogany leather vest & linen shirt',
      'Surrounded by glowing brass gears',
    ],
    bgGradient: 'linear-gradient(145deg, #271A0C 0%, #573B1A 100%)',
    accent: '#FB923C',
    imageSrc: inventorImg,
  },
  {
    id: 'aurelia',
    name: 'Queen Aurelia',
    role: 'Royal Sovereign',
    clues: [
      'Bronze & sapphire filigree diadem',
      'Emerald velvet cloak with gold trim',
      'Presides over a royal chamber',
    ],
    bgGradient: 'linear-gradient(145deg, #052E16 0%, #14532D 100%)',
    accent: '#4ADE80',
    imageSrc: monarchImg,
  },
];

const RealisticPersonaPhoto: React.FC<{ persona: PersonaDef; className?: string }> = ({
  persona,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div
        style={{ background: persona.bgGradient }}
        className={`flex h-full w-full flex-col items-center justify-center p-2 text-center ${className}`}
      >
        <Camera className="h-7 w-7 text-amber-300/85" aria-hidden="true" />
        <span className="mt-1 font-display text-xs font-extrabold text-white">{persona.name}</span>
      </div>
    );
  }

  return (
    <img
      src={persona.imageSrc}
      alt={persona.name}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`h-full w-full object-cover object-top select-none ${className}`}
      draggable={false}
    />
  );
};

interface DetectivePlayer {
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

export const GuessPersonGame: React.FC<ActiveGameProps> = ({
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
  const [players, setPlayers] = useState<DetectivePlayer[]>([]);
  const [choices, setChoices] = useState<PersonaDef[]>([]);
  const [secret, setSecret] = useState<PersonaDef>(PERSONAS[0]);
  const [cluesShown, setCluesShown] = useState(1);
  const [peeledTiles, setPeeledTiles] = useState<number[]>([]);
  const [buzzedId, setBuzzedId] = useState<1 | 2 | 3 | 4 | null>(null);
  const [roundRevealed, setRoundRevealed] = useState(false);
  const [roundTimer, setRoundTimer] = useState(12);
  const [statusLine, setStatusLine] = useState('Read the dossier clues & buzz fast!');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPad, setPressedPad] = useState<number | null>(null);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;
  const playersRef = useRef(players);
  playersRef.current = players;
  const usedSecretsRef = useRef<string[]>([]);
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

  const setupRound = useCallback(
    (nextRound: number, currentPlayers: DetectivePlayer[], usedIds?: string[]) => {
      const remainingPool = usedIds
        ? PERSONAS.filter((p) => !usedIds.includes(p.id))
        : PERSONAS;
      const targetPool = remainingPool.length > 0 ? remainingPool : PERSONAS;
      const target = targetPool[Math.floor(Math.random() * targetPool.length)];
      const decoys = PERSONAS.filter((p) => p.id !== target.id)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
      const four = [target, ...decoys].sort(() => Math.random() - 0.5);
      const firstTile = Math.floor(Math.random() * TILE_COUNT);

      setRoundNum(nextRound);
      setChoices(four);
      setSecret(target);
      setCluesShown(1);
      setPeeledTiles([firstTile]);
      setBuzzedId(null);
      setRoundRevealed(false);
      setRoundTimer(12);
      setPlayers(currentPlayers.map((p) => ({ ...p, lockedOut: false })));
      setStatusLine(`Case #${nextRound}/${TOTAL_ROUNDS} · Identify the suspect from the dossier!`);
      soundEngine.playClueReveal();
    },
    []
  );

  useEffect(() => {
    clearAllTimeouts();
    usedSecretsRef.current = [];
    const total = playerCount === 1 ? 2 : playerCount;
    const roster: DetectivePlayer[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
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
    (finalPlayers: DetectivePlayer[]) => {
      const top = Math.max(...finalPlayers.map((p) => p.score));
      const winners = finalPlayers.filter((p) => p.score === top);
      let headline =
        winners.length === 1
          ? `${winners[0].name} Solves the Case!`
          : 'Master Sleuth Draw!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: DetectivePlayer) => p.score === top;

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
          headline = `2v2 Detective Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const matchResult: MatchResult = {
        headline,
        subline: `${TOTAL_ROUNDS} Mystery Dossier cases solved.`,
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
          setStatusLine(`Case closed! The suspect was ${secret.name}!`);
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

  // Progressive shutter tile reveal every 1.05s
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

  // Automatic progressive clue reveal every 2.2s
  useEffect(() => {
    if (result || isPaused || roundRevealed || buzzedId !== null) return;
    if (cluesShown >= 3) return;
    const t = window.setTimeout(() => {
      setCluesShown((c) => Math.min(3, c + 1));
      soundEngine.playClueReveal();
    }, 2200);
    return () => window.clearTimeout(t);
  }, [buzzedId, cluesShown, isPaused, result, roundRevealed]);

  // Smart AI buzzer in 1P mode
  useEffect(() => {
    if (playerCount !== 1 || result || isPaused || roundRevealed || buzzedId !== null) return;
    const ai = players.find((p) => p.isAi);
    if (!ai || ai.lockedOut) return;

    const delayMs = cluesShown === 1 ? 3900 : cluesShown === 2 ? 2300 : 1450;
    const t = window.setTimeout(() => {
      if (isPausedRef.current || resultRef.current || roundRevealed) return;
      const aiCorrect = Math.random() < (cluesShown >= 3 ? 0.85 : 0.65);
      const pts = Math.max(1, 5 - cluesShown);
      if (aiCorrect) {
        soundEngine.playBuzzWrong();
        const nextPlayers = playersRef.current.map((p) =>
          p.id === ai.id ? { ...p, score: p.score + pts } : p
        );
        setPlayers(nextPlayers);
        setRoundRevealed(true);
        setStatusLine(`AI cracked it! It was ${secret.name} (+${pts})`);
        scheduleSafeTimeout(() => {
          if (roundNum >= TOTAL_ROUNDS) concludeMatch(nextPlayers);
          else setupRound(roundNum + 1, nextPlayers, usedSecretsRef.current);
        }, 1500);
      } else {
        soundEngine.playBuzzWrong();
        setPlayers((prev) =>
          prev.map((p) => (p.id === ai.id ? { ...p, lockedOut: true } : p))
        );
        setStatusLine('AI guessed wrong! Your turn to solve!');
      }
    }, delayMs);

    return () => window.clearTimeout(t);
  }, [
    buzzedId,
    cluesShown,
    concludeMatch,
    isPaused,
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
      setStatusLine(`${pl.name} BUZZED IN! Tap the suspect portrait now!`);
    },
    [buzzedId, roundRevealed]
  );

  const handlePickSuspect = useCallback(
    (picked: PersonaDef) => {
      if (isPausedRef.current || resultRef.current || roundRevealed) return;
      const actorId: 1 | 2 | 3 | 4 | null =
        buzzedId ?? (playerCount === 1 ? 1 : null);
      if (!actorId) {
        soundEngine.playLocked();
        setStatusLine('Press your corner buzzer FIRST before picking a suspect!');
        return;
      }

      const actor = playersRef.current.find((p) => p.id === actorId);
      if (!actor || actor.lockedOut) return;

      if (picked.id === secret.id) {
        const speedBonus = roundTimer >= 8 ? 2 : roundTimer >= 4 ? 1 : 0;
        const pts = Math.max(2, 5 - cluesShown) + speedBonus;
        soundEngine.playBuzzCorrect();
        const nextPlayers = playersRef.current.map((p) =>
          p.id === actorId ? { ...p, score: p.score + pts } : p
        );
        setPlayers(nextPlayers);
        setRoundRevealed(true);
        setBuzzedId(null);
        setStatusLine(
          `${actor.name} NAILED IT! ${secret.name} (+${pts}${speedBonus > 0 ? ' Speed Bonus!' : ''})`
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
          setStatusLine(`Everyone missed! It was ${secret.name}!`);
          scheduleSafeTimeout(() => {
            if (roundNum >= TOTAL_ROUNDS) concludeMatch(nextPlayers);
            else setupRound(roundNum + 1, nextPlayers, usedSecretsRef.current);
          }, 1500);
        } else {
          setStatusLine(`${actor.name} missed (-1)! Next player can buzz in!`);
        }
      }
    },
    [
      buzzedId,
      cluesShown,
      concludeMatch,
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
        if (c) handlePickSuspect(c);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [choices, handleBuzz, handlePickSuspect, playerCount, togglePause]);

  const cluePoints = Math.max(2, 5 - cluesShown);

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
          <Search className="h-4 w-4" aria-hidden="true" />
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

  const activeBuzzerName = useMemo(
    () => players.find((p) => p.id === buzzedId)?.name ?? null,
    [buzzedId, players]
  );

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Guess The Person"
        subtitle="Watch the dossier shutter peel open & buzz fast for bonus points!"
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
                  : 'border-rose-500/45 bg-[#141824] text-rose-200'
              }`}
            >
              <Timer className="h-3 w-3 text-rose-400" />
              Case {roundNum}/{TOTAL_ROUNDS} · {roundTimer}s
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

      {/* Full-Viewport Warm Velvet Noir Dossier Stage — Zero Scroll & Safe Corner Clearance */}
      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <div
          className={`flex h-full w-full flex-col items-center justify-evenly gap-2.5 sm:gap-4 overflow-hidden ${
            playerCount === 1
              ? 'px-3 pt-2.5 pb-[132px] sm:px-8 sm:pt-3 sm:pb-[136px]'
              : 'px-3 pt-[122px] pb-[124px] sm:px-[140px] sm:pt-4 sm:pb-5'
          }`}
          style={{
            background:
              'radial-gradient(circle at 50% 25%, #2D1424 0%, #190C16 64%, #0E070D 100%)',
          }}
        >
          {/* Photorealistic Dossier Shutter Monitor + Clues */}
          <div className="flex w-full max-w-4xl shrink-0 flex-row items-center justify-center gap-3 sm:gap-5">
            <div className="relative h-24 w-24 sm:h-32 sm:w-32 lg:h-36 lg:w-36 shrink-0 overflow-hidden rounded-2xl border-3 border-amber-300/75 bg-black shadow-[0_10px_28px_rgba(0,0,0,0.68)]">
              <RealisticPersonaPhoto persona={secret} />

              {!roundRevealed && (
                <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
                  {Array.from({ length: TILE_COUNT }, (_, idx) => {
                    const peeled = peeledTiles.includes(idx);
                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-center border border-rose-950/60 transition-all duration-300 ${
                          peeled ? 'scale-75 opacity-0' : 'bg-[#210D1B] opacity-98'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5 text-rose-400/45" />
                      </div>
                    );
                  })}
                </div>
              )}

              <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                +{cluePoints} PTS
              </span>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-left">
              <div className="flex items-center gap-1.5 min-w-0">
                <Eye className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span className="font-display text-xs sm:text-sm lg:text-base font-extrabold text-rose-200 leading-tight truncate">
                  {statusLine}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-1">
                {secret.clues.map((clue, idx) => {
                  const unlocked = roundRevealed || idx < cluesShown;
                  return (
                    <div
                      key={idx}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] sm:text-xs font-semibold leading-tight truncate transition-all ${
                        unlocked
                          ? 'border-amber-300/40 bg-black/45 text-amber-50'
                          : 'border-white/10 bg-black/25 text-slate-500'
                      }`}
                    >
                      <span className="mr-1.5 font-mono text-[9px] sm:text-[10px] font-bold text-rose-300">
                        CLUE {idx + 1}:
                      </span>
                      {unlocked ? clue : 'Decoding dossier clue...'}
                    </div>
                  );
                })}
              </div>

              {activeBuzzerName && !roundRevealed && (
                <div className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-extrabold text-amber-300 truncate">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{activeBuzzerName}: Pick suspect below (1–4)!</span>
                </div>
              )}
            </div>
          </div>

          {/* 4 Photorealistic Suspect Cards — Full Width & Height Clear of Corner Pads */}
          <div className="grid w-full max-w-4xl flex-1 min-h-0 max-h-[340px] sm:max-h-[310px] grid-cols-2 grid-rows-2 sm:grid-cols-4 sm:grid-rows-1 gap-2.5 sm:gap-4">
            {choices.map((p, idx) => {
              const isWinnerCard = roundRevealed && p.id === secret.id;
              const canPick = !roundRevealed && (buzzedId !== null || playerCount === 1);
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={!canPick}
                  onClick={() => {
                    soundEngine.unlockNow();
                    handlePickSuspect(p);
                  }}
                  style={{
                    borderColor: isWinnerCard
                      ? '#4ADE80'
                      : canPick
                        ? p.accent
                        : 'rgba(255,255,255,0.2)',
                    boxShadow: isWinnerCard
                      ? '0 0 28px rgba(74, 222, 128, 0.55)'
                      : '0 8px 20px rgba(0,0,0,0.6)',
                  }}
                  className={`group relative flex h-full w-full overflow-hidden rounded-2xl border-2 bg-[#110810] transition-all ${
                    canPick
                      ? 'hover:-translate-y-0.5 active:scale-[0.97] cursor-pointer'
                      : 'cursor-default opacity-90'
                  }`}
                >
                  <div className="relative h-full w-full overflow-hidden bg-black">
                    <RealisticPersonaPhoto
                      persona={p}
                      className={
                        canPick ? 'transition-transform duration-300 group-hover:scale-105' : ''
                      }
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/95 via-black/45 to-transparent" />
                    <span className="absolute top-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                      #{idx + 1}
                    </span>
                    <div className="absolute inset-x-2 bottom-1.5 text-left">
                      <div className="font-display text-xs sm:text-sm font-extrabold text-white leading-tight truncate">
                        {p.name}
                      </div>
                      <div className="text-[10px] font-semibold text-rose-200/90 leading-tight truncate">
                        {p.role}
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
          gameTitle="Guess The Person"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Guess The Person"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
