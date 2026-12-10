import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, Hand, Leaf, Sparkles, Timer } from 'lucide-react';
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
  habitat: string;
  clue: string;
  accent: string;
  bgGradient: string;
}

const WILDLIFE: WildlifeDef[] = [
  {
    id: 'lion',
    name: 'Savanna Lion',
    habitat: 'Golden Grasslands',
    clue: 'Crowned with a thick amber mane & mighty roar',
    accent: '#FACC15',
    bgGradient: 'linear-gradient(145deg, #422006 0%, #78350F 100%)',
  },
  {
    id: 'penguin',
    name: 'Arctic Penguin',
    habitat: 'Glacier Coast',
    clue: 'Tuxedo swimmer gliding across icy waters',
    accent: '#38BDF8',
    bgGradient: 'linear-gradient(145deg, #082F49 0%, #0E7490 100%)',
  },
  {
    id: 'panda',
    name: 'Bamboo Panda',
    habitat: 'Misty Highlands',
    clue: 'Black-and-white climber munching fresh bamboo',
    accent: '#4ADE80',
    bgGradient: 'linear-gradient(145deg, #052E16 0%, #166534 100%)',
  },
  {
    id: 'fox',
    name: 'Scarlet Fox',
    habitat: 'Autumn Woods',
    clue: 'Pointed ears, bright muzzle & clever sprint',
    accent: '#FB923C',
    bgGradient: 'linear-gradient(145deg, #431407 0%, #9A3412 100%)',
  },
  {
    id: 'frog',
    name: 'Emerald Frog',
    habitat: 'Lotus Pond',
    clue: 'Golden-eyed leaper resting on lily pads',
    accent: '#84CC16',
    bgGradient: 'linear-gradient(145deg, #1A2E05 0%, #3F6212 100%)',
  },
  {
    id: 'elephant',
    name: 'Royal Elephant',
    habitat: 'River Valley',
    clue: 'Curved ivory tusks & sweeping ears',
    accent: '#C084FC',
    bgGradient: 'linear-gradient(145deg, #2E1065 0%, #581C87 100%)',
  },
  {
    id: 'owl',
    name: 'Golden Owl',
    habitat: 'Moonlit Pines',
    clue: 'Giant amber night-vision eyes & feathered tufts',
    accent: '#FBBF24',
    bgGradient: 'linear-gradient(145deg, #271A0C 0%, #573B1A 100%)',
  },
  {
    id: 'octopus',
    name: 'Coral Octopus',
    habitat: 'Deep Reef',
    clue: 'Clever sea dweller with curling suctioned arms',
    accent: '#FB7185',
    bgGradient: 'linear-gradient(145deg, #4C0519 0%, #9F1239 100%)',
  },
];

