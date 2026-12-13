import React from 'react';

interface PartyBoxLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  className?: string;
}

interface PartyBoxAppIconProps {
  size?: number;
  className?: string;
}

const SIZE_MAP = {
  sm: 40,
  md: 74,
  lg: 126,
  xl: 168,
};

const EmbossedCrystalCoreSvg: React.FC<{
  px: number;
  uid: string;
  withSquareFrame?: boolean;
  ariaLabel: string;
  className?: string;
}> = ({ px, uid, withSquareFrame = false, ariaLabel, className = '' }) => (
  <svg
    width={px}
    height={px}
    viewBox="0 0 160 160"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label={ariaLabel}
    className={className}
  >
    <defs>
      {/* Play Store / PWA Square Master Frame */}
      <radialGradient id={`sqBg-${uid}`} cx="50%" cy="36%" r="74%">
        <stop offset="0%" stopColor="#5B21B6" />
        <stop offset="50%" stopColor="#28125E" />
        <stop offset="100%" stopColor="#0B051A" />
      </radialGradient>
      <linearGradient id={`sqBezel-${uid}`} x1="10" y1="6" x2="150" y2="154" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFBEB" />
        <stop offset="26%" stopColor="#FDE047" />
        <stop offset="54%" stopColor="#F8FAFC" />
        <stop offset="80%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#B45309" />
      </linearGradient>

      {/* Deeply Embossed Chrome-Gold Halo Ring */}
      <linearGradient id={`halo-${uid}`} x1="20" y1="12" x2="140" y2="148" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="22%" stopColor="#E2E8F0" />
        <stop offset="48%" stopColor="#FDE047" />
        <stop offset="72%" stopColor="#38BDF8" />
        <stop offset="92%" stopColor="#F59E0B" />
        <stop offset="100%" stopColor="#FFFBEB" />
      </linearGradient>
      <linearGradient id={`chassis-${uid}`} x1="80" y1="16" x2="80" y2="144" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#3B4966" />
        <stop offset="48%" stopColor="#182038" />
        <stop offset="100%" stopColor="#070A16" />
      </linearGradient>

      {/* Gold Crown Claws & Socket */}
      <linearGradient id={`crownGold-${uid}`} x1="48" y1="24" x2="112" y2="136" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFBEB" />
        <stop offset="35%" stopColor="#FDE047" />
        <stop offset="70%" stopColor="#F59E0B" />
        <stop offset="100%" stopColor="#78350F" />
      </linearGradient>

      {/* Center Faceted Diamond Core */}
      <radialGradient id={`coreDiamond-${uid}`} cx="36%" cy="28%" r="74%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="28%" stopColor="#E0F2FE" />
        <stop offset="66%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#1D4ED8" />
      </radialGradient>
    </defs>

    {withSquareFrame && (
      <>
        <rect x="6" y="8" width="148" height="148" rx="34" fill="#04010A" opacity="0.7" />
        <rect
          x="6"
          y="6"
          width="148"
          height="148"
          rx="34"
          fill={`url(#sqBg-${uid})`}
          stroke={`url(#sqBezel-${uid})`}
          strokeWidth="4.8"
        />
        <rect
          x="12"
          y="12"
          width="136"
          height="136"
          rx="29"
          stroke="#FFFFFF"
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />
        <ellipse cx="80" cy="44" rx="60" ry="26" fill="#FFFFFF" fillOpacity="0.08" />
      </>
    )}

    {/* Embossed Cast Shadow + Outer Metallic Chrome-Gold Chassis Ring */}
    <circle cx="80" cy="84" r="60" fill="#04020C" fillOpacity="0.75" />
    <circle
      cx="80"
      cy="80"
      r="59"
      fill={`url(#chassis-${uid})`}
      stroke={`url(#halo-${uid})`}
      strokeWidth="5.2"
    />
    <circle cx="80" cy="80" r="52" stroke="#090514" strokeWidth="2.4" />
    <circle
      cx="80"
      cy="80"
      r="50"
      stroke="#FFFFFF"
      strokeOpacity="0.24"
      strokeWidth="1.2"
      strokeDasharray="8 5"
    />

    {/* Embossed Diagonal Brushed-Steel Spokes */}
    <path d="M39 39L121 121M121 39L39 121" stroke="#090514" strokeWidth="7.5" strokeLinecap="round" />
    <path d="M39 39L121 121M121 39L39 121" stroke="#64748B" strokeWidth="3.8" strokeLinecap="round" />
    <path d="M39 38L121 120M121 38L39 120" stroke="#F8FAFC" strokeOpacity="0.48" strokeWidth="1" strokeLinecap="round" />

    {/* Top Wing: 4-Plane Faceted Emerald Crystal (P3) */}
    <g>
      <path d="M80 10L101 44L80 65L59 44L80 10Z" fill="#04020B" opacity="0.65" transform="translate(0 3.5)" />
      <path d="M80 10L101 44L80 65L59 44L80 10Z" fill="#16A34A" stroke="#090514" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M80 13L80 62L62 44L80 13Z" fill="#4ADE80" />
      <path d="M80 13L98 44L80 62V13Z" fill="#15803D" />
      <path d="M80 18L73.5 41L80 50L86.5 41L80 18Z" fill="#DCFCE7" fillOpacity="0.65" />
      <path d="M80 14L69 36L76 40L80 22Z" fill="#FFFFFF" fillOpacity="0.45" />
    </g>

    {/* Bottom Wing: 4-Plane Faceted Topaz Gold Crystal (P4) */}
    <g>
      <path d="M80 150L101 116L80 95L59 116L80 150Z" fill="#04020B" opacity="0.65" transform="translate(0 3.5)" />
      <path d="M80 150L101 116L80 95L59 116L80 150Z" fill="#EAB308" stroke="#090514" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M80 98L80 147L62 116L80 98Z" fill="#FEF08A" />
      <path d="M80 98L98 116L80 147V98Z" fill="#B45309" />
      <path d="M80 106L73.5 117L80 140L86.5 117L80 106Z" fill="#FEF9C3" fillOpacity="0.62" />
    </g>

    {/* Left Wing: 4-Plane Faceted Crimson Ruby Crystal (P1) */}
    <g>
      <path d="M10 80L44 59L65 80L44 101L10 80Z" fill="#04020B" opacity="0.65" transform="translate(0 3.5)" />
      <path d="M10 80L44 59L65 80L44 101L10 80Z" fill="#E11D48" stroke="#090514" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M13 80L44 62L62 80H13Z" fill="#FB7185" />
      <path d="M13 80H62L44 98L13 80Z" fill="#9F1239" />
      <path d="M21 80L42 71.5L53 80L42 88.5L21 80Z" fill="#FFE4E6" fillOpacity="0.56" />
    </g>

    {/* Right Wing: 4-Plane Faceted Cobalt Sapphire Crystal (P2) */}
    <g>
      <path d="M150 80L116 59L95 80L116 101L150 80Z" fill="#04020B" opacity="0.65" transform="translate(0 3.5)" />
      <path d="M150 80L116 59L95 80L116 101L150 80Z" fill="#2563EB" stroke="#090514" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M98 80L116 62L147 80H98Z" fill="#60A5FA" />
      <path d="M98 80H147L116 98L98 80Z" fill="#1E3A8A" />
      <path d="M107 80L118 71.5L139 80L118 88.5L107 80Z" fill="#E0F2FE" fillOpacity="0.56" />
    </g>

    {/* Raised Gold Crown Claws */}
    <path
      d="M52 52L64 58L58 64L52 52ZM108 52L96 58L102 64L108 52ZM52 108L64 102L58 96L52 108ZM108 108L96 102L102 96L108 108Z"
      fill={`url(#crownGold-${uid})`}
      stroke="#090514"
      strokeWidth="2.5"
      strokeLinejoin="round"
    />

    {/* Embossed Center Socket */}
    <circle cx="80" cy="83" r="27" fill="#04020B" opacity="0.72" />
    <circle
      cx="80"
      cy="80"
      r="26"
      fill="#090D1A"
      stroke={`url(#crownGold-${uid})`}
      strokeWidth="3.8"
    />

    {/* 3D Faceted Celestial Diamond Star Core */}
    <path
      d="M80 51L89.5 70.5L109 80L89.5 89.5L80 109L70.5 89.5L51 80L70.5 70.5L80 51Z"
      fill={`url(#coreDiamond-${uid})`}
      stroke="#090514"
      strokeWidth="3"
      strokeLinejoin="round"
    />
    <path d="M80 54L87 72L80 80L73 72L80 54Z" fill="#FFFFFF" fillOpacity="0.85" />
    <path d="M80 80L54 80L73 73L80 80Z" fill="#E0F2FE" fillOpacity="0.7" />
    <path d="M80 80L106 80L87 87L80 80Z" fill="#0284C7" fillOpacity="0.62" />
    <path d="M80 80L87 87L80 106L73 87L80 80Z" fill="#1E40AF" fillOpacity="0.48" />

    {/* Luminous Center Gem Heart */}
    <circle cx="80" cy="80" r="7" fill="#FEF08A" stroke="#090514" strokeWidth="2.4" />
    <circle cx="78" cy="78" r="2.3" fill="#FFFFFF" />

    {!withSquareFrame && (
      <>
        <path d="M29 27L31.5 32.5L37 35L31.5 37.5L29 43L26.5 37.5L21 35L26.5 32.5Z" fill="#FDE047" />
        <path d="M131 27L133.5 31.5L138 34L133.5 36.5L131 41L128.5 36.5L124 34L128.5 31.5Z" fill="#38BDF8" />
      </>
    )}
  </svg>
);

