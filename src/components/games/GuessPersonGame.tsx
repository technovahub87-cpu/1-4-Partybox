import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Hand, Search, Sparkles, Timer } from 'lucide-react';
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
  skin: string;
  hair: string;
  outfit: string;
  accessory: 'visor' | 'chef' | 'fedora' | 'headphones' | 'goggles' | 'ranger' | 'crown' | 'ninja';
}

const PERSONAS: PersonaDef[] = [
  {
    id: 'nova',
    name: 'Capt. Nova',
    role: 'Star Pilot',
    clues: [
      'Wears a gold-tinted astronaut visor',
      'Dressed in a silver starflight suit',
      'Commands orbital starships beyond Mars',
    ],
    bgGradient: 'linear-gradient(145deg, #1E1B4B 0%, #312E81 100%)',
    accent: '#38BDF8',
    skin: '#FDBA74',
    hair: '#0F172A',
    outfit: '#CBD5E1',
    accessory: 'visor',
  },
  {
    id: 'saffron',
    name: 'Chef Saffron',
    role: 'Master Chef',
    clues: [
      'Wears a tall pleated white chef hat',
      'Sports a proud curled mustache & red scarf',
      'Creates five-star gourmet desserts',
    ],
    bgGradient: 'linear-gradient(145deg, #451A03 0%, #78350F 100%)',
    accent: '#FACC15',
    skin: '#FDE68A',
    hair: '#78350F',
    outfit: '#F8FAFC',
    accessory: 'chef',
  },
  {
    id: 'marlowe',
    name: 'Insp. Marlowe',
    role: 'Noir Detective',
    clues: [
      'Wears a tilted classic detective fedora',
      'Carries a gleaming magnifying monocle',
      'Solves midnight mysteries in a trench coat',
    ],
    bgGradient: 'linear-gradient(145deg, #27272A 0%, #3F3F46 100%)',
    accent: '#F59E0B',
    skin: '#FED7AA',
    hair: '#334155',
    outfit: '#A16207',
    accessory: 'fedora',
  },
  {
    id: 'volt',
    name: 'DJ Volt',
    role: 'Synth Star',
    clues: [
      'Wears glowing cyan studio headphones',
      'Rocks neon visor shades over a grin',
      'Drops electric beats at arena concerts',
    ],
    bgGradient: 'linear-gradient(145deg, #3B0764 0%, #6B21A8 100%)',
    accent: '#E879F9',
    skin: '#D97706',
    hair: '#EC4899',
    outfit: '#1E293B',
    accessory: 'headphones',
  },
  {
    id: 'helix',
    name: 'Dr. Helix',
    role: 'Mad Inventor',
    clues: [
      'Wears brass steampunk goggles on forehead',
      'Has wild fluffy silver-white hair',
      'Builds clockwork gadgets in a lab coat',
    ],
    bgGradient: 'linear-gradient(145deg, #064E3B 0%, #065F46 100%)',
    accent: '#4ADE80',
    skin: '#FDBA74',
    hair: '#E2E8F0',
    outfit: '#F1F5F9',
    accessory: 'goggles',
  },
  {
    id: 'pine',
    name: 'Ranger Pine',
    role: 'Trail Guide',
    clues: [
      'Wears a wide-brim forest ranger hat',
      'Ties an amber bandana around the collar',
      'Charts hidden canyons & redwood peaks',
    ],
    bgGradient: 'linear-gradient(145deg, #14532D 0%, #166534 100%)',
    accent: '#86EFAC',
    skin: '#FCD34D',
    hair: '#92400E',
    outfit: '#15803D',
    accessory: 'ranger',
  },
  {
    id: 'solaris',
    name: 'Queen Solaris',
    role: 'Royal Sovereign',
    clues: [
      'Crowned with a ruby-jeweled golden tiara',
      'Draped in a crimson velvet royal cape',
      'Rules the sunlit Golden Citadel',
    ],
    bgGradient: 'linear-gradient(145deg, #4C0519 0%, #881337 100%)',
    accent: '#FB7185',
    skin: '#FED7AA',
    hair: '#451A03',
    outfit: '#BE123C',
    accessory: 'crown',
  },
  {
    id: 'kage',
    name: 'Ninja Kage',
    role: 'Shadow Acrobat',
    clues: [
      'Masked in a midnight hood with gold crest',
      'Only sharp golden eyes peek above the wrap',
      'Dashes silently across moonlit rooftops',
    ],
    bgGradient: 'linear-gradient(145deg, #18181B 0%, #09090B 100%)',
    accent: '#FB923C',
    skin: '#FDBA74',
    hair: '#0F172A',
    outfit: '#1E293B',
    accessory: 'ninja',
  },
];

