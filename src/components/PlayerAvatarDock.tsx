import React, { useId } from 'react';
import { Crown, RotateCcw } from 'lucide-react';
import { GameModeId, LobbyWinScores } from '../data/games';

interface PlayerAvatarDockProps {
  selectedMode: GameModeId;
  lobbyScores: LobbyWinScores;
  onResetScores: () => void;
  bottomOffsetPx?: number;
}

type AvatarTheme = 'red' | 'blue' | 'green' | 'gold' | 'ai';

const THEME_PALETTE: Record<
  AvatarTheme,
  {
    headLight: string;
    headMid: string;
    headDark: string;
    bodyLight: string;
    bodyDark: string;
    rim: string;
    glow: string;
    tagBg: string;
    tagText: string;
    label: string;
  }
> = {
  red: {
    headLight: '#FF8FA3',
    headMid: '#FF2E54',
    headDark: '#880E27',
    bodyLight: '#FF4769',
    bodyDark: '#99112C',
    rim: '#FFE4E8',
    glow: 'rgba(255, 59, 92, 0.5)',
    tagBg: '#881337',
    tagText: '#FFFFFF',
    label: 'P1',
  },
  blue: {
    headLight: '#8CC8FF',
    headMid: '#257CFF',
    headDark: '#0C3585',
    bodyLight: '#3B8DFF',
    bodyDark: '#0E3F99',
    rim: '#E0F2FE',
    glow: 'rgba(45, 140, 255, 0.5)',
    tagBg: '#1E3A8A',
    tagText: '#FFFFFF',
    label: 'P2',
  },
  green: {
    headLight: '#7BFFB5',
    headMid: '#18C964',
    headDark: '#065F2E',
    bodyLight: '#22D66E',
    bodyDark: '#087037',
    rim: '#DCFCE7',
    glow: 'rgba(34, 197, 94, 0.48)',
    tagBg: '#064E3B',
    tagText: '#FFFFFF',
    label: 'P3',
  },
  gold: {
    headLight: '#FFF08A',
    headMid: '#F5B700',
    headDark: '#8A5200',
    bodyLight: '#EAB308',
    bodyDark: '#7C4300',
    rim: '#FEF9C3',
    glow: 'rgba(250, 204, 21, 0.52)',
    tagBg: '#78350F',
    tagText: '#FEF9C3',
    label: 'P4',
  },
  ai: {
    headLight: '#BAE6FD',
    headMid: '#06B6D4',
    headDark: '#164E63',
    bodyLight: '#334155',
    bodyDark: '#0F172A',
    rim: '#67E8F9',
    glow: 'rgba(34, 211, 238, 0.48)',
    tagBg: '#0F172A',
    tagText: '#67E8F9',
    label: 'AI',
  },
};