export const PartyBoxAppIcon: React.FC<PartyBoxAppIconProps> = ({
  size = 64,
  className = '',
}) => {
  const uid = React.useId().replace(/:/g, '');
  return (
    <EmbossedCrystalCoreSvg
      px={size}
      uid={`app-${uid}`}
      withSquareFrame
      ariaLabel="Party Box 1-4 Square App Icon"
      className={`drop-shadow-[0_10px_24px_rgba(0,0,0,0.58)] ${className}`}
    />
  );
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
        {/* Prismatic Crystal Star-Core Aura */}
        <div
          aria-hidden="true"
          className="animate-cube-aura absolute inset-0 rounded-full blur-2xl"
          style={{
            background:
              'radial-gradient(circle, rgba(250,204,21,0.46) 0%, rgba(56,189,248,0.36) 46%, rgba(236,72,153,0.24) 68%, rgba(9,5,20,0) 84%)',
          }}
        />
        <EmbossedCrystalCoreSvg
          px={px}
          uid={uid}
          ariaLabel="Party Box 1-4 Embossed Crystal Star-Prism Emblem"
          className="relative drop-shadow-[0_16px_32px_rgba(250,204,21,0.3)]"
        />
      </div>

      {showWordmark && (
        <div className="mt-3 text-center">
          <div className="font-display text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight drop-shadow-[0_4px_24px_rgba(250,204,21,0.38)]">
            <span className="title-crystal-chrome">Party Box</span>{' '}
            <span className="inline-flex items-baseline gap-0.5">
              <span className="text-[#FF4D6D] drop-shadow-[0_2px_12px_rgba(255,59,92,0.65)]">1</span>
              <span className="text-slate-200">-</span>
              <span className="text-[#FDE047] drop-shadow-[0_2px_12px_rgba(250,204,21,0.65)]">4</span>
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold tracking-wide text-amber-100/95">
            <span className="text-[#FF7A96]">P1</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#7CC6FF]">P2</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#70FFB8]">P3</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#FFEF7D]">P4</span>
            <span aria-hidden="true">·</span>
            <span className="text-white/95">Crystal Arcade Hub</span>
          </div>
        </div>
      )}
    </div>
  );
};
