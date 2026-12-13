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
      <radialGradient id={`sqBg-${uid}`} cx="50%" cy="38%" r="74%">
        <stop offset="0%" stopColor="#4C1D95" />
        <stop offset="52%" stopColor="#21104C" />
        <stop offset="100%" stopColor="#090416" />
      </radialGradient>
      <linearGradient id={`sqBezel-${uid}`} x1="10" y1="6" x2="150" y2="154" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFBEB" />
        <stop offset="25%" stopColor="#FDE047" />
        <stop offset="50%" stopColor="#F8FAFC" />
        <stop offset="76%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#D97706" />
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

      {/* Vivid Balanced Jewel Gradients for All 4 Player Colors */}
      <linearGradient id={`greenArm-${uid}`} x1="57" y1="8" x2="103" y2="66" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#86EFAC" />
        <stop offset="50%" stopColor="#22C55E" />
        <stop offset="100%" stopColor="#15803D" />
      </linearGradient>
      <linearGradient id={`yellowArm-${uid}`} x1="57" y1="94" x2="103" y2="154" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FEF08A" />
        <stop offset="52%" stopColor="#FACC15" />
        <stop offset="100%" stopColor="#D97706" />
      </linearGradient>
      <linearGradient id={`redArm-${uid}`} x1="6" y1="57" x2="66" y2="103" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FF8FA3" />
        <stop offset="50%" stopColor="#FF2E54" />
        <stop offset="100%" stopColor="#9F1239" />
      </linearGradient>
      <linearGradient id={`blueArm-${uid}`} x1="94" y1="57" x2="154" y2="103" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#93C5FD" />
        <stop offset="50%" stopColor="#2563EB" />
        <stop offset="100%" stopColor="#1E40AF" />
      </linearGradient>

      {/* Gold Crown Claws & Socket */}
      <linearGradient id={`crownGold-${uid}`} x1="48" y1="24" x2="112" y2="136" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFBEB" />
        <stop offset="35%" stopColor="#FDE047" />
        <stop offset="70%" stopColor="#F59E0B" />
        <stop offset="100%" stopColor="#92400E" />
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
        <rect x="6" y="8" width="148" height="148" rx="34" fill="#04010A" opacity="0.72" />
        <rect
          x="6"
          y="6"
          width="148"
          height="148"
          rx="34"
          fill={`url(#sqBg-${uid})`}
          stroke={`url(#sqBezel-${uid})`}
          strokeWidth="4.6"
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
        <ellipse cx="80" cy="42" rx="58" ry="24" fill="#FFFFFF" fillOpacity="0.08" />
      </>
    )}

    {/* Embossed Cast Shadow + Outer Metallic Chrome-Gold Chassis Ring */}
    <circle cx="80" cy="83.5" r="57.5" fill="#04020C" fillOpacity="0.75" />
    <circle
      cx="80"
      cy="80"
      r="56.5"
      fill={`url(#chassis-${uid})`}
      stroke={`url(#halo-${uid})`}
      strokeWidth="4.8"
    />
    <circle cx="80" cy="80" r="49.5" stroke="#090514" strokeWidth="2.2" />
    <circle
      cx="80"
      cy="80"
      r="47.5"
      stroke="#FFFFFF"
      strokeOpacity="0.24"
      strokeWidth="1.1"
      strokeDasharray="8 5"
    />

    {/* Embossed Diagonal Brushed-Steel Spokes */}
    <path d="M40 40L120 120M120 40L40 120" stroke="#090514" strokeWidth="7" strokeLinecap="round" />
    <path d="M40 40L120 120M120 40L40 120" stroke="#64748B" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M40 39L120 119M120 39L40 119" stroke="#F8FAFC" strokeOpacity="0.48" strokeWidth="1" strokeLinecap="round" />

    {/* Top Wing: 4-Plane Faceted Emerald Green Crystal (P3) */}
    <g>
      <path d="M80 7L103 44L80 66L57 44L80 7Z" fill="#04020B" opacity="0.65" transform="translate(0 3)" />
      <path d="M80 7L103 44L80 66L57 44L80 7Z" fill={`url(#greenArm-${uid})`} stroke="#090514" strokeWidth="3.2" strokeLinejoin="round" />
      <path d="M80 10L80 63L60 44L80 10Z" fill="#4ADE80" />
      <path d="M80 10L100 44L80 63V10Z" fill="#16A34A" />
      <path d="M80 16L73 41L80 51L87 41L80 16Z" fill="#DCFCE7" fillOpacity="0.72" />
      {/* Crisp Crest Star Glint */}
      <path d="M80 23L81.8 29.2L88 31L81.8 32.8L80 39L78.2 32.8L72 31L78.2 29.2Z" fill="#FFFFFF" fillOpacity="0.92" />
    </g>

    {/* Bottom Wing: 4-Plane Faceted Solar Yellow Crystal (P4) */}
    <g>
      <path d="M80 153L103 116L80 94L57 116L80 153Z" fill="#04020B" opacity="0.65" transform="translate(0 3)" />
      <path d="M80 153L103 116L80 94L57 116L80 153Z" fill={`url(#yellowArm-${uid})`} stroke="#090514" strokeWidth="3.2" strokeLinejoin="round" />
      <path d="M80 97L80 150L60 116L80 97Z" fill="#FEF08A" />
      <path d="M80 97L100 116L80 150V97Z" fill="#EAB308" />
      <path d="M80 107L73 117L80 142L87 117L80 107Z" fill="#FEF9C3" fillOpacity="0.76" />
      {/* Crisp Crest Star Glint */}
      <path d="M80 121L81.8 127.2L88 129L81.8 130.8L80 137L78.2 130.8L72 129L78.2 127.2Z" fill="#FFFFFF" fillOpacity="0.92" />
    </g>

    {/* Left Wing: 4-Plane Faceted Crimson Red Crystal (P1) */}
    <g>
      <path d="M7 80L44 57L66 80L44 103L7 80Z" fill="#04020B" opacity="0.65" transform="translate(0 3)" />
      <path d="M7 80L44 57L66 80L44 103L7 80Z" fill={`url(#redArm-${uid})`} stroke="#090514" strokeWidth="3.2" strokeLinejoin="round" />
      <path d="M10 80L44 60L63 80H10Z" fill="#FF6B84" />
      <path d="M10 80H63L44 100L10 80Z" fill="#E11D48" />
      <path d="M18 80L42 71L54 80L42 89L18 80Z" fill="#FFE4E6" fillOpacity="0.66" />
      {/* Crisp Crest Star Glint */}
      <path d="M31 72L32.8 78.2L39 80L32.8 81.8L31 88L29.2 81.8L23 80L29.2 78.2Z" fill="#FFFFFF" fillOpacity="0.92" />
    </g>

    {/* Right Wing: 4-Plane Faceted Cobalt Blue Crystal (P2) */}
    <g>
      <path d="M153 80L116 57L94 80L116 103L153 80Z" fill="#04020B" opacity="0.65" transform="translate(0 3)" />
      <path d="M153 80L116 57L94 80L116 103L153 80Z" fill={`url(#blueArm-${uid})`} stroke="#090514" strokeWidth="3.2" strokeLinejoin="round" />
      <path d="M97 80L116 60L150 80H97Z" fill="#60A5FA" />
      <path d="M97 80H150L116 100L97 80Z" fill="#1D4ED8" />
      <path d="M106 80L118 71L142 80L118 89L106 80Z" fill="#E0F2FE" fillOpacity="0.68" />
      {/* Crisp Crest Star Glint */}
      <path d="M129 72L130.8 78.2L137 80L130.8 81.8L129 88L127.2 81.8L121 80L127.2 78.2Z" fill="#FFFFFF" fillOpacity="0.92" />
    </g>

    {/* Raised Gold Crown Claws */}
    <path
      d="M52 52L64 58L58 64L52 52ZM108 52L96 58L102 64L108 52ZM52 108L64 102L58 96L52 108ZM108 108L96 102L102 96L108 108Z"
      fill={`url(#crownGold-${uid})`}
      stroke="#090514"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />

    {/* Embossed Center Socket */}
    <circle cx="80" cy="82.5" r="26" fill="#04020B" opacity="0.72" />
    <circle
      cx="80"
      cy="80"
      r="25"
      fill="#090D1A"
      stroke={`url(#crownGold-${uid})`}
      strokeWidth="3.6"
    />

    {/* 3D Faceted Celestial Diamond Star Core */}
    <path
      d="M80 51.5L89.2 70.8L108.5 80L89.2 89.2L80 108.5L70.8 89.2L51.5 80L70.8 70.8L80 51.5Z"
      fill={`url(#coreDiamond-${uid})`}
      stroke="#090514"
      strokeWidth="2.8"
      strokeLinejoin="round"
    />
    <path d="M80 54.5L87 72L80 80L73 72L80 54.5Z" fill="#FFFFFF" fillOpacity="0.88" />
    <path d="M80 80L54.5 80L73 73L80 80Z" fill="#E0F2FE" fillOpacity="0.72" />
    <path d="M80 80L105.5 80L87 87L80 80Z" fill="#0284C7" fillOpacity="0.62" />
    <path d="M80 80L87 87L80 105.5L73 87L80 80Z" fill="#1E40AF" fillOpacity="0.48" />

    {/* Luminous Center Gem Heart */}
    <circle cx="80" cy="80" r="6.8" fill="#FEF08A" stroke="#090514" strokeWidth="2.3" />
    <circle cx="78" cy="78" r="2.3" fill="#FFFFFF" />

    {/* Balanced 4-Corner Star Accents (Visible on Both Hero Emblem & Header Icon) */}
    <g>
      {/* Top-Left Emerald-Mint Star */}
      <path
        d="M27 18.5L29.5 24.5L35.5 27L29.5 29.5L27 35.5L24.5 29.5L18.5 27L24.5 24.5Z"
        fill="#4ADE80"
        stroke="#090514"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="27" cy="27" r="1.8" fill="#FFFFFF" />

      {/* Top-Right Sapphire-Blue Star */}
      <path
        d="M133 18.5L135.5 24.5L141.5 27L135.5 29.5L133 35.5L130.5 29.5L124.5 27L130.5 24.5Z"
        fill="#60A5FA"
        stroke="#090514"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="133" cy="27" r="1.8" fill="#FFFFFF" />

      {/* Bottom-Left Crimson-Red Star */}
      <path
        d="M27 124.5L29.5 130.5L35.5 133L29.5 135.5L27 141.5L24.5 135.5L18.5 133L24.5 130.5Z"
        fill="#FF5C7C"
        stroke="#090514"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="27" cy="133" r="1.8" fill="#FFFFFF" />

      {/* Bottom-Right Solar-Yellow Star */}
      <path
        d="M133 124.5L135.5 130.5L141.5 133L135.5 135.5L133 141.5L130.5 135.5L124.5 133L130.5 130.5Z"
        fill="#FDE047"
        stroke="#090514"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="133" cy="133" r="1.8" fill="#FFFFFF" />
    </g>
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