const BustAvatarSvg: React.FC<{
  theme: AvatarTheme;
  score?: number;
  showScoreOnBody?: boolean;
  isAi?: boolean;
  sizeClass?: string;
}> = ({ theme, score = 0, showScoreOnBody = true, isAi = false, sizeClass = 'h-12 w-12 sm:h-16 sm:w-16' }) => {
  const uid = useId().replace(/:/g, '');
  const pal = THEME_PALETTE[theme];

  return (
    <svg viewBox="0 0 88 92" className={sizeClass} aria-hidden="true">
      <defs>
        <radialGradient id={`head-${uid}`} cx="36%" cy="30%" r="68%">
          <stop offset="0%" stopColor={pal.headLight} />
          <stop offset="55%" stopColor={pal.headMid} />
          <stop offset="100%" stopColor={pal.headDark} />
        </radialGradient>
        <linearGradient id={`body-${uid}`} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor={pal.bodyLight} />
          <stop offset="100%" stopColor={pal.bodyDark} />
        </linearGradient>
        <filter id={`drop-${uid}`} x="-20%" y="-20%" width="140%" height="145%">
          <feDropShadow dx="0" dy="4" stdDeviation="3.5" floodColor="#090B14" floodOpacity="0.6" />
        </filter>
      </defs>

      <g filter={`url(#drop-${uid})`}>
        {/* Shoulders / Bust Torso */}
        <path
          d="M11 84C11 63 24 51 44 51C64 51 77 63 77 84C77 87.5 74 90 70 90H18C14 90 11 87.5 11 84Z"
          fill={`url(#body-${uid})`}
          stroke={pal.rim}
          strokeWidth="2.8"
        />
        {/* Metallic Collar Rim */}
        <path
          d="M28 53Q44 62 60 53"
          fill="none"
          stroke={pal.rim}
          strokeWidth="2.2"
          strokeOpacity="0.7"
          strokeLinecap="round"
        />

        {/* Head Silhouette */}
        {isAi ? (
          <>
            {/* AI Bot Antenna */}
            <line x1="44" y1="6" x2="44" y2="15" stroke={pal.rim} strokeWidth="3" strokeLinecap="round" />
            <circle cx="44" cy="5.5" r="4" fill="#67E8F9" stroke="#FFFFFF" strokeWidth="1.5" />
            {/* Sleek Rounded Bot Helmet */}
            <rect
              x="21"
              y="14"
              width="46"
              height="40"
              rx="18"
              fill={`url(#head-${uid})`}
              stroke={pal.rim}
              strokeWidth="2.8"
            />
            {/* Glowing AI Visor */}
            <rect x="27" y="26" width="34" height="14" rx="7" fill="#090D16" stroke="#67E8F9" strokeWidth="1.5" />
            <circle cx="37" cy="33" r="3.2" fill="#22D3EE" />
            <circle cx="51" cy="33" r="3.2" fill="#22D3EE" />
          </>
        ) : (
          <>
            {/* Expressive Player Head */}
            <circle
              cx="44"
              cy="32"
              r="21"
              fill={`url(#head-${uid})`}
              stroke={pal.rim}
              strokeWidth="2.8"
            />
            {/* Glossy Top Specular */}
            <ellipse cx="37" cy="21" rx="8.5" ry="4.2" transform="rotate(-18 37 21)" fill="#FFFFFF" fillOpacity="0.45" />
            {/* Cheerful Arcade Eyes */}
            <ellipse cx="37.5" cy="32" rx="3.4" ry="4.4" fill="#0F172A" />
            <ellipse cx="50.5" cy="32" rx="3.4" ry="4.4" fill="#0F172A" />
            <circle cx="36.3" cy="30.4" r="1.4" fill="#FFFFFF" />
            <circle cx="49.3" cy="30.4" r="1.4" fill="#FFFFFF" />
            {/* Confident Smile */}
            <path
              d="M38.5 40Q44 44.5 49.5 40"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </>
        )}

        {/* Bold White Win Points Centered on Body */}
        {showScoreOnBody && (
          <>
            <text
              x="44"
              y="79"
              textAnchor="middle"
              fill="#090D16"
              fillOpacity="0.55"
              fontFamily="Outfit, ui-sans-serif, system-ui, sans-serif"
              fontWeight="900"
              fontSize="23"
            >
              {score}
            </text>
            <text
              x="44"
              y="77.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontFamily="Outfit, ui-sans-serif, system-ui, sans-serif"
              fontWeight="900"
              fontSize="23"
            >
              {score}
            </text>
          </>
        )}
      </g>
    </svg>
  );
};

interface AvatarCardItem {
  key: string;
  label: string;
  score: number;
  themes: AvatarTheme[];
  isAi?: boolean;
}