const PersonaPortrait: React.FC<{ persona: PersonaDef; silhouette?: boolean }> = ({
  persona,
  silhouette = false,
}) => {
  if (silhouette) {
    return (
      <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true">
        <defs>
          <radialGradient id="sil-glow" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor={persona.accent} stopOpacity="0.4" />
            <stop offset="100%" stopColor="#09090F" stopOpacity="0.95" />
          </radialGradient>
        </defs>
        <rect width="120" height="120" rx="18" fill="url(#sil-glow)" />
        <path d="M24 114 C28 84 92 84 96 114 Z" fill="#181822" stroke={persona.accent} strokeWidth="2" />
        <circle cx="60" cy="52" r="24" fill="#181822" stroke={persona.accent} strokeWidth="2" />
        <text
          x="60"
          y="60"
          textAnchor="middle"
          fill={persona.accent}
          fontSize="26"
          fontWeight="900"
          fontFamily="Outfit, sans-serif"
        >
          ?
        </text>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id={`skin-${persona.id}`} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FFF7ED" stopOpacity="0.5" />
          <stop offset="35%" stopColor={persona.skin} />
          <stop offset="100%" stopColor="#B45309" stopOpacity="0.85" />
        </radialGradient>
      </defs>

      {/* Background vignette */}
      <circle cx="60" cy="60" r="54" fill="rgba(255,255,255,0.06)" />

      {/* Shoulders & Outfit */}
      <path
        d="M20 116 C24 82 96 82 100 116 Z"
        fill={persona.outfit}
        stroke="#0F172A"
        strokeWidth="2.5"
      />
      <path d="M46 84 L60 98 L74 84" fill={persona.accent} opacity="0.9" />

      {/* Neck */}
      <rect x="52" y="70" width="16" height="16" rx="6" fill={persona.skin} />

      {/* Back Hair for longer styles */}
      {persona.accessory === 'crown' && (
        <path d="M32 54 C30 80 34 90 42 92 L78 92 C86 90 90 80 88 54 Z" fill={persona.hair} />
      )}

      {/* Sculpted Head */}
      <ellipse
        cx="60"
        cy="54"
        rx="23"
        ry="25"
        fill={persona.skin}
        stroke="#0F172A"
        strokeWidth="2.4"
      />
      <ellipse cx="60" cy="54" rx="22" ry="24" fill={`url(#skin-${persona.id})`} opacity="0.35" />

      {/* Top Hair */}
      {persona.accessory !== 'ninja' && persona.accessory !== 'visor' && (
        <path
          d="M36 50 C36 28 84 28 84 50 C76 38 44 38 36 50 Z"
          fill={persona.hair}
          stroke="#0F172A"
          strokeWidth="2"
        />
      )}

      {/* Eyes & Smile */}
      {persona.accessory === 'ninja' ? (
        <>
          <path d="M36 44 C36 24 84 24 84 44 L84 74 C70 82 50 82 36 74 Z" fill="#18181B" stroke="#000" strokeWidth="2" />
          <rect x="41" y="45" width="38" height="14" rx="7" fill={persona.skin} />
          <circle cx="51" cy="52" r="3" fill="#FACC15" />
          <circle cx="69" cy="52" r="3" fill="#FACC15" />
          <path d="M36 37 L84 37" stroke="#FB923C" strokeWidth="5" />
        </>
      ) : (
        <>
          <circle cx="51" cy="53" r="3.1" fill="#0F172A" />
          <circle cx="69" cy="53" r="3.1" fill="#0F172A" />
          <circle cx="52" cy="52" r="1" fill="#FFFFFF" />
          <circle cx="70" cy="52" r="1" fill="#FFFFFF" />
          <path
            d="M52 65 Q60 71 68 65"
            fill="none"
            stroke="#7C2D12"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </>
      )}

      {/* Signature Accessories */}
      {persona.accessory === 'visor' && (
        <>
          <circle cx="60" cy="52" r="28" fill="none" stroke="#E2E8F0" strokeWidth="4" />
          <rect x="40" y="43" width="40" height="17" rx="8" fill="#FACC15" opacity="0.88" stroke="#0F172A" strokeWidth="2" />
          <line x1="46" y1="48" x2="62" y2="48" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
      {persona.accessory === 'chef' && (
        <>
          <path d="M38 35 C30 16 50 12 60 16 C70 12 90 16 82 35 Z" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.2" />
          <rect x="41" y="32" width="38" height="8" rx="2" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.8" />
          <path d="M47 62 Q54 58 60 62 Q66 58 73 62" fill="none" stroke="#78350F" strokeWidth="3.2" strokeLinecap="round" />
        </>
      )}
      {persona.accessory === 'fedora' && (
        <>
          <ellipse cx="60" cy="36" rx="34" ry="6" fill="#78350F" stroke="#0F172A" strokeWidth="2" />
          <path d="M42 35 L47 16 L73 16 L78 35 Z" fill="#92400E" stroke="#0F172A" strokeWidth="2" />
          <rect x="43" y="30" width="34" height="4" fill="#FACC15" />
          <circle cx="69" cy="53" r="6" fill="rgba(56,189,248,0.28)" stroke="#FACC15" strokeWidth="2" />
        </>
      )}
      {persona.accessory === 'headphones' && (
        <>
          <path d="M33 52 C33 22 87 22 87 52" fill="none" stroke="#38BDF8" strokeWidth="5" strokeLinecap="round" />
          <rect x="28" y="44" width="10" height="20" rx="5" fill="#E879F9" stroke="#0F172A" strokeWidth="2" />
          <rect x="82" y="44" width="10" height="20" rx="5" fill="#E879F9" stroke="#0F172A" strokeWidth="2" />
          <rect x="41" y="48" width="38" height="10" rx="4" fill="#22D3EE" stroke="#0F172A" strokeWidth="1.8" />
        </>
      )}
      {persona.accessory === 'goggles' && (
        <>
          <circle cx="60" cy="28" r="14" fill="#E2E8F0" />
          <circle cx="48" cy="34" r="8" fill="#38BDF8" stroke="#B45309" strokeWidth="3.5" />
          <circle cx="72" cy="34" r="8" fill="#38BDF8" stroke="#B45309" strokeWidth="3.5" />
        </>
      )}
      {persona.accessory === 'ranger' && (
        <>
          <ellipse cx="60" cy="35" rx="36" ry="6" fill="#14532D" stroke="#052E16" strokeWidth="2" />
          <path d="M44 34 L49 18 L71 18 L76 34 Z" fill="#166534" stroke="#052E16" strokeWidth="2" />
          <path d="M46 84 L60 95 L74 84" fill="#F59E0B" />
        </>
      )}
      {persona.accessory === 'crown' && (
        <path
          d="M42 33 L44 16 L54 25 L60 12 L66 25 L76 16 L78 33 Z"
          fill="#FACC15"
          stroke="#713F12"
          strokeWidth="2"
        />
      )}
    </svg>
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
  const [buzzedId, setBuzzedId] = useState<1 | 2 | 3 | 4 | null>(null);
  const [roundRevealed, setRoundRevealed] = useState(false);
  const [statusLine, setStatusLine] = useState('Read the clues & buzz in first!');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPad, setPressedPad] = useState<number | null>(null);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;
  const playersRef = useRef(players);
  playersRef.current = players;

  const setupRound = useCallback((nextRound: number, currentPlayers: DetectivePlayer[]) => {
    const shuffled = [...PERSONAS].sort(() => Math.random() - 0.5);
    const four = shuffled.slice(0, 4);
    const target = four[Math.floor(Math.random() * four.length)];
    setRoundNum(nextRound);
    setChoices(four);
    setSecret(target);
    setCluesShown(1);
    setBuzzedId(null);
    setRoundRevealed(false);
    setPlayers(currentPlayers.map((p) => ({ ...p, lockedOut: false })));
    setStatusLine(`Case #${nextRound}/${TOTAL_ROUNDS} · Buzz in or pick the matching suspect!`);
    soundEngine.playClueReveal();
  }, []);

  useEffect(() => {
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
    setupRound(1, roster);
  }, [matchSeed, playerCount, setupRound]);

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

  // Automatic progressive clue reveal every 2.4 seconds
  useEffect(() => {
    if (result || isPaused || roundRevealed || buzzedId !== null) return;
    if (cluesShown >= 3) return;
    const t = window.setTimeout(() => {
      setCluesShown((c) => Math.min(3, c + 1));
      soundEngine.playClueReveal();
    }, 2400);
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
        window.setTimeout(() => {
          if (roundNum >= TOTAL_ROUNDS) concludeMatch(nextPlayers);
          else setupRound(roundNum + 1, nextPlayers);
        }, 1600);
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
      setStatusLine(`${pl.name} BUZZED IN! Tap the suspect card now!`);
    },
    [buzzedId, roundRevealed]
  );

  const handlePickSuspect = useCallback(
    (picked: PersonaDef) => {
      if (isPausedRef.current || resultRef.current || roundRevealed) return;
      // In 1P mode allow direct click as P1 without needing separate buzz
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
        const pts = Math.max(2, 5 - cluesShown);
        soundEngine.playBuzzCorrect();
        const nextPlayers = playersRef.current.map((p) =>
          p.id === actorId ? { ...p, score: p.score + pts } : p
        );
        setPlayers(nextPlayers);
        setRoundRevealed(true);
        setBuzzedId(null);
        setStatusLine(`${actor.name} NAILED IT! ${secret.name} (+${pts} pts)`);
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
          setStatusLine(`Everyone missed! It was ${secret.name}!`);
          window.setTimeout(() => {
            if (roundNum >= TOTAL_ROUNDS) concludeMatch(nextPlayers);
            else setupRound(roundNum + 1, nextPlayers);
          }, 1600);
        } else {
          setStatusLine(`${actor.name} missed (-1)! Next player can buzz in!`);
        }
      }
    },
    [buzzedId, cluesShown, concludeMatch, playerCount, roundNum, roundRevealed, secret.id, secret.name, setupRound]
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
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-20 w-20 sm:h-24 sm:w-24 flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-xs sm:text-sm">
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[9px] sm:text-[10px] font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-2.5 w-2.5" aria-hidden="true" />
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
        subtitle="Read progressive clues, buzz in first, and pinpoint the mystery character!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-rose-200 shadow-xs">
              <Timer className="h-3 w-3 text-rose-400" />
              Case {roundNum}/{TOTAL_ROUNDS}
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

      {/* Warm Velvet Noir Dossier Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-2 sm:p-4">
        <div
          className="flex h-full w-full max-w-4xl flex-col items-center justify-between rounded-3xl border-2 border-rose-400/35 p-3 sm:p-5 shadow-[0_0_65px_rgba(244,114,182,0.22)]"
          style={{
            background:
              'radial-gradient(circle at 50% 25%, #2D1424 0%, #190C16 64%, #0E070D 100%)',
          }}
        >
          {/* Top Secret Dossier + Progressive Clues */}
          <div className="flex w-full flex-col items-center gap-3 sm:flex-row sm:items-center sm:justify-center">
            <div className="relative h-24 w-24 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-2xl border-2 border-amber-300/65 shadow-[0_8px_24px_rgba(0,0,0,0.6)]">
              <PersonaPortrait persona={secret} silhouette={!roundRevealed} />
              <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                +{cluePoints} PTS
              </span>
            </div>

            <div className="flex flex-1 flex-col gap-1.5 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="inline-flex items-center gap-1 font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-rose-300">
                  <Eye className="h-3.5 w-3.5" />
                  <span>{statusLine}</span>
                </span>
              </div>

              <div className="space-y-1">
                {secret.clues.map((clue, idx) => {
                  const unlocked = roundRevealed || idx < cluesShown;
                  return (
                    <div
                      key={idx}
                      className={`rounded-xl border px-3 py-1.5 text-xs sm:text-sm font-semibold transition-all ${
                        unlocked
                          ? 'border-amber-300/40 bg-black/40 text-amber-50'
                          : 'border-white/10 bg-black/20 text-slate-500'
                      }`}
                    >
                      <span className="mr-2 font-mono text-[11px] font-bold text-rose-300">
                        CLUE {idx + 1}:
                      </span>
                      {unlocked ? clue : 'Revealing shortly...'}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 4 Suspect Portrait Cards */}
          <div className="mt-2 grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3.5">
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
                    background: p.bgGradient,
                    borderColor: isWinnerCard
                      ? '#4ADE80'
                      : canPick
                        ? p.accent
                        : 'rgba(255,255,255,0.16)',
                    boxShadow: isWinnerCard
                      ? '0 0 28px rgba(74, 222, 128, 0.55)'
                      : '0 8px 20px rgba(0,0,0,0.55)',
                  }}
                  className={`group relative flex flex-col items-center rounded-2xl border-2 p-2.5 transition-all ${
                    canPick ? 'hover:-translate-y-1 active:scale-[0.97] cursor-pointer' : 'cursor-default opacity-90'
                  }`}
                >
                  <div className="h-20 w-20 sm:h-24 sm:w-24 overflow-hidden rounded-xl border border-white/15 bg-black/25 p-1">
                    <PersonaPortrait persona={p} />
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                      #{idx + 1}
                    </span>
                    <span className="font-display text-xs sm:text-sm font-extrabold text-white">
                      {p.name}
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-slate-300">{p.role}</span>
                </button>
              );
            })}
          </div>

          {activeBuzzerName && !roundRevealed && (
            <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-500/20 px-4 py-1 font-display text-xs font-extrabold text-amber-200">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{activeBuzzerName}: Tap a suspect card (or press 1–4)!</span>
            </div>
          )}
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
