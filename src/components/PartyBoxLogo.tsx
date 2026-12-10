import React from 'react';

interface PartyBoxLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 36,
  md: 64,
  lg: 112,
  xl: 148,
};

export const PartyBoxLogo: React.FC<PartyBoxLogoProps> = ({
  size = 'lg',
  showWordmark = true,
  className = '',
}) => {
  const px = SIZE_MAP[size];
  const uid = React.useId().replace(/:/g, '');

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      <div className="relative flex items-center justify-center">
        {/* Neon-blue + violet aura behind the cube */}
        <div
          aria-hidden="true"
          className="animate-cube-aura absolute inset-0 rounded-full blur-2xl"
          style={{
            background:
              'radial-gradient(circle, rgba(56,189,248,0.45) 0%, rgba(139,92,246,0.28) 52%, rgba(9,5,20,0) 78%)',
          }}
        />
        <svg
          width={px}
          height={px}
          viewBox="0 0 160 160"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="Party Box 1-4 glowing cube logo"
          className="relative drop-shadow-[0_12px_28px_rgba(45,140,255,0.35)]"
        >
          <defs>
            <linearGradient id={`frame-${uid}`} x1="20" y1="14" x2="140" y2="146" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="30%" stopColor="#38BDF8" />
              <stop offset="68%" stopColor="#A855F7" />
              <stop offset="100%" stopColor="#FACC15" />
            </linearGradient>
            <linearGradient id={`topFace-${uid}`} x1="80" y1="14" x2="80" y2="78" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#312468" />
              <stop offset="100%" stopColor="#161036" />
            </linearGradient>
            <linearGradient id={`leftFace-${uid}`} x1="24" y1="48" x2="80" y2="144" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#261B56" />
              <stop offset="100%" stopColor="#100B29" />
            </linearGradient>
            <linearGradient id={`rightFace-${uid}`} x1="80" y1="48" x2="136" y2="144" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1E1547" />
              <stop offset="100%" stopColor="#0C0720" />
            </linearGradient>
            <linearGradient id={`crystalSheen-${uid}`} x1="28" y1="20" x2="128" y2="126" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
              <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Outer Isometric Cube Body with Metallic Bevel */}
          {/* Top Face */}
          <path
            d="M80 14L138 46L80 78L22 46L80 14Z"
            fill={`url(#topFace-${uid})`}
            stroke={`url(#frame-${uid})`}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          {/* Left Face */}
          <path
            d="M22 46L80 78V144L22 112V46Z"
            fill={`url(#leftFace-${uid})`}
            stroke={`url(#frame-${uid})`}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          {/* Right Face */}
          <path
            d="M138 46L80 78V144L138 112V46Z"
            fill={`url(#rightFace-${uid})`}
            stroke={`url(#frame-${uid})`}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />

          {/* Top Face: 1 (Red) & 2 (Blue) Split Crystal Tiles */}
          <path d="M80 23L54 37.5L80 52L106 37.5L80 23Z" fill="#FF3B5C" fillOpacity="0.16" />
          {/* Quadrant 1 (Red) on Top-Left */}
          <path
            d="M77 21L35 44.5L56 56L77 44.5V21Z"
            fill="#FF3B5C"
            stroke="#FFC2CD"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Quadrant 2 (Blue) on Top-Right */}
          <path
            d="M83 21L125 44.5L104 56L83 44.5V21Z"
            fill="#2D8CFF"
            stroke="#BAE6FD"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />

          <path
            d="M80 48L57 60.5L80 73L103 60.5L80 48Z"
            fill="#0F0B26"
            stroke="#38BDF8"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />

          {/* Left Front Panel: 3 (Green) */}
          <path
            d="M31 60L71 82V131L31 109V60Z"
            fill="#22C55E"
            fillOpacity="0.94"
            stroke="#BBF7D0"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />

          {/* Right Front Panel: 4 (Yellow) */}
          <path
            d="M129 60L89 82V131L129 109V60Z"
            fill="#FACC15"
            fillOpacity="0.96"
            stroke="#FEF9C3"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />

          {/* Crystal Specular Facet Overlay */}
          <path d="M80 14L138 46L80 78L22 46L80 14Z" fill={`url(#crystalSheen-${uid})`} />

          {/* Crisp Metallic Center Energy Core */}
          <circle cx="80" cy="78" r="8" fill="#0B0718" stroke="#E2E8F0" strokeWidth="2.5" />
          <circle cx="80" cy="78" r="3.4" fill="#38BDF8" />
          <circle cx="78.8" cy="76.8" r="1.4" fill="#FFFFFF" />

          {/* Numbers 1, 2, 3, 4 */}
          <text
            x="58"
            y="43"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="Outfit, sans-serif"
            fontWeight="800"
            fontSize="16"
          >
            1
          </text>
          <text
            x="102"
            y="43"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="Outfit, sans-serif"
            fontWeight="800"
            fontSize="16"
          >
            2
          </text>
          <text
            x="51"
            y="104"
            textAnchor="middle"
            fill="#052E16"
            fontFamily="Outfit, sans-serif"
            fontWeight="800"
            fontSize="24"
          >
            3
          </text>
          <text
            x="109"
            y="104"
            textAnchor="middle"
            fill="#422006"
            fontFamily="Outfit, sans-serif"
            fontWeight="800"
            fontSize="24"
          >
            4
          </text>
        </svg>
      </div>

      {showWordmark && (
        <div className="mt-3 text-center">
          <div className="font-display text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_18px_rgba(56,189,248,0.45)]">
            Party Box{' '}
            <span className="inline-flex items-baseline gap-0.5">
              <span className="text-[#FF3B5C]">1</span>
              <span className="text-slate-400">-</span>
              <span className="text-[#FACC15]">4</span>
            </span>
          </div>
          <div className="mt-1 flex items-center justify-center gap-2 text-xs sm:text-sm font-medium text-sky-200/80">
            <span className="text-[#FF6B84]">P1</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#60A5FA]">P2</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#4ADE80]">P3</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#FDE047]">P4</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-300">Arcade Party Hub</span>
          </div>
        </div>
      )}
    </div>
  );
};