export const PlayerAvatarDock: React.FC<PlayerAvatarDockProps> = ({
  selectedMode,
  lobbyScores,
  onResetScores,
  bottomOffsetPx = 0,
}) => {
  let items: AvatarCardItem[] = [];

  if (selectedMode === '1p') {
    items = [
      { key: 'p1', label: 'P1', score: lobbyScores.solo.player, themes: ['red'] },
      { key: 'ai', label: 'AI Bot', score: lobbyScores.solo.ai, themes: ['ai'], isAi: true },
    ];
  } else if (selectedMode === '2p') {
    items = [
      { key: 'p1', label: 'P1', score: lobbyScores.p2[1], themes: ['red'] },
      { key: 'p2', label: 'P2', score: lobbyScores.p2[2], themes: ['blue'] },
    ];
  } else if (selectedMode === '3p') {
    items = [
      { key: 'p1', label: 'P1', score: lobbyScores.p3[1], themes: ['red'] },
      { key: 'p2', label: 'P2', score: lobbyScores.p3[2], themes: ['blue'] },
      { key: 'p3', label: 'P3', score: lobbyScores.p3[3], themes: ['green'] },
    ];
  } else if (selectedMode === '2v2') {
    items = [
      { key: 'teamA', label: 'Team Red', score: lobbyScores.team2v2.teamA, themes: ['red', 'green'] },
      { key: 'teamB', label: 'Team Blue', score: lobbyScores.team2v2.teamB, themes: ['blue', 'gold'] },
    ];
  } else {
    items = [
      { key: 'p1', label: 'P1', score: lobbyScores.p4[1], themes: ['red'] },
      { key: 'p2', label: 'P2', score: lobbyScores.p4[2], themes: ['blue'] },
      { key: 'p3', label: 'P3', score: lobbyScores.p4[3], themes: ['green'] },
      { key: 'p4', label: 'P4', score: lobbyScores.p4[4], themes: ['gold'] },
    ];
  }

  const maxScore = Math.max(...items.map((i) => i.score));
  const hasAnyScore = maxScore > 0;
  const isSplitEdge = selectedMode === '1p' || selectedMode === '2p' || selectedMode === '2v2';

  const renderAvatar = (item: AvatarCardItem) => {
    const isLeader = hasAnyScore && item.score === maxScore;
    const primaryPal = THEME_PALETTE[item.themes[0]];

    return (
      <div
        key={item.key}
        title={`${item.label}: ${item.score} wins`}
        className="pointer-events-auto relative flex flex-col items-center select-none"
      >
        {/* Golden Crown & Live Leader Glow */}
        {isLeader && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-1 z-0 rounded-full bg-amber-400/25 blur-md animate-pulse"
            />
            <div className="absolute -top-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-amber-200 bg-gradient-to-b from-amber-300 to-amber-500 p-1 shadow-[0_0_16px_rgba(251,191,36,0.9)]">
              <Crown className="h-3 w-3 text-amber-950" aria-hidden="true" />
            </div>
          </>
        )}

        {/* Golden or Color Aura Behind Leading Avatar */}
        <div
          className="relative z-10 flex items-end justify-center rounded-2xl transition-transform duration-200"
          style={{
            filter: isLeader
              ? 'drop-shadow(0 0 16px rgba(251, 191, 36, 0.85))'
              : `drop-shadow(0 6px 12px ${primaryPal.glow})`,
            transform: isLeader ? 'translateY(-3px) scale(1.04)' : undefined,
          }}
        >
          {item.themes.length === 2 ? (
            /* Paired 2v2 Layered Duo Avatars with Bold Team Win Count Centered Front */
            <div className="relative flex items-end justify-center px-1">
              <div className="-mr-4 scale-90 opacity-95">
                <BustAvatarSvg
                  theme={item.themes[1]}
                  showScoreOnBody={false}
                  sizeClass="h-11 w-11 sm:h-14 sm:w-14"
                />
              </div>
              <div className="relative z-10">
                <BustAvatarSvg
                  theme={item.themes[0]}
                  score={item.score}
                  showScoreOnBody={true}
                  sizeClass="h-12 w-12 sm:h-16 sm:w-16"
                />
              </div>
            </div>
          ) : (
            <BustAvatarSvg
              theme={item.themes[0]}
              score={item.score}
              showScoreOnBody={true}
              isAi={item.isAi}
              sizeClass="h-12 w-12 sm:h-16 sm:w-16"
            />
          )}
        </div>

        {/* Crisp Metallic-Rim Label Plate Under Bust */}
        <span
          className="relative z-20 -mt-1.5 rounded-full border border-white/75 px-2.5 py-0.5 font-display text-[10px] sm:text-[11px] font-extrabold tracking-wide shadow-[0_4px_10px_rgba(0,0,0,0.6)] whitespace-nowrap"
          style={{
            backgroundColor: primaryPal.tagBg,
            color: primaryPal.tagText,
          }}
        >
          {item.label}
        </span>
      </div>
    );
  };

  return (
    <div
      style={{ position: 'fixed', bottom: `calc(${bottomOffsetPx}px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))`, left: 0, right: 0, zIndex: 40, pointerEvents: 'none' }}
      aria-label="Pinned player win-points avatar dock"
      className="bg-gradient-to-t from-[#11061E]/95 via-[#180929]/78 to-transparent pt-5"
    >
      <div className="mx-auto flex w-full max-w-6xl items-end justify-between px-3 pb-2 sm:px-6 sm:pb-2.5">
        {isSplitEdge ? (
          <>
            {/* Left Side Player / Team */}
            <div className="flex items-end">{renderAvatar(items[0])}</div>

            {/* Subtle Center Reset Control */}
            <div className="pointer-events-auto mb-1 flex flex-col items-center">
              <button
                type="button"
                onClick={onResetScores}
                disabled={!hasAnyScore}
                title="Reset session scores"
                aria-label="Reset session scores"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-[#121628]/95 text-slate-300 shadow-lg backdrop-blur-md transition-all hover:scale-105 hover:border-rose-400 hover:bg-rose-950/70 hover:text-rose-200 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Right Side Player / Team / AI */}
            <div className="flex items-end">{renderAvatar(items[1])}</div>
          </>
        ) : (
          /* 3P & 4P Evenly Spaced Bottom Avatar Bar + Corner Reset Icon */
          <>
            <div className="flex flex-1 items-end justify-evenly gap-1 sm:gap-4 pr-2">
              {items.map(renderAvatar)}
            </div>

            <div className="pointer-events-auto mb-1 shrink-0">
              <button
                type="button"
                onClick={onResetScores}
                disabled={!hasAnyScore}
                title="Reset session scores"
                aria-label="Reset session scores"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-[#121628]/95 text-slate-300 shadow-lg backdrop-blur-md transition-all hover:scale-105 hover:border-rose-400 hover:bg-rose-950/70 hover:text-rose-200 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
