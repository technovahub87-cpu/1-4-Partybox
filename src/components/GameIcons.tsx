import React from 'react';
import { GameId } from '../data/games';

interface GameIconProps {
  id: GameId;
  className?: string;
}

export const GameIcon: React.FC<GameIconProps> = ({
  id,
  className = 'w-full h-full',
}) => {
  const uid = React.useId().replace(/:/g, '');

  switch (id) {
    case 'spinner-war':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id={`sw-${uid}`} cx="50%" cy="54%" r="68%">
              <stop offset="0%" stopColor="#BE123C" />
              <stop offset="55%" stopColor="#6D1032" />
              <stop offset="100%" stopColor="#260617" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#sw-${uid})`} />
          <ellipse cx="160" cy="98" rx="134" ry="70" fill="#3B071E" stroke="#F59E0B" strokeWidth="4" />
          <ellipse cx="160" cy="98" rx="96" ry="48" fill="#4C0A26" stroke="#FB7185" strokeWidth="2" strokeDasharray="10 6" />
          <ellipse cx="160" cy="98" rx="44" ry="22" fill="#7F1D1D" stroke="#FDE047" strokeWidth="2" />
          <path d="M52 80C44 62 60 44 82 42" stroke="#FDE047" strokeWidth="3.5" strokeLinecap="round" />
          <g transform="translate(102 88)">
            <circle r="33" fill="#FF3B5C" fillOpacity="0.35" stroke="#FDA4AF" strokeWidth="3" />
            <path d="M0 -30L11 -10L30 0L11 10L0 30L-11 10L-30 0L-11 -10L0 -30Z" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" />
            <circle r="11" fill="#450A0A" stroke="#FACC15" strokeWidth="2.5" />
            <circle r="4.5" fill="#FFFFFF" />
          </g>
          <path d="M266 112C274 130 258 148 236 150" stroke="#38BDF8" strokeWidth="3.5" strokeLinecap="round" />
          <g transform="translate(216 98)">
            <circle r="30" fill="#F59E0B" fillOpacity="0.35" stroke="#FDE047" strokeWidth="3" />
            <path d="M0 -28L12 -8L28 0L12 8L0 28L-12 8L-28 0L-12 -8L0 -28Z" fill="#2D8CFF" stroke="#FDE047" strokeWidth="2.2" strokeLinejoin="round" />
            <circle r="10" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.2" />
            <circle r="4" fill="#FACC15" />
          </g>
          <g transform="translate(160 92)">
            <path d="M0 -26L6 -7L24 -14L10 1L26 12L6 10L2 28L-6 10L-26 13L-10 0L-22 -15L-5 -7L0 -26Z" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.5" />
            <circle r="7" fill="#FFFFFF" />
          </g>
        </svg>
      );

    case 'paint-fight':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`pf-${uid}`} x1="0" y1="0" x2="320" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="50%" stopColor="#0284C7" />
              <stop offset="100%" stopColor="#0369A1" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#pf-${uid})`} />
          <path d="M0 45H320M0 90H320M0 135H320M64 0V180M128 0V180M192 0V180M256 0V180" stroke="#E0F2FE" strokeOpacity="0.22" strokeWidth="1.8" />
          <path d="M36 42C66 14 128 24 126 62C124 94 88 106 54 96C26 88 14 62 36 42Z" fill="#FF3B5C" stroke="#FFE4E6" strokeWidth="2.5" />
          <circle cx="140" cy="40" r="10" fill="#FF3B5C" />
          <circle cx="32" cy="112" r="8" fill="#FF3B5C" />
          <path d="M184 28C226 12 288 34 282 78C276 112 224 116 192 94C166 74 160 40 184 28Z" fill="#FACC15" stroke="#FEF9C3" strokeWidth="2.5" />
          <circle cx="164" cy="36" r="8" fill="#FACC15" />
          <circle cx="294" cy="96" r="9" fill="#FACC15" />
          <path d="M46 116C84 96 144 108 144 142C144 172 90 174 56 158C26 144 22 128 46 116Z" fill="#22C55E" stroke="#DCFCE7" strokeWidth="2.5" />
          <circle cx="158" cy="150" r="8" fill="#22C55E" />
          <path d="M196 106C236 92 284 116 274 150C264 176 206 176 184 152C168 134 172 114 196 106Z" fill="#A855F7" stroke="#F3E8FF" strokeWidth="2.5" />
          <g transform="translate(160 90) rotate(-28)">
            <rect x="-36" y="-15" width="72" height="30" rx="12" fill="#FFFFFF" stroke="#0F172A" strokeWidth="3" />
            <rect x="-12" y="-15" width="24" height="30" fill="#FF3B5C" />
            <rect x="12" y="-15" width="24" height="30" rx="8" fill="#FACC15" />
            <path d="M0 15V44" stroke="#F8FAFC" strokeWidth="6" strokeLinecap="round" />
            <rect x="-7" y="42" width="14" height="24" rx="5" fill="#0F172A" />
          </g>
        </svg>
      );

    case 'tug-of-war':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`tw-${uid}`} x1="0" y1="0" x2="320" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#EA580C" />
              <stop offset="46%" stopColor="#7C2D12" />
              <stop offset="54%" stopColor="#1E3A8A" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#tw-${uid})`} />
          <rect x="136" y="18" width="48" height="144" rx="8" fill="#14070B" stroke="#FACC15" strokeWidth="2.5" />
          <ellipse cx="160" cy="148" rx="20" ry="8" fill="#F97316" fillOpacity="0.7" />
          <line x1="160" y1="16" x2="160" y2="164" stroke="#FACC15" strokeWidth="3" strokeDasharray="6 6" />
          <path d="M22 96H298" stroke="#FACC15" strokeWidth="12" strokeLinecap="round" />
          <path d="M22 96H298" stroke="#B45309" strokeWidth="4" strokeDasharray="10 10" strokeLinecap="round" />
          <path d="M160 96V46L194 60L160 74" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" strokeLinejoin="round" />
          <g transform="translate(52 90) rotate(-14)">
            <circle cx="0" cy="-24" r="14" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" />
            <rect x="-15" y="-8" width="30" height="38" rx="11" fill="#FF3B5C" stroke="#FFE4E6" strokeWidth="2.2" />
          </g>
          <g transform="translate(102 92) rotate(-10)">
            <circle cx="0" cy="-22" r="13" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2.5" />
            <rect x="-14" y="-7" width="28" height="35" rx="10" fill="#FACC15" stroke="#FEF9C3" strokeWidth="2.2" />
          </g>
          <g transform="translate(218 92) rotate(10)">
            <circle cx="0" cy="-22" r="13" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2.5" />
            <rect x="-14" y="-7" width="28" height="35" rx="10" fill="#22C55E" stroke="#DCFCE7" strokeWidth="2.2" />
          </g>
          <g transform="translate(268 90) rotate(14)">
            <circle cx="0" cy="-24" r="14" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2.5" />
            <rect x="-15" y="-8" width="30" height="38" rx="11" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="2.2" />
          </g>
          <path d="M116 34H88L98 24M88 34L98 44" stroke="#FEF08A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M204 34H232L222 24M232 34L222 44" stroke="#93C5FD" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'happy-hippos':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id={`hh-${uid}`} cx="50%" cy="50%" r="65%">
              <stop offset="0%" stopColor="#2DD4BF" />
              <stop offset="60%" stopColor="#0D9488" />
              <stop offset="100%" stopColor="#134E4A" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#hh-${uid})`} />
          <ellipse cx="160" cy="90" rx="108" ry="70" fill="#0F766E" stroke="#99F6E4" strokeWidth="3" />
          <ellipse cx="160" cy="90" rx="68" ry="44" stroke="#CCFBF1" strokeOpacity="0.45" strokeWidth="2" strokeDasharray="8 6" />
          <g transform="translate(76 132) rotate(-28)">
            <rect x="-26" y="-20" width="52" height="40" rx="18" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" />
            <circle cx="-10" cy="-6" r="4" fill="#FFFFFF" />
            <circle cx="10" cy="-6" r="4" fill="#FFFFFF" />
            <rect x="-14" y="6" width="28" height="12" rx="6" fill="#FFE4E6" />
          </g>
          <g transform="translate(244 132) rotate(28)">
            <rect x="-26" y="-20" width="52" height="40" rx="18" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.5" />
            <circle cx="-10" cy="-6" r="4" fill="#FFFFFF" />
            <circle cx="10" cy="-6" r="4" fill="#FFFFFF" />
            <rect x="-14" y="6" width="28" height="12" rx="6" fill="#DBEAFE" />
          </g>
          <g transform="translate(76 48) rotate(28)">
            <rect x="-26" y="-20" width="52" height="40" rx="18" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2.5" />
            <circle cx="-10" cy="6" r="4" fill="#FFFFFF" />
            <circle cx="10" cy="6" r="4" fill="#FFFFFF" />
          </g>
          <g transform="translate(244 48) rotate(-28)">
            <rect x="-26" y="-20" width="52" height="40" rx="18" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2.5" />
            <circle cx="-10" cy="6" r="4" fill="#0F172A" />
            <circle cx="10" cy="6" r="4" fill="#0F172A" />
          </g>
          <circle cx="160" cy="90" r="13" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="138" cy="80" r="8" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="182" cy="98" r="8" fill="#FFFFFF" stroke="#2D8CFF" strokeWidth="2" />
          <circle cx="164" cy="112" r="7" fill="#4ADE80" stroke="#FFFFFF" strokeWidth="1.8" />
          <circle cx="154" cy="66" r="7" fill="#FDE047" stroke="#FFFFFF" strokeWidth="1.8" />
        </svg>
      );

    case 'knife-hit':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id={`kh-${uid}`} cx="50%" cy="46%" r="68%">
              <stop offset="0%" stopColor="#B45309" />
              <stop offset="60%" stopColor="#78350F" />
              <stop offset="100%" stopColor="#2B1105" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#kh-${uid})`} />
          <path d="M94 58A70 70 0 0 1 186 14" stroke="#FEF08A" strokeWidth="3" strokeLinecap="round" strokeDasharray="9 7" />
          <path d="M226 98A70 70 0 0 1 134 142" stroke="#FBBF24" strokeWidth="3" strokeLinecap="round" strokeDasharray="9 7" />
          <g transform="translate(160 76)">
            <g transform="rotate(-46)">
              <rect x="-4" y="-68" width="8" height="24" rx="2.5" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="1.2" />
              <path d="M-5 -44H5L2.5 -28H-2.5L-5 -44Z" fill="#F8FAFC" />
            </g>
            <g transform="rotate(38)">
              <rect x="-4" y="-68" width="8" height="24" rx="2.5" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="1.2" />
              <path d="M-5 -44H5L2.5 -28H-2.5L-5 -44Z" fill="#F8FAFC" />
            </g>
            <g transform="rotate(116)">
              <rect x="-4" y="-68" width="8" height="24" rx="2.5" fill="#22C55E" stroke="#FFFFFF" strokeWidth="1.2" />
              <path d="M-5 -44H5L2.5 -28H-2.5L-5 -44Z" fill="#F8FAFC" />
            </g>
            <g transform="rotate(-126)">
              <rect x="-4" y="-68" width="8" height="24" rx="2.5" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.2" />
              <path d="M-5 -44H5L2.5 -28H-2.5L-5 -44Z" fill="#F8FAFC" />
            </g>
          </g>
          <circle cx="160" cy="76" r="41" fill="#92400E" stroke="#FDE047" strokeWidth="4.5" />
          <circle cx="160" cy="76" r="29" fill="#B45309" stroke="#F59E0B" strokeWidth="2.5" strokeDasharray="6 4" />
          <circle cx="160" cy="76" r="14" fill="#D97706" stroke="#FEF08A" strokeWidth="2" />
          <circle cx="160" cy="34" r="9" fill="#EF4444" stroke="#FFFFFF" strokeWidth="1.8" />
          <path d="M160 25L164 20" stroke="#4ADE80" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M160 122L168 144H152L160 122Z" fill="#FFFFFF" stroke="#FDE047" strokeWidth="1.5" />
          <rect x="155" y="144" width="10" height="24" rx="3" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="1.5" />
        </svg>
      );

    case 'tank-battle':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`tb-${uid}`} x1="0" y1="0" x2="320" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3F2E18" />
              <stop offset="100%" stopColor="#1C1917" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#tb-${uid})`} />
          <rect x="18" y="16" width="284" height="148" rx="10" stroke="#F59E0B" strokeWidth="3" strokeOpacity="0.65" />
          <rect x="128" y="24" width="18" height="58" rx="4" fill="#CA8A04" stroke="#FEF08A" strokeWidth="2" />
          <rect x="174" y="96" width="18" height="58" rx="4" fill="#CA8A04" stroke="#FEF08A" strokeWidth="2" />
          <path d="M98 118L158 54L224 108" stroke="#FACC15" strokeWidth="3" strokeDasharray="6 6" />
          <circle cx="158" cy="54" r="6" fill="#FFFFFF" />
          <path d="M224 92L229 102L240 100L232 109L240 118L229 116L224 126L219 116L208 118L216 109L208 100L219 102L224 92Z" fill="#FB923C" stroke="#FEF08A" strokeWidth="1.5" />
          <g transform="translate(74 124) rotate(45)">
            <rect x="-24" y="-19" width="9" height="38" rx="3" fill="#1C1917" stroke="#FDA4AF" strokeWidth="2" />
            <rect x="15" y="-19" width="9" height="38" rx="3" fill="#1C1917" stroke="#FDA4AF" strokeWidth="2" />
            <rect x="-15" y="-15" width="30" height="30" rx="5" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2" />
            <circle cx="0" cy="0" r="8" fill="#450A0A" stroke="#FFFFFF" strokeWidth="2" />
            <rect x="-3.5" y="-28" width="7" height="24" rx="2" fill="#FDE047" />
          </g>
          <g transform="translate(248 62) rotate(-125)">
            <rect x="-24" y="-19" width="9" height="38" rx="3" fill="#1C1917" stroke="#93C5FD" strokeWidth="2" />
            <rect x="15" y="-19" width="9" height="38" rx="3" fill="#1C1917" stroke="#93C5FD" strokeWidth="2" />
            <rect x="-15" y="-15" width="30" height="30" rx="5" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2" />
            <circle cx="0" cy="0" r="8" fill="#1E3A8A" stroke="#FFFFFF" strokeWidth="2" />
            <rect x="-3.5" y="-28" width="7" height="24" rx="2" fill="#FDE047" />
          </g>
        </svg>
      );

    case 'car-racing':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`cr-${uid}`} x1="0" y1="0" x2="320" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#831843" />
              <stop offset="50%" stopColor="#9D174D" />
              <stop offset="100%" stopColor="#EA580C" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#cr-${uid})`} />
          <path d="M-12 134C72 134 94 44 176 44C244 44 252 128 332 128" stroke="#FFFFFF" strokeWidth="82" strokeLinecap="round" />
          <path d="M-12 134C72 134 94 44 176 44C244 44 252 128 332 128" stroke="#EF4444" strokeWidth="82" strokeDasharray="16 16" strokeLinecap="round" />
          <path d="M-12 134C72 134 94 44 176 44C244 44 252 128 332 128" stroke="#1E293B" strokeWidth="70" strokeLinecap="round" />
          <path d="M-12 134C72 134 94 44 176 44C244 44 252 128 332 128" stroke="#FACC15" strokeWidth="3" strokeDasharray="14 14" />
          <path d="M148 38L158 44L148 50M162 38L172 44L162 50" stroke="#4ADE80" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <g transform="translate(102 90) rotate(52)">
            <rect x="-13" y="-21" width="26" height="42" rx="8" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.2" />
            <rect x="-8" y="-8" width="16" height="11" rx="3" fill="#0F172A" />
            <line x1="0" y1="-20" x2="0" y2="20" stroke="#FACC15" strokeWidth="2.5" />
          </g>
          <g transform="translate(204 58) rotate(112)">
            <rect x="-13" y="-21" width="26" height="42" rx="8" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2.2" />
            <rect x="-8" y="-8" width="16" height="11" rx="3" fill="#0F172A" />
            <line x1="0" y1="-20" x2="0" y2="20" stroke="#2D8CFF" strokeWidth="2.5" />
          </g>
        </svg>
      );

    case 'snakes-arena':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`sa-${uid}`} x1="0" y1="0" x2="320" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#065F46" />
              <stop offset="100%" stopColor="#022C22" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#sa-${uid})`} />
          <path d="M20 30H300M20 60H300M20 90H300M20 120H300M20 150H300M60 15V165M110 15V165M160 15V165M210 15V165M260 15V165" stroke="#6EE7B7" strokeOpacity="0.18" strokeWidth="1.4" />
          <path d="M36 138H98V74H146V48" stroke="#A3E635" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="146" cy="48" r="10" fill="#BEF264" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="149" cy="45" r="2.5" fill="#052E16" />
          <path d="M284 40H224V124H188" stroke="#38BDF8" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="188" cy="124" r="10" fill="#7DD3FC" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="185" cy="121" r="2.5" fill="#0F172A" />
          <path d="M40 44H80V106" stroke="#FF3B5C" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="80" cy="106" r="9" fill="#FB7185" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="164" cy="88" r="15" fill="#FACC15" fillOpacity="0.28" />
          <circle cx="164" cy="88" r="9" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2.2" />
          <path d="M164 77L170 69" stroke="#86EFAC" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'air-hockey':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`ah-${uid}`} x1="0" y1="0" x2="320" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0891B2" />
              <stop offset="100%" stopColor="#0E7490" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#ah-${uid})`} />
          <rect x="24" y="18" width="272" height="144" rx="24" fill="#ECFEFF" stroke="#22D3EE" strokeWidth="4" />
          <line x1="160" y1="20" x2="160" y2="160" stroke="#06B6D4" strokeOpacity="0.45" strokeWidth="3" strokeDasharray="7 6" />
          <circle cx="160" cy="90" r="30" stroke="#06B6D4" strokeOpacity="0.45" strokeWidth="3" />
          <path d="M24 60A30 30 0 0 1 24 120" stroke="#FF3B5C" strokeWidth="4.5" />
          <path d="M296 60A30 30 0 0 0 296 120" stroke="#2D8CFF" strokeWidth="4.5" />
          <path d="M84 96L154 72L216 98" stroke="#F97316" strokeWidth="4" strokeDasharray="6 5" />
          <circle cx="154" cy="72" r="11" fill="#F97316" stroke="#0F172A" strokeWidth="2.5" />
          <circle cx="76" cy="96" r="19" fill="#FF3B5C" stroke="#0F172A" strokeWidth="2.5" />
          <circle cx="76" cy="96" r="7" fill="#FFE4E6" />
          <circle cx="242" cy="94" r="19" fill="#2D8CFF" stroke="#0F172A" strokeWidth="2.5" />
          <circle cx="242" cy="94" r="7" fill="#DBEAFE" />
        </svg>
      );

    case 'archery-targets':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`at-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="68%" stopColor="#38BDF8" />
              <stop offset="69%" stopColor="#16A34A" />
              <stop offset="100%" stopColor="#14532D" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#at-${uid})`} />
          <circle cx="54" cy="40" r="16" fill="#FDE047" />
          <path d="M40 124V58" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
          <path d="M40 60L70 68L40 76Z" fill="#FF3B5C" />
          <g transform="translate(96 102)">
            <circle r="30" fill="#FFFFFF" stroke="#2D8CFF" strokeWidth="4" />
            <circle r="19" fill="#FF3B5C" />
            <circle r="8" fill="#FACC15" />
          </g>
          <g transform="translate(204 88)">
            <circle r="50" fill="#FFFFFF" stroke="#0F172A" strokeWidth="3" />
            <circle r="38" fill="#2D8CFF" />
            <circle r="25" fill="#FF3B5C" />
            <circle r="12" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
          </g>
          <line x1="204" y1="88" x2="282" y2="28" stroke="#0F172A" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="204" y1="88" x2="282" y2="28" stroke="#F8FAFC" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M276 24L290 34" stroke="#22C55E" strokeWidth="4.5" strokeLinecap="round" />
        </svg>
      );

    case 'soccer-penalty':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`sp-sky-${uid}`} x1="0" y1="0" x2="0" y2="110" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1E1B4B" />
              <stop offset="100%" stopColor="#312E81" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#sp-sky-${uid})`} />
          <circle cx="46" cy="24" r="14" fill="#FEF08A" fillOpacity="0.3" />
          <circle cx="46" cy="24" r="6" fill="#FEF08A" />
          <circle cx="274" cy="24" r="14" fill="#FEF08A" fillOpacity="0.3" />
          <circle cx="274" cy="24" r="6" fill="#FEF08A" />
          <rect y="106" width="320" height="74" fill="#16A34A" />
          <rect y="128" width="320" height="24" fill="#15803D" />
          <path d="M52 114V34H268V114" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M68 36L78 112M112 36L118 112M160 36V112M208 36L202 112M252 36L242 112M56 60H264M56 86H264" stroke="#E2E8F0" strokeOpacity="0.45" strokeWidth="1.6" />
          <g transform="translate(198 78) rotate(22)">
            <circle cx="-18" cy="0" r="9" fill="#FACC15" stroke="#0F172A" strokeWidth="2" />
            <rect x="-10" y="-8" width="36" height="16" rx="8" fill="#FACC15" stroke="#0F172A" strokeWidth="2" />
          </g>
          <path d="M160 156C122 136 98 92 98 58" stroke="#FDE047" strokeWidth="4" strokeDasharray="6 5" />
          <g transform="translate(98 58)">
            <circle r="16" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.5" />
            <path d="M0 -8L7 -2L4 6H-4L-7 -2L0 -8Z" fill="#0F172A" />
          </g>
        </svg>
      );

    case 'memory-match':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`mm-${uid}`} x1="0" y1="0" x2="320" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6D28D9" />
              <stop offset="55%" stopColor="#9333EA" />
              <stop offset="100%" stopColor="#DB2777" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#mm-${uid})`} />
          <rect x="40" y="22" width="54" height="64" rx="11" fill="#3B0764" stroke="#F0ABFC" strokeWidth="2.5" />
          <rect x="104" y="18" width="56" height="66" rx="11" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="3" />
          <rect x="168" y="22" width="54" height="64" rx="11" fill="#3B0764" stroke="#F0ABFC" strokeWidth="2.5" />
          <rect x="230" y="22" width="54" height="64" rx="11" fill="#3B0764" stroke="#F0ABFC" strokeWidth="2.5" />
          <rect x="40" y="96" width="54" height="64" rx="11" fill="#3B0764" stroke="#F0ABFC" strokeWidth="2.5" />
          <rect x="104" y="96" width="54" height="64" rx="11" fill="#3B0764" stroke="#F0ABFC" strokeWidth="2.5" />
          <rect x="168" y="94" width="56" height="66" rx="11" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="3" />
          <rect x="230" y="96" width="54" height="64" rx="11" fill="#3B0764" stroke="#F0ABFC" strokeWidth="2.5" />
          <path d="M132 34L137 44L148 45L140 53L142 64L132 58L122 64L124 53L116 45L127 44L132 34Z" fill="#FF3B5C" />
          <path d="M196 110L201 120L212 121L204 129L206 140L196 134L186 140L188 129L180 121L191 120L196 110Z" fill="#FF3B5C" />
          <path d="M148 68L178 106" stroke="#FFFFFF" strokeWidth="3" strokeDasharray="5 5" />
          <circle cx="67" cy="54" r="9" fill="#A855F7" />
          <circle cx="195" cy="54" r="9" fill="#A855F7" />
          <circle cx="257" cy="54" r="9" fill="#A855F7" />
          <circle cx="67" cy="128" r="9" fill="#A855F7" />
          <circle cx="131" cy="128" r="9" fill="#A855F7" />
          <circle cx="257" cy="128" r="9" fill="#A855F7" />
        </svg>
      );

    case '5-fruits':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#4C0519" />
          <circle cx="160" cy="90" r="76" fill="#881337" stroke="#FDA4AF" strokeWidth="3" />
          {/* 5 Colorful Fruits */}
          <circle cx="72" cy="86" r="22" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2.2" />
          <path d="M72 64C76 56 82 56 84 60" stroke="#4ADE80" strokeWidth="3" strokeLinecap="round" />
          <circle cx="116" cy="56" r="20" fill="#F97316" stroke="#FFFFFF" strokeWidth="2.2" />
          <path d="M150 96C150 74 186 74 186 96C186 118 150 118 150 96Z" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2.2" />
          <circle cx="204" cy="56" r="20" fill="#A855F7" stroke="#FFFFFF" strokeWidth="2.2" />
          <circle cx="248" cy="86" r="22" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2.2" />
          <text x="160" y="148" textAnchor="middle" fill="#FEF08A" fontSize="22" fontWeight="900">×5</text>
        </svg>
      );

    case 'reflex-race':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#0C1B33" />
          <rect x="20" y="24" width="280" height="32" rx="8" fill="#1E293B" stroke="#38BDF8" strokeWidth="2" />
          <circle cx="105" cy="40" r="9" fill="#EF4444" />
          <circle cx="160" cy="40" r="9" fill="#FACC15" />
          <circle cx="215" cy="40" r="11" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2" />
          <path d="M36 96H284M36 136H284" stroke="#38BDF8" strokeOpacity="0.4" strokeWidth="3" strokeDasharray="10 8" />
          <path d="M262 70V162" stroke="#FFFFFF" strokeWidth="6" strokeDasharray="8 8" />
          <g transform="translate(115 96)">
            <circle r="14" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" />
            <path d="M-42 0H-18" stroke="#FDA4AF" strokeWidth="4" strokeLinecap="round" />
          </g>
          <g transform="translate(198 136)">
            <circle r="14" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.5" />
            <path d="M-54 0H-18" stroke="#93C5FD" strokeWidth="4" strokeLinecap="round" />
          </g>
        </svg>
      );

    case 'farkle':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#291A07" />
          <ellipse cx="160" cy="100" rx="126" ry="62" fill="#451A03" stroke="#FACC15" strokeWidth="3" />
          <g transform="translate(96 72) rotate(-14)">
            <rect x="-24" y="-24" width="48" height="48" rx="10" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.5" />
            <circle cx="-11" cy="-11" r="4.5" fill="#FF3B5C" />
            <circle cx="11" cy="-11" r="4.5" fill="#FF3B5C" />
            <circle cx="0" cy="0" r="4.5" fill="#FF3B5C" />
            <circle cx="-11" cy="11" r="4.5" fill="#FF3B5C" />
            <circle cx="11" cy="11" r="4.5" fill="#FF3B5C" />
          </g>
          <g transform="translate(164 98) rotate(12)">
            <rect x="-24" y="-24" width="48" height="48" rx="10" fill="#FEF08A" stroke="#0F172A" strokeWidth="2.5" />
            <circle cx="0" cy="0" r="6" fill="#0F172A" />
          </g>
          <g transform="translate(226 74) rotate(24)">
            <rect x="-22" y="-22" width="44" height="44" rx="9" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.5" />
            <circle cx="-10" cy="-10" r="4" fill="#2D8CFF" />
            <circle cx="10" cy="10" r="4" fill="#2D8CFF" />
          </g>
        </svg>
      );

    case 'triple':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#220E3B" />
          {[0, 1, 2].map((i) => (
            <g key={i} transform={`translate(${76 + i * 84} 90)`}>
              <rect x="-32" y="-40" width="64" height="80" rx="14" fill="#3B0764" stroke="#E879F9" strokeWidth="3" />
              <path d="M0 -20L6 -6L20 -6L9 3L13 17L0 9L-13 17L-9 3L-20 -6L-6 -6L0 -20Z" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.5" />
            </g>
          ))}
        </svg>
      );

    case 'guess-the-person':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#3B0A2B" />
          <rect x="44" y="28" width="66" height="122" rx="12" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="77" cy="68" r="18" fill="#FFE4E6" />
          <path d="M55 124C55 104 99 104 99 124" fill="#FFE4E6" />
          <rect x="127" y="22" width="68" height="132" rx="12" fill="#1E1B4B" stroke="#FACC15" strokeWidth="3.5" />
          <text x="161" y="102" textAnchor="middle" fill="#FACC15" fontSize="54" fontWeight="900">?</text>
          <rect x="210" y="28" width="66" height="122" rx="12" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="243" cy="68" r="18" fill="#DBEAFE" />
          <path d="M221 124C221 104 265 104 265 124" fill="#DBEAFE" />
        </svg>
      );

    case 'guess-the-animal':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#0B2E1E" />
          <circle cx="160" cy="90" r="64" fill="#14532D" stroke="#4ADE80" strokeWidth="3" strokeDasharray="8 6" />
          {/* Cute Safari Lion / Bear Silhouette + Paw */}
          <circle cx="160" cy="88" r="32" fill="#F59E0B" stroke="#FEF08A" strokeWidth="2.5" />
          <circle cx="136" cy="64" r="11" fill="#F59E0B" stroke="#FEF08A" strokeWidth="2" />
          <circle cx="184" cy="64" r="11" fill="#F59E0B" stroke="#FEF08A" strokeWidth="2" />
          <circle cx="149" cy="84" r="4" fill="#090514" />
          <circle cx="171" cy="84" r="4" fill="#090514" />
          <ellipse cx="160" cy="98" rx="12" ry="8" fill="#FEF3C7" />
          <text x="236" y="64" fill="#4ADE80" fontSize="34" fontWeight="900">?</text>
        </svg>
      );

    case 'golf':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#0284C7" />
          <path d="M0 105C90 85 210 85 320 108V180H0Z" fill="#16A34A" />
          <ellipse cx="220" cy="134" rx="46" ry="18" fill="#15803D" stroke="#4ADE80" strokeWidth="2" />
          <ellipse cx="220" cy="134" rx="9" ry="4" fill="#090514" />
          <line x1="220" y1="134" x2="220" y2="38" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
          <path d="M220 40L264 54L220 68Z" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2" />
          <path d="M74 140C106 82 172 82 214 130" stroke="#FEF08A" strokeWidth="3" strokeDasharray="6 6" />
          <circle cx="72" cy="142" r="10" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
        </svg>
      );

    case 'throw':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#3B1508" />
          <g transform="translate(226 88)">
            <ellipse cx="0" cy="0" rx="44" ry="60" fill="#F8FAFC" stroke="#FB923C" strokeWidth="4" />
            <ellipse cx="0" cy="0" rx="28" ry="38" fill="#FF3B5C" />
            <ellipse cx="0" cy="0" rx="13" ry="18" fill="#FACC15" />
          </g>
          <path d="M56 124C110 84 156 76 218 88" stroke="#38BDF8" strokeWidth="4" strokeDasharray="8 6" />
          <ellipse cx="132" cy="86" rx="28" ry="10" transform="rotate(-14 132 86)" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.5" />
        </svg>
      );

    case 'oops':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="gi-oops-bg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1E3A5F" />
              <stop offset="100%" stopColor="#3B1D36" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#gi-oops-bg)" />
          <polygon points="56,56 122,36 148,74 82,94" fill="#FAF5EC" stroke="#FFFFFF" strokeWidth="2.5" />
          <polygon points="168,36 238,54 214,92 144,74" fill="#DC2626" stroke="#FEE2E2" strokeWidth="2.5" />
          <polygon points="88,98 156,82 178,124 110,140" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2.5" />
          <polygon points="184,86 254,98 232,142 162,128" fill="#F59E0B" stroke="#FEF08A" strokeWidth="2.5" />
          <circle cx="192" cy="64" r="16" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2.5" />
          <text x="192" y="71" textAnchor="middle" fill="#FFFFFF" fontSize="20" fontWeight="900">!</text>
          <circle cx="126" cy="96" r="13" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="126" cy="84" r="9" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );

    case 'find-match':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id="gi-fm-bg" cx="50%" cy="45%">
              <stop offset="0%" stopColor="#134E4A" />
              <stop offset="100%" stopColor="#062022" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill="url(#gi-fm-bg)" />
          <circle cx="96" cy="90" r="58" fill="#F5EFE2" stroke="#FBBF24" strokeWidth="4" />
          <circle cx="224" cy="90" r="58" fill="#F5EFE2" stroke="#FBBF24" strokeWidth="4" />
          <circle cx="96" cy="78" r="22" fill="#141824" stroke="#FACC15" strokeWidth="2" />
          <circle cx="224" cy="78" r="22" fill="#141824" stroke="#FACC15" strokeWidth="2" />
          <path d="M96 62L101 73L113 74L104 82L107 94L96 88L85 94L88 82L79 74L91 73Z" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.5" />
          <path d="M224 62L229 73L241 74L232 82L235 94L224 88L213 94L216 82L207 74L219 73Z" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.5" />
          <circle cx="72" cy="118" r="11" fill="#FF3B5C" stroke="#FFF" strokeWidth="2" />
          <circle cx="248" cy="118" r="11" fill="#38BDF8" stroke="#FFF" strokeWidth="2" />
          <circle cx="122" cy="118" r="10" fill="#22C55E" stroke="#FFF" strokeWidth="2" />
          <circle cx="198" cy="118" r="10" fill="#A855F7" stroke="#FFF" strokeWidth="2" />
        </svg>
      );

    case 'crash-it':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#1B1310" />
          <ellipse cx="160" cy="92" rx="138" ry="70" fill="#292524" stroke="#F97316" strokeWidth="5" />
          <ellipse cx="160" cy="92" rx="82" ry="42" stroke="#FB923C" strokeOpacity="0.35" strokeWidth="3" strokeDasharray="10 8" />
          <g transform="translate(100 92) rotate(10)">
            <rect x="-32" y="-22" width="64" height="44" rx="16" fill="#0F172A" stroke="#94A3B8" strokeWidth="2" />
            <rect x="-26" y="-17" width="52" height="34" rx="12" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2" />
            <rect x="-8" y="-10" width="16" height="20" rx="5" fill="#1E293B" stroke="#E2E8F0" strokeWidth="1.5" />
            <circle cx="22" cy="-9" r="4" fill="#FEF08A" />
            <circle cx="22" cy="9" r="4" fill="#FEF08A" />
          </g>
          <g transform="translate(220 92) rotate(-10)">
            <rect x="-32" y="-22" width="64" height="44" rx="16" fill="#0F172A" stroke="#94A3B8" strokeWidth="2" />
            <rect x="-26" y="-17" width="52" height="34" rx="12" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2" />
            <rect x="-8" y="-10" width="16" height="20" rx="5" fill="#1E293B" stroke="#E2E8F0" strokeWidth="1.5" />
            <circle cx="-22" cy="-9" r="4" fill="#FEF08A" />
            <circle cx="-22" cy="9" r="4" fill="#FEF08A" />
          </g>
          <path d="M160 54L168 78L192 74L172 94L188 118L162 104L142 122L150 96L128 78L154 78Z" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );

    case 'pizza-memory':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#3B1A08" />
          <circle cx="160" cy="92" r="66" fill="#D97706" stroke="#78350F" strokeWidth="10" />
          <circle cx="160" cy="92" r="55" fill="#FDE047" />
          <path d="M160 28V156M96 92H224M114 46L206 138M206 46L114 138" stroke="#B45309" strokeWidth="3" />
          <circle cx="140" cy="64" r="9" fill="#DC2626" stroke="#FCA5A5" strokeWidth="1.5" />
          <circle cx="184" cy="68" r="9" fill="#DC2626" stroke="#FCA5A5" strokeWidth="1.5" />
          <circle cx="136" cy="114" r="9" fill="#DC2626" stroke="#FCA5A5" strokeWidth="1.5" />
          <circle cx="186" cy="116" r="9" fill="#DC2626" stroke="#FCA5A5" strokeWidth="1.5" />
          <circle cx="160" cy="92" r="8" fill="#FFFBEB" stroke="#FDE68A" strokeWidth="2" />
          <path d="M158 88Q166 84 164 94Q157 95 158 88Z" fill="#16A34A" />
        </svg>
      );

    case 'cup-pong':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id={`cp-bg-${uid}`} cx="50%" cy="32%" r="72%">
              <stop offset="0%" stopColor="#581C3C" />
              <stop offset="100%" stopColor="#1D0614" />
            </radialGradient>
            <linearGradient id={`cp-table-${uid}`} x1="0" y1="108" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#991B1B" />
              <stop offset="100%" stopColor="#450A0A" />
            </linearGradient>
            <linearGradient id={`cp-cup-${uid}`} x1="-18" y1="-22" x2="18" y2="20" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF6B84" />
              <stop offset="55%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#cp-bg-${uid})`} />
          <path d="M22 172L48 110H272L298 172Z" fill={`url(#cp-table-${uid})`} stroke="#F59E0B" strokeWidth="3.5" />
          <line x1="160" y1="110" x2="160" y2="172" stroke="#FDE68A" strokeOpacity="0.32" strokeWidth="2.5" strokeDasharray="6 5" />
          {[
            { x: 112, y: 102 },
            { x: 160, y: 98 },
            { x: 208, y: 102 },
            { x: 136, y: 116 },
            { x: 184, y: 116 },
          ].map((c, idx) => (
            <g key={idx} transform={`translate(${c.x} ${c.y})`}>
              <ellipse cx="0" cy="21" rx="15" ry="4.5" fill="#1F040C" fillOpacity="0.55" />
              <path d="M-16 -20H16L12 20H-12L-16 -20Z" fill={`url(#cp-cup-${uid})`} stroke="#FFE4E6" strokeWidth="1.8" />
              <path d="M-13 -4H13M-12 7H12" stroke="#FFFFFF" strokeOpacity="0.24" strokeWidth="1.4" />
              <ellipse cx="0" cy="-20" rx="16" ry="5" fill="#4C0519" stroke="#FFFFFF" strokeWidth="2" />
              <ellipse cx="0" cy="-18" rx="11" ry="2.8" fill="#FDE047" fillOpacity="0.5" />
            </g>
          ))}
          <path d="M44 134C88 30 144 26 160 72" stroke="#FEF08A" strokeWidth="3.5" strokeDasharray="6 5" strokeLinecap="round" />
          <circle cx="152" cy="70" r="3" fill="#BAE6FD" />
          <circle cx="168" cy="68" r="2.8" fill="#BAE6FD" />
          <circle cx="160" cy="74" r="11" fill="#FFFFFF" stroke="#F59E0B" strokeWidth="2.2" />
          <circle cx="156" cy="70" r="3.5" fill="#FEF9C3" />
        </svg>
      );

    case 'wheelie':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`wh-sky-${uid}`} x1="0" y1="0" x2="0" y2="140" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#09152E" />
              <stop offset="65%" stopColor="#1D3557" />
              <stop offset="100%" stopColor="#F97316" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#wh-sky-${uid})`} />
          <circle cx="242" cy="96" r="28" fill="#FDE047" fillOpacity="0.88" />
          <rect y="132" width="320" height="48" fill="#1E293B" />
          <line x1="0" y1="132" x2="320" y2="132" stroke="#38BDF8" strokeWidth="3.5" />
          <line x1="12" y1="154" x2="308" y2="154" stroke="#FACC15" strokeWidth="3" strokeDasharray="18 14" />
          {/* Sparks behind rear wheel */}
          <path d="M74 128L52 122M78 131L46 132M80 124L60 112" stroke="#FDE047" strokeWidth="2.8" strokeLinecap="round" />
          <g transform="translate(154 114) rotate(-32)">
            {/* Rear & Front Spoked Wheels */}
            <circle cx="-38" cy="14" r="21" fill="#090D16" stroke="#CBD5E1" strokeWidth="3.5" />
            <circle cx="-38" cy="14" r="11" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
            <circle cx="44" cy="-6" r="19" fill="#090D16" stroke="#CBD5E1" strokeWidth="3.5" />
            <circle cx="44" cy="-6" r="10" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
            {/* Chrome Exhaust & Bike Body */}
            <path d="M-56 16L-20 10" stroke="#94A3B8" strokeWidth="6" strokeLinecap="round" />
            <path d="M-38 14L-8 -12L28 -14L44 -6" stroke="#38BDF8" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M-24 -6C-10 -22 14 -24 26 -10L6 2H-24Z" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2" />
            {/* Rider & Helmet */}
            <path d="M-14 -12L-4 -32L14 -20" stroke="#0F172A" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="-4" cy="-42" r="11" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.5" />
            <path d="M-1 -44H8L6 -38H-1Z" fill="#38BDF8" />
          </g>
        </svg>
      );

    case 'animal-stack':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`as-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#14532D" />
              <stop offset="100%" stopColor="#072214" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#as-bg-${uid})`} />
          <rect y="148" width="320" height="32" fill="#166534" />
          <rect x="96" y="140" width="128" height="14" rx="5" fill="#92400E" stroke="#FDE68A" strokeWidth="2" />
          {/* Bottom: Fluffy Lion Cub */}
          <g transform="translate(160 122)">
            <rect x="-46" y="-17" width="92" height="34" rx="14" fill="#EA580C" stroke="#FEF08A" strokeWidth="2.2" />
            <rect x="-36" y="-12" width="72" height="24" rx="10" fill="#FBBF24" />
            <circle cx="-12" cy="-2" r="3.2" fill="#0F172A" />
            <circle cx="12" cy="-2" r="3.2" fill="#0F172A" />
            <ellipse cx="0" cy="5" rx="9" ry="5" fill="#FEF3C7" />
          </g>
          {/* Middle: Mint Frog */}
          <g transform="translate(160 88)">
            <circle cx="-18" cy="-16" r="8" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2" />
            <circle cx="18" cy="-16" r="8" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2" />
            <rect x="-38" y="-15" width="76" height="32" rx="14" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2.2" />
            <ellipse cx="0" cy="5" rx="22" ry="9" fill="#BBF7D0" />
            <circle cx="-18" cy="-16" r="3.2" fill="#0F172A" />
            <circle cx="18" cy="-16" r="3.2" fill="#0F172A" />
            <path d="M-10 2Q0 9 10 2" stroke="#064E3B" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          {/* Top: Panda Bear */}
          <g transform="translate(160 52)">
            <circle cx="-20" cy="-15" r="8" fill="#1E293B" stroke="#FFFFFF" strokeWidth="1.8" />
            <circle cx="20" cy="-15" r="8" fill="#1E293B" stroke="#FFFFFF" strokeWidth="1.8" />
            <rect x="-30" y="-15" width="60" height="32" rx="15" fill="#F8FAFC" stroke="#0F172A" strokeWidth="2.2" />
            <ellipse cx="-11" cy="-2" rx="7" ry="6" fill="#1E293B" />
            <ellipse cx="11" cy="-2" rx="7" ry="6" fill="#1E293B" />
            <circle cx="-11" cy="-2" r="2.5" fill="#FFFFFF" />
            <circle cx="11" cy="-2" r="2.5" fill="#FFFFFF" />
            <ellipse cx="0" cy="5" rx="4.5" ry="3" fill="#0F172A" />
          </g>
          <line x1="160" y1="0" x2="160" y2="28" stroke="#FDE047" strokeWidth="3" strokeDasharray="4 4" />
        </svg>
      );

    case 'basketball-hoops':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`bh-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1C0C08" />
              <stop offset="72%" stopColor="#431407" />
              <stop offset="100%" stopColor="#7C2D12" />
            </linearGradient>
            <radialGradient id={`bh-ball-${uid}`} cx="35%" cy="32%" r="65%">
              <stop offset="0%" stopColor="#FDBA74" />
              <stop offset="55%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#9A3412" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#bh-bg-${uid})`} />
          <rect x="172" y="18" width="102" height="68" rx="8" fill="#F8FAFC" fillOpacity="0.92" stroke="#FB923C" strokeWidth="4" />
          <rect x="200" y="42" width="46" height="30" rx="2" stroke="#EF4444" strokeWidth="3" />
          <path d="M196 76L208 118H238L250 76M206 76L218 118M240 76L228 118M200 94H246M204 107H242" stroke="#FFFFFF" strokeWidth="2.2" />
          <line x1="192" y1="76" x2="254" y2="76" stroke="#EA580C" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M58 134C96 42 164 32 214 66" stroke="#FACC15" strokeWidth="3.5" strokeDasharray="6 6" strokeLinecap="round" />
          <circle cx="118" cy="66" r="22" fill={`url(#bh-ball-${uid})`} stroke="#0F172A" strokeWidth="2.4" />
          <path d="M97 66H139M118 45V87M103 50C112 60 112 72 103 82M133 50C124 60 124 72 133 82" stroke="#0F172A" strokeWidth="2" />
        </svg>
      );

    case 'gravity-run':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#1C0B36" />
          <rect x="0" y="22" width="320" height="16" fill="#A855F7" />
          <rect x="0" y="142" width="320" height="16" fill="#22D3EE" />
          <path d="M74 134L142 46L210 134L266 46" stroke="#FACC15" strokeWidth="3.5" strokeDasharray="7 6" />
          <rect x="128" y="40" width="28" height="28" rx="8" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" />
          <rect x="200" y="112" width="28" height="28" rx="8" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.5" />
        </svg>
      );

    case 'sea-battle':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#072238" />
          <path d="M40 30H280M40 60H280M40 90H280M40 120H280M40 150H280M80 20V160M120 20V160M160 20V160M200 20V160M240 20V160" stroke="#38BDF8" strokeOpacity="0.28" strokeWidth="1.5" />
          <rect x="86" y="72" width="110" height="36" rx="18" fill="#64748B" stroke="#FFFFFF" strokeWidth="2.5" />
          <rect x="116" y="80" width="36" height="20" rx="6" fill="#334155" />
          <circle cx="176" cy="90" r="14" fill="#EF4444" stroke="#FEF08A" strokeWidth="2.5" />
          <circle cx="222" cy="54" r="8" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );

    case 'darts':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#092418" />
          <circle cx="160" cy="90" r="68" fill="#0F172A" stroke="#22C55E" strokeWidth="4" />
          <circle cx="160" cy="90" r="50" fill="#F8FAFC" stroke="#EF4444" strokeWidth="8" />
          <circle cx="160" cy="90" r="30" fill="#0F172A" stroke="#22C55E" strokeWidth="7" />
          <circle cx="160" cy="90" r="12" fill="#EF4444" stroke="#FACC15" strokeWidth="2.5" />
          <line x1="160" y1="90" x2="232" y2="34" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
          <path d="M226 30L242 40" stroke="#FF3B5C" strokeWidth="5" strokeLinecap="round" />
        </svg>
      );

    case 'wrestle':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#2A0918" />
          <rect x="34" y="24" width="252" height="132" rx="16" fill="#1E1B4B" stroke="#FF3B5C" strokeWidth="5" />
          <rect x="46" y="36" width="228" height="108" rx="10" stroke="#38BDF8" strokeWidth="3" />
          <circle cx="126" cy="90" r="24" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="3" />
          <circle cx="194" cy="90" r="24" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="3" />
          <path d="M150 90H170" stroke="#FACC15" strokeWidth="6" strokeLinecap="round" />
        </svg>
      );

    case 'broken-tiles':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#081E2E" />
          {[
            { x: 94, y: 66, c: '#22D3EE' },
            { x: 160, y: 66, c: '#FACC15' },
            { x: 226, y: 66, c: '#22D3EE' },
            { x: 127, y: 118, c: '#FF3B5C' },
            { x: 193, y: 118, c: '#22C55E' },
          ].map((h, idx) => (
            <polygon
              key={idx}
              points={`${h.x},${h.y - 26} ${h.x + 26},${h.y - 12} ${h.x + 26},${h.y + 14} ${h.x},${h.y + 28} ${h.x - 26},${h.y + 14} ${h.x - 26},${h.y - 12}`}
              fill={h.c}
              fillOpacity="0.82"
              stroke="#FFFFFF"
              strokeWidth="2.5"
            />
          ))}
          <path d="M148 56L164 68L154 80" stroke="#090514" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'ludo':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#1F1809" />
          <rect x="84" y="14" width="152" height="152" rx="14" fill="#F8FAFC" stroke="#FACC15" strokeWidth="3" />
          <rect x="92" y="22" width="52" height="52" rx="8" fill="#FF3B5C" />
          <rect x="176" y="22" width="52" height="52" rx="8" fill="#22C55E" />
          <rect x="92" y="106" width="52" height="52" rx="8" fill="#FACC15" />
          <rect x="176" y="106" width="52" height="52" rx="8" fill="#2D8CFF" />
          <polygon points="144,74 176,74 160,90" fill="#22C55E" />
          <polygon points="144,106 176,106 160,90" fill="#FACC15" />
          <polygon points="144,74 144,106 160,90" fill="#FF3B5C" />
          <polygon points="176,74 176,106 160,90" fill="#2D8CFF" />
        </svg>
      );

    case 'pool':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#062318" />
          <rect x="26" y="22" width="268" height="136" rx="18" fill="#15803D" stroke="#78350F" strokeWidth="10" />
          <circle cx="88" cy="90" r="12" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
          <circle cx="192" cy="90" r="11" fill="#FACC15" stroke="#0F172A" strokeWidth="2" />
          <circle cx="212" cy="78" r="11" fill="#FF3B5C" stroke="#0F172A" strokeWidth="2" />
          <circle cx="212" cy="102" r="11" fill="#2D8CFF" stroke="#0F172A" strokeWidth="2" />
          <circle cx="232" cy="90" r="11" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2" />
          <line x1="18" y1="120" x2="72" y2="96" stroke="#FDE68A" strokeWidth="5" strokeLinecap="round" />
        </svg>
      );

    case 'tic-tac-toe':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#0B1933" />
          <path d="M134 26V154M186 26V154M82 68H238M82 112H238" stroke="#60A5FA" strokeWidth="5" strokeLinecap="round" />
          <path d="M96 36L120 58M120 36L96 58" stroke="#FF3B5C" strokeWidth="6" strokeLinecap="round" />
          <path d="M148 78L172 102M172 78L148 102" stroke="#FF3B5C" strokeWidth="6" strokeLinecap="round" />
          <circle cx="212" cy="47" r="13" stroke="#FACC15" strokeWidth="6" />
          <circle cx="108" cy="133" r="13" stroke="#FACC15" strokeWidth="6" />
        </svg>
      );

    case 'traffic-jam':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#1F0D18" />
          <rect x="64" y="20" width="192" height="140" rx="14" fill="#1E293B" stroke="#FB7185" strokeWidth="3" />
          <rect x="78" y="36" width="84" height="32" rx="8" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="172" y="34" width="34" height="72" rx="8" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="86" y="82" width="76" height="32" rx="8" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="148" y="118" width="90" height="30" rx="8" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );

    case 'dots-and-boxes':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#1B1033" />
          <rect x="96" y="38" width="64" height="52" fill="#FF3B5C" fillOpacity="0.38" />
          <rect x="160" y="90" width="64" height="52" fill="#2D8CFF" fillOpacity="0.38" />
          <path d="M96 38H224M96 90H224M160 142H224M96 38V90M160 38V142M224 90V142" stroke="#A78BFA" strokeWidth="5" strokeLinecap="round" />
          {[96, 160, 224].map((x) =>
            [38, 90, 142].map((y) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="6.5" fill="#FFFFFF" stroke="#090514" strokeWidth="2" />
            ))
          )}
        </svg>
      );

    case 'hot-potato':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#2C1207" />
          <circle cx="160" cy="96" r="54" fill="#F97316" fillOpacity="0.25" />
          <ellipse cx="160" cy="100" rx="44" ry="34" fill="#B45309" stroke="#FACC15" strokeWidth="3.5" />
          <path d="M172 68C184 48 196 44 206 50" stroke="#FDE047" strokeWidth="4" strokeLinecap="round" />
          <circle cx="208" cy="50" r="9" fill="#EF4444" stroke="#FEF08A" strokeWidth="2.5" />
          <circle cx="146" cy="96" r="5" fill="#FFFFFF" />
          <circle cx="174" cy="96" r="5" fill="#FFFFFF" />
          <path d="M148 112Q160 104 172 112" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'fruit-duel':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#0B2917" />
          <path d="M116 98A46 46 0 0 1 196 58Z" fill="#EF4444" stroke="#4ADE80" strokeWidth="6" />
          <path d="M126 122A46 46 0 0 0 206 82Z" fill="#EF4444" stroke="#4ADE80" strokeWidth="6" />
          <line x1="68" y1="142" x2="254" y2="38" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
          <circle cx="232" cy="128" r="14" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2.5" />
        </svg>
      );

    case 'whack-a-mole':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#241509" />
          <ellipse cx="102" cy="130" rx="46" ry="16" fill="#090514" stroke="#F59E0B" strokeWidth="3" />
          <ellipse cx="218" cy="130" rx="46" ry="16" fill="#090514" stroke="#F59E0B" strokeWidth="3" />
          <path d="M74 130V94C74 74 130 74 130 94V130Z" fill="#D97706" stroke="#FEF08A" strokeWidth="2.5" />
          <circle cx="92" cy="98" r="4" fill="#090514" />
          <circle cx="112" cy="98" r="4" fill="#090514" />
          <ellipse cx="102" cy="108" rx="8" ry="5" fill="#FB7185" />
          <g transform="translate(182 54) rotate(24)">
            <rect x="-24" y="-14" width="48" height="28" rx="8" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" />
            <rect x="-4" y="14" width="8" height="44" rx="4" fill="#FDE68A" />
          </g>
        </svg>
      );

    case 'mini-golf':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#082820" />
          <path d="M44 138H198V48H276" stroke="#22C55E" strokeWidth="44" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="170" y="64" width="52" height="16" rx="4" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="268" cy="48" r="10" fill="#090514" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="62" cy="138" r="9" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
        </svg>
      );

    case 'star-catcher':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#130E2F" />
          <path d="M96 38L102 52L116 54L106 64L108 78L96 71L84 78L86 64L76 54L90 52L96 38Z" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.8" />
          <path d="M214 52L220 66L234 68L224 78L226 92L214 85L202 92L204 78L194 68L208 66L214 52Z" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.8" />
          <path d="M118 128H202L190 156H130L118 128Z" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="3" />
        </svg>
      );

    case 'frogs-fight':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#082E22" />
          <circle cx="94" cy="102" r="44" fill="#16A34A" stroke="#86EFAC" strokeWidth="3" />
          <circle cx="226" cy="102" r="44" fill="#16A34A" stroke="#86EFAC" strokeWidth="3" />
          <circle cx="94" cy="96" r="22" fill="#4ADE80" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="226" cy="96" r="22" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.5" />
          <line x1="116" y1="96" x2="202" y2="96" stroke="#FB7185" strokeWidth="6" strokeLinecap="round" />
          <circle cx="160" cy="60" r="6" fill="#FACC15" />
        </svg>
      );

    case 'chess':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#141428" />
          {[0, 1, 2, 3].map((r) =>
            [0, 1, 2, 3].map((c) => (
              <rect
                key={`${r}-${c}`}
                x={88 + c * 36}
                y={18 + r * 36}
                width="36"
                height="36"
                fill={(r + c) % 2 === 0 ? '#E2E8F0' : '#334155'}
              />
            ))
          )}
          <path d="M142 128H178L170 76H150L142 128Z" fill="#FACC15" stroke="#090514" strokeWidth="2.5" />
          <circle cx="160" cy="62" r="14" fill="#FACC15" stroke="#090514" strokeWidth="2.5" />
          <path d="M160 38V50M154 44H166" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'money-grabber':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#291D08" />
          <path d="M120 72C102 92 98 136 120 148H200C222 136 218 92 200 72L184 52H136L120 72Z" fill="#D97706" stroke="#FEF08A" strokeWidth="3" />
          <text x="160" y="124" textAnchor="middle" fill="#FEF08A" fontSize="42" fontWeight="900">$</text>
          <circle cx="72" cy="60" r="15" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="248" cy="68" r="15" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="92" cy="118" r="12" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="234" cy="124" r="12" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );

    case 'brainrot-stack':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#2A0F28" />
          <rect x="116" y="122" width="88" height="34" rx="10" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.5" />
          <rect x="122" y="84" width="76" height="34" rx="10" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2.5" />
          <rect x="128" y="46" width="64" height="34" rx="10" fill="#F472B6" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="148" cy="62" r="4" fill="#FFFFFF" />
          <circle cx="172" cy="62" r="4" fill="#FFFFFF" />
          <path d="M150 72Q160 77 170 72" stroke="#090514" strokeWidth="3" strokeLinecap="round" />
          <path d="M138 100H182" stroke="#090514" strokeWidth="3" strokeLinecap="round" />
          <path d="M56 32L70 46M264 32L250 46" stroke="#FACC15" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );

    case 'explosive-festival':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#2B0E18" />
          <circle cx="96" cy="70" r="36" fill="#FACC15" fillOpacity="0.2" />
          <circle cx="222" cy="64" r="30" fill="#38BDF8" fillOpacity="0.2" />
          <path d="M96 34V106M60 70H132M72 46L120 94M120 46L72 94" stroke="#FACC15" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M222 36V92M194 64H250M202 44L242 84M242 44L202 84" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
          <path d="M144 102L160 66L176 102V148H144V102Z" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" />
          <path d="M152 148L160 170L168 148" fill="#FACC15" />
        </svg>
      );

    case 'piranha-rush':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#072529" />
          <path d="M0 132Q80 112 160 132T320 132V180H0V132Z" fill="#0E7490" />
          <ellipse cx="164" cy="92" rx="54" ry="34" fill="#FB7185" stroke="#FFFFFF" strokeWidth="3" />
          <polygon points="104,92 74,68 82,92 74,116" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="2" />
          <polygon points="198,94 218,86 210,104" fill="#FFFFFF" />
          <polygon points="184,104 202,96 196,114" fill="#FFFFFF" />
          <circle cx="188" cy="78" r="6" fill="#FFFFFF" />
          <circle cx="190" cy="78" r="3" fill="#090514" />
        </svg>
      );

    case 'frozen-beaks':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#0A2036" />
          <polygon points="40,148 92,102 228,102 280,148" fill="#BAE6FD" stroke="#FFFFFF" strokeWidth="3" />
          <ellipse cx="160" cy="84" rx="34" ry="42" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.5" />
          <ellipse cx="160" cy="92" rx="22" ry="28" fill="#F8FAFC" />
          <polygon points="150,74 170,74 160,88" fill="#FB923C" />
          <circle cx="148" cy="66" r="4" fill="#FFFFFF" />
          <circle cx="172" cy="66" r="4" fill="#FFFFFF" />
          <circle cx="148" cy="66" r="2" fill="#090514" />
          <circle cx="172" cy="66" r="2" fill="#090514" />
        </svg>
      );

    case 'yazy':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#231A09" />
          <rect x="64" y="48" width="60" height="60" rx="12" fill="#FFFFFF" stroke="#FACC15" strokeWidth="3.5" transform="rotate(-10 94 78)" />
          <circle cx="84" cy="68" r="5" fill="#090514" />
          <circle cx="104" cy="88" r="5" fill="#090514" />
          <rect x="132" y="64" width="60" height="60" rx="12" fill="#FFFFFF" stroke="#FF3B5C" strokeWidth="3.5" />
          <circle cx="148" cy="80" r="5" fill="#FF3B5C" />
          <circle cx="176" cy="80" r="5" fill="#FF3B5C" />
          <circle cx="162" cy="94" r="5" fill="#FF3B5C" />
          <circle cx="148" cy="108" r="5" fill="#FF3B5C" />
          <circle cx="176" cy="108" r="5" fill="#FF3B5C" />
          <rect x="198" y="42" width="60" height="60" rx="12" fill="#FFFFFF" stroke="#2D8CFF" strokeWidth="3.5" transform="rotate(12 228 72)" />
          <circle cx="228" cy="72" r="6" fill="#2D8CFF" />
        </svg>
      );

    case 'light-fingers':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#170F2E" />
          <polygon points="74,20 170,160 24,160" fill="#A78BFA" fillOpacity="0.22" />
          <polygon points="246,20 296,160 150,160" fill="#38BDF8" fillOpacity="0.22" />
          <polygon points="160,54 196,90 160,128 124,90" fill="#22D3EE" stroke="#FFFFFF" strokeWidth="3" />
          <polygon points="160,54 176,90 160,128 144,90" fill="#BAE6FD" fillOpacity="0.55" />
          <line x1="34" y1="36" x2="286" y2="144" stroke="#FF3B5C" strokeWidth="3" strokeDasharray="8 6" />
        </svg>
      );

    case 'happy-birds':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#0B1F38" />
          <circle cx="236" cy="90" r="38" stroke="#FACC15" strokeWidth="8" fill="none" />
          <ellipse cx="122" cy="92" rx="34" ry="26" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="3" />
          <path d="M96 92Q114 68 134 92Z" fill="#BAE6FD" />
          <polygon points="154,88 178,94 154,102" fill="#FACC15" />
          <circle cx="136" cy="84" r="5" fill="#FFFFFF" />
          <circle cx="138" cy="84" r="2.5" fill="#090514" />
        </svg>
      );

    case 'rat-race':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#26180A" />
          <path d="M32 62H288M32 118H288" stroke="#78350F" strokeWidth="4" strokeDasharray="10 8" />
          <polygon points="214,126 276,126 270,66" fill="#FACC15" stroke="#FEF08A" strokeWidth="3" />
          <circle cx="250" cy="108" r="6" fill="#D97706" />
          <circle cx="264" cy="116" r="4" fill="#D97706" />
          <ellipse cx="104" cy="92" rx="30" ry="18" fill="#CBD5E1" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="120" cy="76" r="10" fill="#FB7185" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="128" cy="90" r="3" fill="#090514" />
          <path d="M74 92Q48 84 38 98" stroke="#FB7185" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );

    case 'math-quiz':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#08241B" />
          <rect x="44" y="28" width="232" height="124" rx="14" fill="#0F172A" stroke="#34D399" strokeWidth="3.5" />
          <text x="160" y="88" textAnchor="middle" fill="#FFFFFF" fontFamily="Outfit, sans-serif" fontWeight="800" fontSize="34">
            7 × 8 = ?
          </text>
          <rect x="64" y="106" width="54" height="30" rx="8" fill="#FF3B5C" />
          <rect x="133" y="106" width="54" height="30" rx="8" fill="#22C55E" />
          <rect x="202" y="106" width="54" height="30" rx="8" fill="#2D8CFF" />
          <text x="91" y="126" textAnchor="middle" fill="#FFFFFF" fontWeight="800" fontSize="14">54</text>
          <text x="160" y="126" textAnchor="middle" fill="#052E16" fontWeight="800" fontSize="14">56</text>
          <text x="229" y="126" textAnchor="middle" fill="#FFFFFF" fontWeight="800" fontSize="14">48</text>
        </svg>
      );
  }
};