const AnimalArt: React.FC<{ animal: WildlifeDef }> = ({ animal }) => {
  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true">
      {animal.id === 'lion' && (
        <>
          <circle cx="60" cy="60" r="44" fill="#B45309" stroke="#451A03" strokeWidth="2.5" />
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
            <circle
              key={deg}
              cx={60 + Math.cos((deg * Math.PI) / 180) * 38}
              cy={60 + Math.sin((deg * Math.PI) / 180) * 38}
              r="11"
              fill="#D97706"
            />
          ))}
          <circle cx="60" cy="62" r="28" fill="#FBBF24" stroke="#78350F" strokeWidth="2" />
          <ellipse cx="60" cy="70" rx="14" ry="11" fill="#FEF3C7" />
          <polygon points="54,64 66,64 60,72" fill="#7C2D12" />
          <circle cx="49" cy="54" r="3.5" fill="#0F172A" />
          <circle cx="71" cy="54" r="3.5" fill="#0F172A" />
          <path d="M52 75 Q60 80 68 75" fill="none" stroke="#7C2D12" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}

      {animal.id === 'penguin' && (
        <>
          <ellipse cx="60" cy="66" rx="34" ry="40" fill="#0F172A" stroke="#38BDF8" strokeWidth="2" />
          <ellipse cx="60" cy="74" rx="24" ry="30" fill="#F8FAFC" />
          <path d="M40 30 Q48 20 55 28" fill="none" stroke="#FACC15" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M80 30 Q72 20 65 28" fill="none" stroke="#FACC15" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="49" cy="48" r="4" fill="#0F172A" />
          <circle cx="71" cy="48" r="4" fill="#0F172A" />
          <circle cx="50" cy="47" r="1.4" fill="#FFFFFF" />
          <circle cx="72" cy="47" r="1.4" fill="#FFFFFF" />
          <polygon points="52,55 68,55 60,67" fill="#FB923C" stroke="#9A3412" strokeWidth="1.8" />
          <circle cx="41" cy="57" r="4.5" fill="#FB7185" opacity="0.65" />
          <circle cx="79" cy="57" r="4.5" fill="#FB7185" opacity="0.65" />
        </>
      )}

      {animal.id === 'panda' && (
        <>
          <circle cx="34" cy="34" r="14" fill="#18181B" />
          <circle cx="86" cy="34" r="14" fill="#18181B" />
          <ellipse cx="60" cy="64" rx="36" ry="33" fill="#F8FAFC" stroke="#18181B" strokeWidth="2.5" />
          <ellipse cx="45" cy="57" rx="10" ry="12" transform="rotate(-18 45 57)" fill="#18181B" />
          <ellipse cx="75" cy="57" rx="10" ry="12" transform="rotate(18 75 57)" fill="#18181B" />
          <circle cx="46" cy="56" r="3" fill="#FFFFFF" />
          <circle cx="74" cy="56" r="3" fill="#FFFFFF" />
          <ellipse cx="60" cy="70" rx="6" ry="4" fill="#18181B" />
          <path d="M53 77 Q60 82 67 77" fill="none" stroke="#18181B" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="86" y="64" width="6" height="34" rx="3" fill="#22C55E" transform="rotate(14 86 64)" />
        </>
      )}

      {animal.id === 'fox' && (
        <>
          <polygon points="28,22 50,40 30,56" fill="#EA580C" stroke="#7C2D12" strokeWidth="2" />
          <polygon points="92,22 70,40 90,56" fill="#EA580C" stroke="#7C2D12" strokeWidth="2" />
          <polygon points="32,27 45,38 34,47" fill="#FEF3C7" />
          <polygon points="88,27 75,38 86,47" fill="#FEF3C7" />
          <path d="M26 56 Q60 28 94 56 L78 88 Q60 96 42 88 Z" fill="#F97316" stroke="#7C2D12" strokeWidth="2" />
          <path d="M30 63 Q46 72 60 91 Q74 72 90 63 L78 88 Q60 96 42 88 Z" fill="#FFF7ED" />
          <circle cx="48" cy="58" r="3.5" fill="#0F172A" />
          <circle cx="72" cy="58" r="3.5" fill="#0F172A" />
          <circle cx="60" cy="78" r="5" fill="#0F172A" />
        </>
      )}

      {animal.id === 'frog' && (
        <>
          <ellipse cx="60" cy="96" rx="44" ry="12" fill="#15803D" />
          <circle cx="40" cy="40" r="14" fill="#4ADE80" stroke="#14532D" strokeWidth="2" />
          <circle cx="80" cy="40" r="14" fill="#4ADE80" stroke="#14532D" strokeWidth="2" />
          <ellipse cx="60" cy="68" rx="36" ry="26" fill="#22C55E" stroke="#14532D" strokeWidth="2.5" />
          <ellipse cx="60" cy="78" rx="24" ry="14" fill="#DCFCE7" />
          <circle cx="40" cy="40" r="7" fill="#FACC15" />
          <circle cx="80" cy="40" r="7" fill="#FACC15" />
          <circle cx="40" cy="40" r="3.5" fill="#0F172A" />
          <circle cx="80" cy="40" r="3.5" fill="#0F172A" />
          <path d="M40 66 Q60 76 80 66" fill="none" stroke="#14532D" strokeWidth="2.8" strokeLinecap="round" />
        </>
      )}

      {animal.id === 'elephant' && (
        <>
          <ellipse cx="28" cy="56" rx="22" ry="30" fill="#94A3B8" stroke="#334155" strokeWidth="2.5" />
          <ellipse cx="92" cy="56" rx="22" ry="30" fill="#94A3B8" stroke="#334155" strokeWidth="2.5" />
          <ellipse cx="28" cy="56" rx="13" ry="20" fill="#FBCFE8" opacity="0.65" />
          <ellipse cx="92" cy="56" rx="13" ry="20" fill="#FBCFE8" opacity="0.65" />
          <circle cx="60" cy="56" r="28" fill="#CBD5E1" stroke="#334155" strokeWidth="2.5" />
          <path d="M42 68 Q34 86 48 90" fill="none" stroke="#FEF9C3" strokeWidth="6" strokeLinecap="round" />
          <path d="M78 68 Q86 86 72 90" fill="none" stroke="#FEF9C3" strokeWidth="6" strokeLinecap="round" />
          <path d="M53 60 Q52 96 68 96 Q74 96 72 86" fill="none" stroke="#94A3B8" strokeWidth="12" strokeLinecap="round" />
          <circle cx="48" cy="48" r="3.5" fill="#0F172A" />
          <circle cx="72" cy="48" r="3.5" fill="#0F172A" />
          <circle cx="60" cy="36" r="4" fill="#38BDF8" />
        </>
      )}

      {animal.id === 'owl' && (
        <>
          <polygon points="30,24 48,38 34,48" fill="#92400E" />
          <polygon points="90,24 72,38 86,48" fill="#92400E" />
          <ellipse cx="60" cy="64" rx="34" ry="36" fill="#B45309" stroke="#451A03" strokeWidth="2.5" />
          <ellipse cx="60" cy="78" rx="22" ry="18" fill="#FEF3C7" />
          <circle cx="46" cy="52" r="14" fill="#FEF3C7" stroke="#78350F" strokeWidth="2" />
          <circle cx="74" cy="52" r="14" fill="#FEF3C7" stroke="#78350F" strokeWidth="2" />
          <circle cx="46" cy="52" r="8" fill="#FACC15" />
          <circle cx="74" cy="52" r="8" fill="#FACC15" />
          <circle cx="46" cy="52" r="4" fill="#0F172A" />
          <circle cx="74" cy="52" r="4" fill="#0F172A" />
          <polygon points="55,58 65,58 60,69" fill="#F59E0B" />
        </>
      )}

      {animal.id === 'octopus' && (
        <>
          {[24, 42, 60, 78, 96].map((tx, i) => (
            <path
              key={tx}
              d={`M ${tx} 72 Q ${tx + (i % 2 === 0 ? -10 : 10)} 94 ${tx + (i - 2) * 4} 104`}
              fill="none"
              stroke="#FB7185"
              strokeWidth="9"
              strokeLinecap="round"
            />
          ))}
          <circle cx="60" cy="50" r="30" fill="#F43F5E" stroke="#881337" strokeWidth="2.5" />
          <ellipse cx="48" cy="36" rx="7" ry="4" fill="rgba(255,255,255,0.35)" transform="rotate(-24 48 36)" />
          <circle cx="49" cy="54" r="5" fill="#FFFFFF" />
          <circle cx="71" cy="54" r="5" fill="#FFFFFF" />
          <circle cx="49" cy="54" r="2.5" fill="#0F172A" />
          <circle cx="71" cy="54" r="2.5" fill="#0F172A" />
          <path d="M53 65 Q60 70 67 65" fill="none" stroke="#881337" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
    </svg>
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
  const [statusLine, setStatusLine] = useState('Spot the hidden animal as leaves peel away!');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPad, setPressedPad] = useState<number | null>(null);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;
  const playersRef = useRef(players);
  playersRef.current = players;

  const setupRound = useCallback((nextRound: number, roster: SafariPlayer[]) => {
    const shuffled = [...WILDLIFE].sort(() => Math.random() - 0.5);
    const four = shuffled.slice(0, 4);
    const target = four[Math.floor(Math.random() * four.length)];
    const firstTile = Math.floor(Math.random() * TILE_COUNT);
    setRoundNum(nextRound);
    setChoices(four);
    setSecret(target);
    setPeeledTiles([firstTile]);
    setBuzzedId(null);
    setRoundRevealed(false);
    setPlayers(roster.map((p) => ({ ...p, lockedOut: false })));
    setStatusLine(`Safari #${nextRound}/${TOTAL_ROUNDS} · Habitat: ${target.habitat}`);
    soundEngine.playClueReveal();
  }, []);

  useEffect(() => {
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
    setupRound(1, roster);
  }, [matchSeed, playerCount, setupRound]);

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

  // Progressive leaf tile peel every 1.25s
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
    }, 1250);
    return () => window.clearTimeout(t);
  }, [buzzedId, isPaused, peeledTiles, result, roundRevealed]);

  // AI rival in 1P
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
        setStatusLine(`AI spotted the ${secret.name} (+${pts})!`);
        window.setTimeout(() => {
          if (roundNum >= TOTAL_ROUNDS) concludeMatch(nextPlayers);
          else setupRound(roundNum + 1, nextPlayers);
        }, 1600);
      } else {
        soundEngine.playBuzzWrong();
        setPlayers((prev) =>
          prev.map((p) => (p.id === ai.id ? { ...p, lockedOut: true } : p))
        );
        setStatusLine('AI picked the wrong tracks! Your chance!');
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
      setStatusLine(`${pl.name} BUZZED IN! Tap the matching animal card!`);
    },
    [buzzedId, roundRevealed]
  );

  const handlePickAnimal = useCallback(
    (picked: WildlifeDef) => {
      if (isPausedRef.current || resultRef.current || roundRevealed) return;
      const actorId: 1 | 2 | 3 | 4 | null = buzzedId ?? (playerCount === 1 ? 1 : null);
      if (!actorId) {
        soundEngine.playLocked();
        setStatusLine('Buzz your corner pad FIRST before choosing an animal!');
        return;
      }

      const actor = playersRef.current.find((p) => p.id === actorId);
      if (!actor || actor.lockedOut) return;

      if (picked.id === secret.id) {
        const pts = peeledTiles.length <= 3 ? 4 : peeledTiles.length <= 6 ? 3 : 2;
        soundEngine.playBuzzCorrect();
        const nextPlayers = playersRef.current.map((p) =>
          p.id === actorId ? { ...p, score: p.score + pts } : p
        );
        setPlayers(nextPlayers);
        setRoundRevealed(true);
        setBuzzedId(null);
        setStatusLine(`${actor.name}: ${secret.name}! (+${pts} pts)`);
        window.setTimeout(() => {
          if (roundNum >= TOTAL_ROUNDS) concludeMatch(nextPlayers);
          else setupRound(roundNum + 1, nextPlayers);
        }, 1600);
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
          setStatusLine(`No match! The hidden wildlife was ${secret.name}!`);
          window.setTimeout(() => {
            if (roundNum >= TOTAL_ROUNDS) concludeMatch(nextPlayers);
            else setupRound(roundNum + 1, nextPlayers);
          }, 1600);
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
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-20 w-20 sm:h-24 sm:w-24 flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-xs sm:text-sm">
          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[9px] sm:text-[10px] font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-2.5 w-2.5" aria-hidden="true" />
          {p.lockedOut ? 'Locked' : isBuzzed ? 'Pick!' : 'Buzz!'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Guess The Animal"
        subtitle="Watch the canopy peel back, buzz in early, and pick the matching wildlife card!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-emerald-200 shadow-xs">
              <Timer className="h-3 w-3 text-emerald-400" />
              Safari {roundNum}/{TOTAL_ROUNDS}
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

      {/* Lush Safari Expedition Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-2 sm:p-4">
        <div
          className="flex h-full w-full max-w-4xl flex-col items-center justify-between rounded-3xl border-2 border-emerald-400/35 p-3 sm:p-5 shadow-[0_0_65px_rgba(74,222,128,0.2)]"
          style={{
            background:
              'radial-gradient(circle at 50% 25%, #16331F 0%, #0D1E13 65%, #07100A 100%)',
          }}
        >
          {/* Secret Wildlife Canopy Window + Clue Box */}
          <div className="flex w-full flex-col items-center gap-3 sm:flex-row sm:justify-center">
            <div
              style={{ background: secret.bgGradient }}
              className="relative h-32 w-32 sm:h-36 sm:w-36 shrink-0 overflow-hidden rounded-2xl border-2 border-amber-300/65 shadow-[0_10px_28px_rgba(0,0,0,0.6)]"
            >
              <AnimalArt animal={secret} />

              {/* 3x3 Frosted Leaf Cover Grid */}
              {!roundRevealed && (
                <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
                  {Array.from({ length: TILE_COUNT }, (_, idx) => {
                    const peeled = peeledTiles.includes(idx);
                    return (
                      <div
                        key={idx}
                        className={`flex items-center justify-center border border-emerald-950/50 transition-all duration-300 ${
                          peeled ? 'scale-75 opacity-0' : 'bg-[#14301D] opacity-95'
                        }`}
                      >
                        <Leaf className="h-4 w-4 text-emerald-500/45" />
                      </div>
                    );
                  })}
                </div>
              )}

              <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                +{currentPts} PTS
              </span>
            </div>

            <div className="flex flex-1 flex-col gap-2 text-center sm:text-left">
              <div className="font-display text-sm sm:text-base font-extrabold text-emerald-200">
                {statusLine}
              </div>

              <div className="rounded-xl border border-amber-300/35 bg-black/40 px-3.5 py-2 text-xs sm:text-sm font-semibold text-amber-50">
                <span className="mr-2 font-mono text-[11px] font-bold text-amber-300">
                  FIELD CLUE:
                </span>
                {peeledTiles.length >= 2 || roundRevealed
                  ? secret.clue
                  : `Spotted in ${secret.habitat} — clue unlocking...`}
              </div>

              {buzzedId !== null && !roundRevealed && (
                <div className="inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs font-extrabold text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Pick the matching wildlife card below (or press 1–4)!</span>
                </div>
              )}
            </div>
          </div>

          {/* 4 Wildlife Cards */}
          <div className="mt-2 grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3.5">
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
                    background: animal.bgGradient,
                    borderColor: isWinnerCard
                      ? '#4ADE80'
                      : canPick
                        ? animal.accent
                        : 'rgba(255,255,255,0.16)',
                    boxShadow: isWinnerCard
                      ? '0 0 28px rgba(74, 222, 128, 0.55)'
                      : '0 8px 20px rgba(0,0,0,0.55)',
                  }}
                  className={`flex flex-col items-center rounded-2xl border-2 p-2.5 transition-all ${
                    canPick ? 'hover:-translate-y-1 active:scale-[0.97] cursor-pointer' : 'cursor-default opacity-90'
                  }`}
                >
                  <div className="h-20 w-20 sm:h-24 sm:w-24 overflow-hidden rounded-xl border border-white/15 bg-black/20 p-1">
                    <AnimalArt animal={animal} />
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                      #{idx + 1}
                    </span>
                    <span className="font-display text-xs sm:text-sm font-extrabold text-white">
                      {animal.name}
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-emerald-200/85">
                    {animal.habitat}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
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
