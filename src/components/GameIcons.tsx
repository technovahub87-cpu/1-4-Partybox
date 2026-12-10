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
          <defs>
            <linearGradient id={`gr-bg-${uid}`} x1="0" y1="0" x2="320" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#120726" />
              <stop offset="55%" stopColor="#26114B" />
              <stop offset="100%" stopColor="#09152E" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#gr-bg-${uid})`} />
          <path d="M0 32H320" stroke="#A855F7" strokeWidth="14" />
          <path d="M0 39H320" stroke="#F0ABFC" strokeWidth="2.5" />
          <path d="M0 148H320" stroke="#0891B2" strokeWidth="14" />
          <path d="M0 141H320" stroke="#67E8F9" strokeWidth="2.5" />
          {/* Crystalline plasma stalactite & stalagmite */}
          <polygon points="108,39 124,84 140,39" fill="#EF4444" stroke="#FECACA" strokeWidth="2" />
          <polygon points="212,141 228,96 244,141" fill="#F59E0B" stroke="#FEF08A" strokeWidth="2" />
          {/* Warp trajectory trail */}
          <path d="M46 122C82 122 98 54 148 54C198 54 204 126 268 58" stroke="#FDE047" strokeWidth="3.5" strokeDasharray="7 6" strokeLinecap="round" />
          {/* Cyber sprinter inverted on ceiling */}
          <g transform="translate(154 58) scale(1,-1)">
            <path d="M-24 -6L-4 -4" stroke="#FB7185" strokeWidth="6" strokeLinecap="round" />
            <circle cx="2" cy="-12" r="9" fill="#F8FAFC" stroke="#FF3B5C" strokeWidth="2.5" />
            <path d="M-2 -2L8 12M2 -2L-8 14" stroke="#FF3B5C" strokeWidth="5.5" strokeLinecap="round" />
            <path d="M-4 -14H9L7 -9H-4Z" fill="#38BDF8" />
          </g>
          {/* Blue sprinter dashing floor */}
          <g transform="translate(268 120)">
            <path d="M-22 -4L-4 -2" stroke="#60A5FA" strokeWidth="6" strokeLinecap="round" />
            <circle cx="2" cy="-12" r="9" fill="#F8FAFC" stroke="#2D8CFF" strokeWidth="2.5" />
            <path d="M-2 -2L9 13M2 -2L-8 14" stroke="#2D8CFF" strokeWidth="5.5" strokeLinecap="round" />
            <path d="M-4 -14H9L7 -9H-4Z" fill="#FACC15" />
          </g>
          <circle cx="192" cy="90" r="10" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2.2" />
        </svg>
      );

    case 'sea-battle':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`sb-sky-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#041224" />
              <stop offset="48%" stopColor="#0B2E4E" />
              <stop offset="50%" stopColor="#075985" />
              <stop offset="100%" stopColor="#082F49" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#sb-sky-${uid})`} />
          <circle cx="160" cy="56" r="24" fill="#FEF08A" fillOpacity="0.22" />
          <path d="M0 102Q40 94 80 102T160 102T240 102T320 102" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="2.5" />
          <path d="M0 144Q40 136 80 144T160 144T240 144T320 144" stroke="#7DD3FC" strokeOpacity="0.35" strokeWidth="2.5" />
          {/* Left Red Cruiser */}
          <g transform="translate(82 122)">
            <path d="M-48 0L-34 16H36L52 -4H-42L-48 0Z" fill="#DC2626" stroke="#FFFFFF" strokeWidth="2" />
            <rect x="-18" y="-16" width="32" height="14" rx="3" fill="#475569" stroke="#E2E8F0" strokeWidth="1.6" />
            <line x1="12" y1="-10" x2="34" y2="-18" stroke="#FACC15" strokeWidth="4" strokeLinecap="round" />
          </g>
          {/* Right Blue Cruiser + Blast */}
          <g transform="translate(242 114)">
            <path d="M-44 -4L-30 14H34L46 0L38 -6H-44Z" fill="#2563EB" stroke="#FFFFFF" strokeWidth="2" />
            <rect x="-12" y="-17" width="28" height="13" rx="3" fill="#334155" stroke="#E2E8F0" strokeWidth="1.6" />
          </g>
          <path d="M116 102C148 34 198 34 226 94" stroke="#FDE047" strokeWidth="3" strokeDasharray="6 5" />
          <path d="M226 80L232 91L244 89L236 98L244 107L232 105L226 116L220 105L208 107L216 98L208 89L220 91Z" fill="#FB923C" stroke="#FEF08A" strokeWidth="1.5" />
        </svg>
      );

    case 'darts':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id={`dt-bg-${uid}`} cx="50%" cy="50%" r="65%">
              <stop offset="0%" stopColor="#14532D" />
              <stop offset="100%" stopColor="#071910" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#dt-bg-${uid})`} />
          <circle cx="160" cy="90" r="72" fill="#0F172A" stroke="#CBD5E1" strokeWidth="3.5" />
          <circle cx="160" cy="90" r="56" fill="#FAF5EC" stroke="#DC2626" strokeWidth="8" />
          <circle cx="160" cy="90" r="36" fill="#0F172A" stroke="#16A34A" strokeWidth="7" />
          <circle cx="160" cy="90" r="14" fill="#16A34A" stroke="#CBD5E1" strokeWidth="2" />
          <circle cx="160" cy="90" r="7" fill="#EF4444" stroke="#FEF08A" strokeWidth="1.8" />
          {/* Radial spider wires */}
          {[0, 36, 72, 108, 144].map((deg) => (
            <line
              key={deg}
              x1={160 + Math.cos((deg * Math.PI) / 180) * 58}
              y1={90 + Math.sin((deg * Math.PI) / 180) * 58}
              x2={160 - Math.cos((deg * Math.PI) / 180) * 58}
              y2={90 - Math.sin((deg * Math.PI) / 180) * 58}
              stroke="#94A3B8"
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
          ))}
          {/* Feathered Metallic Dart */}
          <g transform="translate(160 90) rotate(-36)">
            <line x1="0" y1="0" x2="22" y2="0" stroke="#E2E8F0" strokeWidth="3" strokeLinecap="round" />
            <rect x="20" y="-4" width="32" height="8" rx="3" fill="#FACC15" stroke="#0F172A" strokeWidth="1.5" />
            <line x1="52" y1="0" x2="72" y2="0" stroke="#F8FAFC" strokeWidth="3" />
            <path d="M68 0L88 -12H98L84 0L98 12H88L68 0Z" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="1.6" strokeLinejoin="round" />
          </g>
        </svg>
      );

    case 'wrestle':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`wr-mat-${uid}`} x1="0" y1="20" x2="0" y2="170" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#312E81" />
              <stop offset="100%" stopColor="#1E1B4B" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="#2A0918" />
          <path d="M36 154L64 34H256L284 154Z" fill={`url(#wr-mat-${uid})`} stroke="#FACC15" strokeWidth="4" />
          <path d="M52 140L76 48H244L268 140Z" stroke="#FF3B5C" strokeWidth="3.5" />
          {/* Left Red Luchador */}
          <g transform="translate(114 96)">
            <ellipse cx="0" cy="26" rx="22" ry="7" fill="#090514" fillOpacity="0.45" />
            <path d="M-22 -4C-22 -18 22 -18 22 -4L16 20H-16L-22 -4Z" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.2" />
            <circle cx="0" cy="-22" r="14" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.2" />
            <path d="M-8 -24H8V-18H-8Z" fill="#FEF08A" />
          </g>
          {/* Right Blue Luchador */}
          <g transform="translate(206 96)">
            <ellipse cx="0" cy="26" rx="22" ry="7" fill="#090514" fillOpacity="0.45" />
            <path d="M-22 -4C-22 -18 22 -18 22 -4L16 20H-16L-22 -4Z" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.2" />
            <circle cx="0" cy="-22" r="14" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.2" />
            <path d="M-8 -24H8V-18H-8Z" fill="#FFFFFF" />
          </g>
          <path d="M160 56L168 78L190 74L172 92L186 114L160 100L136 114L148 92L130 74L152 78Z" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );

    case 'broken-tiles':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`bt-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#082032" />
              <stop offset="100%" stopColor="#04101E" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#bt-bg-${uid})`} />
          <ellipse cx="160" cy="146" rx="130" ry="26" fill="#22D3EE" fillOpacity="0.12" />
          {[
            { x: 90, y: 66, top: '#22D3EE', rim: '#0E7490', cracked: false },
            { x: 160, y: 66, top: '#F59E0B', rim: '#B45309', cracked: true },
            { x: 230, y: 66, top: '#38BDF8', rim: '#0369A1', cracked: false },
            { x: 125, y: 118, top: '#FB7185', rim: '#BE123C', cracked: true },
            { x: 195, y: 118, top: '#4ADE80', rim: '#15803D', cracked: false },
          ].map((h, idx) => (
            <g key={idx}>
              <polygon
                points={`${h.x - 28},${h.y + 12} ${h.x},${h.y + 27} ${h.x + 28},${h.y + 12} ${h.x + 28},${h.y + 22} ${h.x},${h.y + 37} ${h.x - 28},${h.y + 22}`}
                fill={h.rim}
              />
              <polygon
                points={`${h.x},${h.y - 25} ${h.x + 28},${h.y - 11} ${h.x + 28},${h.y + 12} ${h.x},${h.y + 27} ${h.x - 28},${h.y + 12} ${h.x - 28},${h.y - 11}`}
                fill={h.top}
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              {h.cracked && (
                <path
                  d={`M${h.x - 10} ${h.y - 12}L${h.x + 2} ${h.y}L${h.x - 8} ${h.y + 11}M${h.x + 2} ${h.y}L${h.x + 15} ${h.y + 5}`}
                  stroke="#090514"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              )}
            </g>
          ))}
          <g transform="translate(160 54)">
            <ellipse cx="0" cy="14" rx="14" ry="5" fill="#04101E" fillOpacity="0.45" />
            <rect x="-10" y="-12" width="20" height="20" rx="6" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2" />
            <circle cx="0" cy="-19" r="9" fill="#F8FAFC" stroke="#FF3B5C" strokeWidth="2" />
            <rect x="0" y="-21" width="8" height="4" rx="2" fill="#0F172A" />
          </g>
          <polygon points="230,48 238,58 230,68 222,58" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.8" />
        </svg>
      );

    case 'ludo':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#29180B" />
          <rect x="78" y="10" width="164" height="160" rx="16" fill="#FFFBEB" stroke="#D97706" strokeWidth="5" />
          <rect x="86" y="18" width="56" height="56" rx="10" fill="#FF3B5C" stroke="#991B1B" strokeWidth="2" />
          <rect x="178" y="18" width="56" height="56" rx="10" fill="#22C55E" stroke="#166534" strokeWidth="2" />
          <rect x="86" y="106" width="56" height="56" rx="10" fill="#FACC15" stroke="#A16207" strokeWidth="2" />
          <rect x="178" y="106" width="56" height="56" rx="10" fill="#2D8CFF" stroke="#1E40AF" strokeWidth="2" />
          <polygon points="142,74 178,74 160,90" fill="#22C55E" />
          <polygon points="142,106 178,106 160,90" fill="#FACC15" />
          <polygon points="142,74 142,106 160,90" fill="#FF3B5C" />
          <polygon points="178,74 178,106 160,90" fill="#2D8CFF" />
          <circle cx="160" cy="90" r="7" fill="#FEF08A" stroke="#78350F" strokeWidth="2" />
          {/* Sculpted crown pawn pieces */}
          <g transform="translate(114 46)">
            <ellipse cx="0" cy="8" rx="10" ry="4" fill="#7F1D1D" />
            <path d="M-8 6L-5 -8H5L8 6Z" fill="#FFFFFF" stroke="#991B1B" strokeWidth="2" />
            <circle cx="0" cy="-11" r="6" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2" />
          </g>
          <g transform="translate(206 134)">
            <ellipse cx="0" cy="8" rx="10" ry="4" fill="#1E3A8A" />
            <path d="M-8 6L-5 -8H5L8 6Z" fill="#FFFFFF" stroke="#1E40AF" strokeWidth="2" />
            <circle cx="0" cy="-11" r="6" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2" />
          </g>
          {/* 3D Die */}
          <rect x="260" y="64" width="38" height="38" rx="9" fill="#FFFFFF" stroke="#D97706" strokeWidth="2.5" transform="rotate(-12 279 83)" />
          <circle cx="272" cy="76" r="3" fill="#0F172A" />
          <circle cx="286" cy="90" r="3" fill="#0F172A" />
          <circle cx="279" cy="83" r="3" fill="#DC2626" />
        </svg>
      );

    case 'pool':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id={`pl-felt-${uid}`} cx="160" cy="90" r="145" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#16A34A" />
              <stop offset="100%" stopColor="#065F46" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill="#061E14" />
          <rect x="20" y="18" width="280" height="144" rx="20" fill={`url(#pl-felt-${uid})`} stroke="#78350F" strokeWidth="12" />
          {/* Corner & side pockets */}
          {[
            [30, 28],
            [160, 24],
            [290, 28],
            [30, 152],
            [160, 156],
            [290, 152],
          ].map(([px, py], i) => (
            <circle key={i} cx={px} cy={py} r="10" fill="#090D16" stroke="#D97706" strokeWidth="2.5" />
          ))}
          {/* Glossy Pool Balls */}
          {[
            { x: 92, y: 92, c: '#F8FAFC', n: '' },
            { x: 186, y: 92, c: '#FACC15', n: '1' },
            { x: 207, y: 80, c: '#FF3B5C', n: '3' },
            { x: 207, y: 104, c: '#2D8CFF', n: '2' },
            { x: 228, y: 92, c: '#111827', n: '8' },
          ].map((b, i) => (
            <g key={i}>
              <ellipse cx={b.x + 2} cy={b.y + 4} rx="11" ry="9" fill="#022C22" fillOpacity="0.45" />
              <circle cx={b.x} cy={b.y} r="11" fill={b.c} stroke="#0F172A" strokeWidth="1.5" />
              {b.n && (
                <>
                  <circle cx={b.x} cy={b.y} r="4.8" fill="#FFFFFF" />
                  <text x={b.x} y={b.y + 2.5} textAnchor="middle" fill="#0F172A" fontSize="7" fontWeight="900">
                    {b.n}
                  </text>
                </>
              )}
              <circle cx={b.x - 3.5} cy={b.y - 3.5} r="2.5" fill="#FFFFFF" fillOpacity="0.7" />
            </g>
          ))}
          {/* Tapered inlaid pool cue */}
          <path d="M8 134L76 99" stroke="#78350F" strokeWidth="7" strokeLinecap="round" />
          <path d="M40 118L76 99" stroke="#FDE68A" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="76" y1="99" x2="80" y2="97" stroke="#38BDF8" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );

    case 'tic-tac-toe':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#0E172A" />
          <rect x="64" y="14" width="192" height="152" rx="18" fill="#1E293B" stroke="#D97706" strokeWidth="3.5" />
          <path d="M128 28V152M192 28V152M80 68H240M80 112H240" stroke="#94A3B8" strokeWidth="4.5" strokeLinecap="round" />
          {/* Glowing X pieces */}
          <path d="M90 36L114 58M114 36L90 58" stroke="#FF3B5C" strokeWidth="7" strokeLinecap="round" />
          <path d="M148 79L172 101M172 79L148 101" stroke="#FF3B5C" strokeWidth="7" strokeLinecap="round" />
          <path d="M206 122L230 144M230 122L206 144" stroke="#FF3B5C" strokeWidth="7" strokeLinecap="round" />
          {/* Glowing O pieces */}
          <circle cx="218" cy="47" r="13" stroke="#38BDF8" strokeWidth="6.5" />
          <circle cx="102" cy="133" r="13" stroke="#38BDF8" strokeWidth="6.5" />
          {/* Diagonal Victory Strike */}
          <line x1="84" y1="30" x2="236" y2="150" stroke="#FDE047" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );

    case 'traffic-jam':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`tj-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1B1024" />
              <stop offset="100%" stopColor="#0E172A" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#tj-bg-${uid})`} />
          <rect x="46" y="16" width="228" height="148" rx="16" fill="#1E293B" stroke="#FB7185" strokeWidth="3.5" />
          <path d="M56 54H264M56 90H264M56 126H264" stroke="#334155" strokeWidth="1.5" strokeDasharray="8 6" />
          {/* Exit Ramp Arrow */}
          <path d="M268 78L290 90L268 102V94H250V86H268V78Z" fill="#22C55E" stroke="#FFFFFF" strokeWidth="1.5" />
          {/* Hero Sports Car with windshield & headlights */}
          <g transform="translate(64 72)">
            <rect x="0" y="0" width="84" height="36" rx="11" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.2" />
            <rect x="20" y="6" width="38" height="24" rx="6" fill="#0F172A" />
            <rect x="26" y="9" width="18" height="18" rx="3" fill="#38BDF8" fillOpacity="0.65" />
            <circle cx="78" cy="9" r="3.5" fill="#FEF08A" />
            <circle cx="78" cy="27" r="3.5" fill="#FEF08A" />
          </g>
          {/* Yellow Taxi */}
          <g transform="translate(170 24)">
            <rect x="0" y="0" width="38" height="78" rx="10" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2.2" />
            <rect x="6" y="18" width="26" height="36" rx="5" fill="#0F172A" />
            <rect x="10" y="22" width="18" height="12" rx="2" fill="#BAE6FD" fillOpacity="0.7" />
          </g>
          {/* Emerald Van */}
          <g transform="translate(154 114)">
            <rect x="0" y="0" width="94" height="36" rx="10" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2.2" />
            <rect x="14" y="6" width="58" height="24" rx="5" fill="#0F172A" />
          </g>
          {/* Cobalt Coupe */}
          <g transform="translate(64 24)">
            <rect x="0" y="0" width="84" height="36" rx="10" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.2" />
            <rect x="18" y="6" width="44" height="24" rx="5" fill="#0F172A" />
          </g>
        </svg>
      );

    case 'dots-and-boxes':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#160E2E" />
          <rect x="68" y="20" width="184" height="140" rx="18" fill="#1E133D" stroke="#A78BFA" strokeWidth="3" />
          <rect x="96" y="38" width="64" height="52" rx="6" fill="#FF3B5C" fillOpacity="0.45" />
          <text x="128" y="71" textAnchor="middle" fill="#FFFFFF" fontSize="20" fontWeight="900">P1</text>
          <rect x="160" y="90" width="64" height="52" rx="6" fill="#2D8CFF" fillOpacity="0.45" />
          <text x="192" y="123" textAnchor="middle" fill="#FFFFFF" fontSize="20" fontWeight="900">P2</text>
          <path d="M96 38H160M96 90H160M96 38V90M160 38V90" stroke="#FF3B5C" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M160 90H224M160 142H224M160 90V142M224 90V142" stroke="#2D8CFF" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M160 38H224" stroke="#FACC15" strokeWidth="5.5" strokeLinecap="round" />
          {[96, 160, 224].map((x) =>
            [38, 90, 142].map((y) => (
              <g key={`${x}-${y}`}>
                <circle cx={x} cy={y} r="8" fill="#FDE047" stroke="#090514" strokeWidth="2" />
                <circle cx={x - 2} cy={y - 2} r="2.5" fill="#FFFFFF" />
              </g>
            ))
          )}
        </svg>
      );

    case 'hot-potato':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id={`hp-glow-${uid}`} cx="160" cy="94" r="78" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F97316" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#260A04" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill="#260A04" />
          <circle cx="160" cy="94" r="78" fill={`url(#hp-glow-${uid})`} />
          <ellipse cx="160" cy="144" rx="112" ry="20" fill="#140604" stroke="#EA580C" strokeWidth="2.5" />
          <ellipse cx="160" cy="100" rx="48" ry="36" fill="#C2410C" stroke="#FEF08A" strokeWidth="3" />
          <ellipse cx="148" cy="88" rx="18" ry="11" fill="#FB923C" fillOpacity="0.55" />
          {/* Sizzling Fuse & Sparks */}
          <path d="M174 66C188 46 202 42 214 50" stroke="#FDE047" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="216" cy="50" r="10" fill="#EF4444" stroke="#FEF08A" strokeWidth="2.5" />
          <path d="M216 32V42M232 50H222M228 38L222 44" stroke="#FEF08A" strokeWidth="2.5" strokeLinecap="round" />
          {/* Panicked Expressive Eyes */}
          <circle cx="144" cy="96" r="7.5" fill="#FFFFFF" />
          <circle cx="176" cy="96" r="7.5" fill="#FFFFFF" />
          <circle cx="145" cy="96" r="3.5" fill="#090514" />
          <circle cx="177" cy="96" r="3.5" fill="#090514" />
          <path d="M146 116Q160 107 174 116" stroke="#FEF08A" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );

    case 'fruit-duel':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#0A2314" />
          {/* Dojo wooden deck hint */}
          <rect x="0" y="144" width="320" height="36" fill="#451A03" />
          {/* Sliced Watermelon Halves */}
          <g transform="translate(-8 -6)">
            <path d="M98 98A48 48 0 0 1 186 58Z" fill="#FB7185" stroke="#22C55E" strokeWidth="7" />
            <circle cx="130" cy="78" r="2.5" fill="#090514" />
            <circle cx="148" cy="70" r="2.5" fill="#090514" />
          </g>
          <g transform="translate(8 10)">
            <path d="M126 124A48 48 0 0 0 214 84Z" fill="#FB7185" stroke="#22C55E" strokeWidth="7" />
            <circle cx="164" cy="112" r="2.5" fill="#090514" />
            <circle cx="182" cy="102" r="2.5" fill="#090514" />
          </g>
          {/* Glossy Orange & Pineapple */}
          <circle cx="248" cy="118" r="20" fill="#F97316" stroke="#FDE047" strokeWidth="2.5" />
          <circle cx="242" cy="111" r="5" fill="#FFFFFF" fillOpacity="0.6" />
          <circle cx="72" cy="54" r="14" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
          {/* Glowing Katana Slash Trail */}
          <path d="M52 146L266 30" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
          <path d="M52 146L266 30" stroke="#4ADE80" strokeWidth="12" strokeOpacity="0.35" strokeLinecap="round" />
        </svg>
      );

    case 'whack-a-mole':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`wam-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#14532D" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#wam-bg-${uid})`} />
          <ellipse cx="160" cy="145" rx="140" ry="45" fill="#166534" />
          {/* Burrows */}
          <ellipse cx="96" cy="128" rx="46" ry="16" fill="#27140A" stroke="#92400E" strokeWidth="3.5" />
          <ellipse cx="222" cy="128" rx="46" ry="16" fill="#27140A" stroke="#92400E" strokeWidth="3.5" />
          {/* Golden Mole */}
          <path d="M68 128V88C68 68 124 68 124 88V128Z" fill="#FACC15" stroke="#FEF08A" strokeWidth="2.5" />
          <circle cx="86" cy="94" r="4.5" fill="#090514" />
          <circle cx="106" cy="94" r="4.5" fill="#090514" />
          <circle cx="84.5" cy="92.5" r="1.5" fill="#FFFFFF" />
          <circle cx="104.5" cy="92.5" r="1.5" fill="#FFFFFF" />
          <ellipse cx="96" cy="104" rx="8.5" ry="5.5" fill="#FB7185" />
          {/* Helmeted Decoy Mole */}
          <path d="M196 128V94C196 76 248 76 248 94V128Z" fill="#92400E" />
          <path d="M192 92C192 70 252 70 252 92Z" fill="#94A3B8" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="212" cy="102" r="3.5" fill="#090514" />
          <circle cx="232" cy="102" r="3.5" fill="#090514" />
          {/* Cushioned Mallet */}
          <g transform="translate(166 50) rotate(28)">
            <rect x="-26" y="-14" width="52" height="28" rx="9" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" />
            <rect x="-4" y="14" width="8" height="44" rx="4" fill="#FDE68A" />
          </g>
        </svg>
      );

    case 'mini-golf':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#06291E" />
          {/* Contoured Turf Course */}
          <path d="M46 138H206V52H274" stroke="#78350F" strokeWidth="54" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M46 138H206V52H274" stroke="#16A34A" strokeWidth="44" strokeLinecap="round" strokeLinejoin="round" />
          {/* Windmill Blade Obstacle */}
          <g transform="translate(174 88)">
            <circle cx="0" cy="0" r="8" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="2" />
            <rect x="-3" y="-30" width="6" height="60" rx="3" fill="#FDE047" />
            <rect x="-30" y="-3" width="60" height="6" rx="3" fill="#FDE047" />
          </g>
          {/* Flag & Glowing Cup */}
          <circle cx="268" cy="52" r="10" fill="#090514" stroke="#86EFAC" strokeWidth="2" />
          <line x1="268" y1="52" x2="268" y2="18" stroke="#FFFFFF" strokeWidth="2.5" />
          <polygon points="268,18 292,25 268,32" fill="#FF3B5C" />
          {/* Golf Ball & Aim Dotted Trail */}
          <line x1="74" y1="138" x2="146" y2="138" stroke="#FDE047" strokeWidth="2.5" strokeDasharray="5 5" />
          <circle cx="62" cy="138" r="10" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
        </svg>
      );

    case 'star-catcher':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`sc-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0E0B26" />
              <stop offset="100%" stopColor="#1E1B4B" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#sc-bg-${uid})`} />
          {/* Shooting Star Trail */}
          <path d="M58 24L96 58" stroke="#FDE047" strokeWidth="4" strokeOpacity="0.45" strokeLinecap="round" />
          <path d="M96 38L102 52L116 54L106 64L108 78L96 71L84 78L86 64L76 54L90 52L96 38Z" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.8" />
          {/* Radiant Comet */}
          <path d="M248 34L214 68" stroke="#38BDF8" strokeWidth="4" strokeOpacity="0.45" strokeLinecap="round" />
          <path d="M214 52L220 66L234 68L224 78L226 92L214 85L202 92L204 78L194 68L208 66L214 52Z" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.8" />
          {/* Shaded Star Basket Vessel */}
          <path d="M114 126H206L192 158H128L114 126Z" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="3" />
          <ellipse cx="160" cy="126" rx="46" ry="7" fill="#FDE047" fillOpacity="0.45" />
        </svg>
      );

    case 'frogs-fight':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <rect width="320" height="180" fill="#062922" />
          {/* Water Ripples */}
          <circle cx="94" cy="104" r="52" stroke="#2DD4BF" strokeOpacity="0.25" strokeWidth="2" />
          <circle cx="226" cy="104" r="52" stroke="#2DD4BF" strokeOpacity="0.25" strokeWidth="2" />
          {/* Lily Pads */}
          <path d="M94 104L132 82A44 44 0 1 1 124 72Z" fill="#16A34A" stroke="#86EFAC" strokeWidth="3" />
          <path d="M226 104L188 82A44 44 0 1 0 196 72Z" fill="#16A34A" stroke="#86EFAC" strokeWidth="3" />
          {/* Expressive Frogs */}
          <circle cx="94" cy="96" r="22" fill="#4ADE80" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="84" cy="76" r="7" fill="#FFFFFF" />
          <circle cx="104" cy="76" r="7" fill="#FFFFFF" />
          <circle cx="85" cy="76" r="3" fill="#090514" />
          <circle cx="105" cy="76" r="3" fill="#090514" />
          <circle cx="226" cy="96" r="22" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="216" cy="76" r="7" fill="#FFFFFF" />
          <circle cx="236" cy="76" r="7" fill="#FFFFFF" />
          <circle cx="215" cy="76" r="3" fill="#090514" />
          <circle cx="235" cy="76" r="3" fill="#090514" />
          {/* Elastic Tongue + Golden Fly */}
          <path d="M114 96Q160 80 160 62" stroke="#FB7185" strokeWidth="5.5" strokeLinecap="round" fill="none" />
          <ellipse cx="160" cy="58" rx="7" ry="5" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.5" />
        </svg>
      );

    case 'chess':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`ch-bg-${uid}`} x1="0" y1="0" x2="320" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1B1329" />
              <stop offset="100%" stopColor="#0E172A" />
            </linearGradient>
            <linearGradient id={`ch-gold-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="55%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#92400E" />
            </linearGradient>
            <linearGradient id={`ch-ivory-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#ch-bg-${uid})`} />
          {/* Mahogany Board Frame */}
          <rect x="64" y="12" width="192" height="156" rx="10" fill="#451A03" stroke="#D97706" strokeWidth="2.5" />
          {[0, 1, 2, 3].map((r) =>
            [0, 1, 2, 3].map((c) => (
              <rect
                key={`${r}-${c}`}
                x={76 + c * 42}
                y={20 + r * 35}
                width="42"
                height="35"
                fill={(r + c) % 2 === 0 ? '#F5E6C8' : '#5C3A21'}
              />
            ))
          )}
          {/* Legal Move Emerald Glow */}
          <circle cx="139" cy="72" r="9" fill="#22C55E" fillOpacity="0.85" stroke="#DCFCE7" strokeWidth="2" />
          {/* Sculpted Ivory Knight Left */}
          <path
            d="M84 142H116L113 130H87L84 142Z M90 130C90 112 95 96 108 86L102 74L114 70C120 78 122 88 116 98C110 108 112 120 112 130H90Z"
            fill={`url(#ch-ivory-${uid})`}
            stroke="#1E293B"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Sculpted Golden King Center-Right */}
          <ellipse cx="181" cy="144" rx="22" ry="5" fill="#090514" fillOpacity="0.45" />
          <path d="M161 142H201L195 128H167L161 142Z" fill={`url(#ch-gold-${uid})`} stroke="#451A03" strokeWidth="2" />
          <path d="M168 128C171 108 172 90 165 76H197C190 90 191 108 194 128H168Z" fill={`url(#ch-gold-${uid})`} stroke="#451A03" strokeWidth="2" />
          <path d="M164 76L173 60L181 70L189 60L198 76H164Z" fill={`url(#ch-gold-${uid})`} stroke="#451A03" strokeWidth="2" strokeLinejoin="round" />
          <path d="M181 42V58M175 49H187" stroke="#FEF08A" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );

    case 'money-grabber':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id={`mg-bg-${uid}`} cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#143D32" />
              <stop offset="100%" stopColor="#091518" />
            </radialGradient>
            <linearGradient id={`mg-sack-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="60%" stopColor="#D97706" />
              <stop offset="100%" stopColor="#78350F" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#mg-bg-${uid})`} />
          {/* Steel Vault Gear Door */}
          <circle cx="160" cy="86" r="68" fill="#1E293B" stroke="#64748B" strokeWidth="5" />
          <circle cx="160" cy="86" r="52" fill="#0F172A" stroke="#94A3B8" strokeWidth="2" strokeDasharray="8 6" />
          {/* Shaded Loot Sack */}
          <ellipse cx="160" cy="150" rx="48" ry="8" fill="#000000" fillOpacity="0.45" />
          <path
            d="M118 78C98 100 96 138 118 148H202C224 138 222 100 202 78L182 58H138L118 78Z"
            fill={`url(#mg-sack-${uid})`}
            stroke="#FEF9C3"
            strokeWidth="2.8"
          />
          <rect x="136" y="54" width="48" height="9" rx="4.5" fill="#DC2626" stroke="#FFFFFF" strokeWidth="1.5" />
          <text x="160" y="128" textAnchor="middle" fill="#FEF9C3" fontSize="40" fontWeight="900">$</text>
          {/* Floating Diamonds & Coins */}
          <polygon points="62,56 76,44 90,56 76,74" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="2" />
          <polygon points="242,48 256,36 270,48 256,66" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="2" />
          <circle cx="76" cy="118" r="14" fill="#FACC15" stroke="#FEF9C3" strokeWidth="2.5" />
          <circle cx="246" cy="116" r="15" fill="#FACC15" stroke="#FEF9C3" strokeWidth="2.5" />
        </svg>
      );

    case 'brainrot-stack':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`br-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B0764" />
              <stop offset="100%" stopColor="#1E1B4B" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#br-bg-${uid})`} />
          {/* Laser Bonus Gate */}
          <line x1="20" y1="62" x2="300" y2="62" stroke="#FACC15" strokeWidth="2.5" strokeDasharray="7 5" />
          <circle cx="24" cy="62" r="6" fill="#FDE047" />
          <circle cx="296" cy="62" r="6" fill="#FDE047" />
          {/* Base Capybara Cube */}
          <rect x="108" y="122" width="104" height="38" rx="14" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="138" cy="140" r="6" fill="#FFFFFF" />
          <circle cx="182" cy="140" r="6" fill="#FFFFFF" />
          <circle cx="139" cy="140" r="3" fill="#090514" />
          <circle cx="181" cy="140" r="3" fill="#090514" />
          <path d="M150 148Q160 155 170 148" stroke="#090514" strokeWidth="3" strokeLinecap="round" />
          {/* Middle Frog-Duck */}
          <rect x="118" y="82" width="84" height="36" rx="13" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="142" cy="96" r="7" fill="#FFFFFF" />
          <circle cx="178" cy="96" r="7" fill="#FFFFFF" />
          <circle cx="144" cy="95" r="3.2" fill="#090514" />
          <circle cx="176" cy="95" r="3.2" fill="#090514" />
          <ellipse cx="160" cy="107" rx="12" ry="5" fill="#FACC15" />
          {/* Top Googly Meme Cat */}
          <polygon points="134,46 142,26 152,44" fill="#F472B6" stroke="#FFFFFF" strokeWidth="2" />
          <polygon points="186,46 178,26 168,44" fill="#F472B6" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="128" y="42" width="64" height="36" rx="13" fill="#F472B6" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="146" cy="57" r="7" fill="#FFFFFF" />
          <circle cx="174" cy="57" r="7" fill="#FFFFFF" />
          <circle cx="144" cy="58" r="3.2" fill="#090514" />
          <circle cx="176" cy="56" r="3.2" fill="#090514" />
          <path d="M150 67Q160 73 170 67" stroke="#090514" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );

    case 'explosive-festival':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`ef-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1B0A28" />
              <stop offset="100%" stopColor="#3B0D24" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#ef-bg-${uid})`} />
          {/* Neon Starbursts */}
          <circle cx="88" cy="64" r="38" fill="#FACC15" fillOpacity="0.18" />
          <circle cx="232" cy="58" r="34" fill="#38BDF8" fillOpacity="0.2" />
          <path d="M88 26V102M50 64H126M62 38L114 90M114 38L62 90" stroke="#FDE047" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M232 24V92M198 58H266M208 34L256 82M256 34L208 82" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
          {/* Glowing Festival Lantern */}
          <ellipse cx="160" cy="108" rx="28" ry="34" fill="#FF3B5C" stroke="#FEF08A" strokeWidth="2.8" />
          <ellipse cx="160" cy="108" rx="14" ry="32" fill="none" stroke="#FCA5A5" strokeWidth="1.6" />
          <rect x="148" y="70" width="24" height="7" rx="3" fill="#FACC15" />
          <rect x="148" y="140" width="24" height="7" rx="3" fill="#FACC15" />
          <path d="M160 147V168M154 147L151 164M166 147L169 164" stroke="#FACC15" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );

    case 'piranha-rush':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`pr-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#063B44" />
              <stop offset="100%" stopColor="#041920" />
            </linearGradient>
            <radialGradient id={`pr-fish-${uid}`} cx="40%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#FDA4AF" />
              <stop offset="55%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#881337" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#pr-bg-${uid})`} />
          {/* Current Ripples & Bubbles */}
          <path d="M0 132Q80 110 160 132T320 132V180H0V132Z" fill="#0E7490" fillOpacity="0.65" />
          <path d="M18 48Q78 36 138 48" stroke="#2DD4BF" strokeOpacity="0.35" strokeWidth="3" strokeLinecap="round" />
          <circle cx="58" cy="110" r="6" fill="#99F6E4" fillOpacity="0.45" />
          <circle cx="72" cy="86" r="4" fill="#99F6E4" fillOpacity="0.55" />
          <circle cx="264" cy="64" r="9" fill="#FACC15" stroke="#FEF9C3" strokeWidth="2" />
          {/* Shaded Piranha */}
          <polygon points="104,90 66,62 80,90 66,118" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="2.4" strokeLinejoin="round" />
          <polygon points="150,56 172,42 180,62" fill="#FB7185" stroke="#FFFFFF" strokeWidth="2" />
          <ellipse cx="164" cy="90" rx="56" ry="34" fill={`url(#pr-fish-${uid})`} stroke="#FFFFFF" strokeWidth="2.8" />
          <path d="M188 94Q208 104 220 92" stroke="#090514" strokeWidth="4" strokeLinecap="round" />
          <polygon points="196,95 204,88 206,99" fill="#FFFFFF" />
          <polygon points="208,95 216,89 216,100" fill="#FFFFFF" />
          <circle cx="188" cy="76" r="7.5" fill="#FFFFFF" />
          <circle cx="190" cy="76" r="3.5" fill="#090514" />
        </svg>
      );

    case 'frozen-beaks':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`fb-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0C2A4D" />
              <stop offset="100%" stopColor="#081526" />
            </linearGradient>
            <linearGradient id={`fb-ice-${uid}`} x1="0" y1="100" x2="0" y2="160" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E0F2FE" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#fb-bg-${uid})`} />
          {/* Ice Floe Slab */}
          <polygon points="36,154 88,104 232,104 284,154" fill={`url(#fb-ice-${uid})`} stroke="#FFFFFF" strokeWidth="3" strokeLinejoin="round" />
          <polygon points="52,154 268,154 252,166 68,166" fill="#0284C7" />
          {/* Expressive Shaded Penguin */}
          <ellipse cx="160" cy="84" rx="34" ry="42" fill="#0F172A" stroke="#BAE6FD" strokeWidth="2.8" />
          <ellipse cx="160" cy="92" rx="22" ry="29" fill="#F8FAFC" />
          {/* Warm Scarf */}
          <path d="M134 94Q160 104 186 94" stroke="#FF3B5C" strokeWidth="8" strokeLinecap="round" />
          <polygon points="150,74 170,74 160,89" fill="#FB923C" stroke="#7C2D12" strokeWidth="1.5" />
          <circle cx="147" cy="65" r="5" fill="#FFFFFF" />
          <circle cx="173" cy="65" r="5" fill="#FFFFFF" />
          <circle cx="148" cy="65" r="2.4" fill="#090514" />
          <circle cx="172" cy="65" r="2.4" fill="#090514" />
        </svg>
      );

    case 'yazy':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <radialGradient id={`yz-bg-${uid}`} cx="50%" cy="50%" r="70%">
              <stop offset="0%" stopColor="#14532D" />
              <stop offset="100%" stopColor="#052E16" />
            </radialGradient>
            <linearGradient id={`yz-die-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#E2E8F0" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#yz-bg-${uid})`} />
          {/* Mahogany Table Edge */}
          <rect x="8" y="8" width="304" height="164" rx="18" stroke="#92400E" strokeWidth="6" />
          {/* 3 Shaded Dice */}
          <g transform="rotate(-11 94 82)">
            <rect x="62" y="50" width="60" height="60" rx="13" fill={`url(#yz-die-${uid})`} stroke="#FACC15" strokeWidth="3.5" />
            <circle cx="80" cy="68" r="5.5" fill="#090514" />
            <circle cx="104" cy="92" r="5.5" fill="#090514" />
          </g>
          <rect x="130" y="64" width="62" height="62" rx="13" fill={`url(#yz-die-${uid})`} stroke="#FF3B5C" strokeWidth="3.5" />
          <circle cx="146" cy="80" r="5" fill="#FF3B5C" />
          <circle cx="176" cy="80" r="5" fill="#FF3B5C" />
          <circle cx="161" cy="95" r="5" fill="#FF3B5C" />
          <circle cx="146" cy="110" r="5" fill="#FF3B5C" />
          <circle cx="176" cy="110" r="5" fill="#FF3B5C" />
          <g transform="rotate(12 228 74)">
            <rect x="198" y="44" width="60" height="60" rx="13" fill={`url(#yz-die-${uid})`} stroke="#2D8CFF" strokeWidth="3.5" />
            <circle cx="228" cy="74" r="6.5" fill="#2D8CFF" />
          </g>
        </svg>
      );

    case 'light-fingers':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`lf-bg-${uid}`} x1="0" y1="0" x2="320" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#130B2E" />
              <stop offset="100%" stopColor="#070514" />
            </linearGradient>
            <linearGradient id={`lf-gem-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E0F2FE" />
              <stop offset="50%" stopColor="#22D3EE" />
              <stop offset="100%" stopColor="#7C3AED" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#lf-bg-${uid})`} />
          <polygon points="72,14 172,164 20,164" fill="#A78BFA" fillOpacity="0.22" />
          <polygon points="248,14 300,164 148,164" fill="#38BDF8" fillOpacity="0.22" />
          {/* Faceted Crystal Prism */}
          <polygon points="160,44 202,90 160,136 118,90" fill={`url(#lf-gem-${uid})`} stroke="#FFFFFF" strokeWidth="3" />
          <polygon points="160,44 178,90 160,136 142,90" fill="#FFFFFF" fillOpacity="0.35" />
          <line x1="28" y1="34" x2="292" y2="146" stroke="#FF3B5C" strokeWidth="3.5" strokeDasharray="8 6" />
        </svg>
      );

    case 'happy-birds':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`hb-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="100%" stopColor="#0C2A4D" />
            </linearGradient>
            <radialGradient id={`hb-bird-${uid}`} cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="55%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#hb-bg-${uid})`} />
          {/* Golden Sky Ring */}
          <circle cx="236" cy="90" r="38" stroke="#FACC15" strokeWidth="9" fill="none" />
          <circle cx="236" cy="90" r="38" stroke="#FEF9C3" strokeWidth="2" fill="none" />
          {/* Wind Trails */}
          <path d="M24 72H76M18 96H68" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" />
          {/* Expressive Flying Bird */}
          <ellipse cx="122" cy="92" rx="35" ry="26" fill={`url(#hb-bird-${uid})`} stroke="#FFFFFF" strokeWidth="3" />
          <path d="M96 90Q114 58 138 88Z" fill="#BAE6FD" stroke="#FFFFFF" strokeWidth="2" />
          <polygon points="154,87 180,94 154,103" fill="#FACC15" stroke="#92400E" strokeWidth="1.6" />
          <circle cx="137" cy="83" r="6" fill="#FFFFFF" />
          <circle cx="139" cy="83" r="3" fill="#090514" />
        </svg>
      );

    case 'rat-race':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`rr-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B230E" />
              <stop offset="100%" stopColor="#1F1206" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#rr-bg-${uid})`} />
          <path d="M26 60H294M26 120H294" stroke="#92400E" strokeWidth="3.5" strokeDasharray="10 8" />
          {/* Golden Swiss Cheese Wedge */}
          <polygon points="210,128 282,128 272,62" fill="#FACC15" stroke="#FEF08A" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="248" cy="108" r="6.5" fill="#D97706" />
          <circle cx="264" cy="116" r="4.5" fill="#D97706" />
          <circle cx="262" cy="92" r="4" fill="#D97706" />
          {/* Speedy Mouse */}
          <path d="M72 92Q44 82 32 98" stroke="#FB7185" strokeWidth="4.5" strokeLinecap="round" />
          <ellipse cx="104" cy="92" rx="32" ry="19" fill="#E2E8F0" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="120" cy="75" r="11" fill="#FB7185" stroke="#FFFFFF" strokeWidth="2.2" />
          <circle cx="128" cy="90" r="3.5" fill="#090514" />
          <circle cx="136" cy="94" r="3.5" fill="#FB7185" />
        </svg>
      );

    case 'math-quiz':
      return (
        <svg viewBox="0 0 320 180" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={`mq-bg-${uid}`} x1="0" y1="0" x2="0" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#064E3B" />
              <stop offset="100%" stopColor="#041D17" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill={`url(#mq-bg-${uid})`} />
          <rect x="38" y="24" width="244" height="132" rx="16" fill="#0F172A" stroke="#34D399" strokeWidth="3.5" />
          <text x="160" y="84" textAnchor="middle" fill="#FFFFFF" fontFamily="Outfit, sans-serif" fontWeight="900" fontSize="34">
            7 × 8 = ?
          </text>
          <rect x="58" y="104" width="58" height="34" rx="9" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="131" y="104" width="58" height="34" rx="9" fill="#22C55E" stroke="#FEF08A" strokeWidth="2.5" />
          <rect x="204" y="104" width="58" height="34" rx="9" fill="#2D8CFF" stroke="#FFFFFF" strokeWidth="2" />
          <text x="87" y="126" textAnchor="middle" fill="#FFFFFF" fontWeight="900" fontSize="15">54</text>
          <text x="160" y="126" textAnchor="middle" fill="#052E16" fontWeight="900" fontSize="16">56</text>
          <text x="233" y="126" textAnchor="middle" fill="#FFFFFF" fontWeight="900" fontSize="15">48</text>
        </svg>
      );
  }
};
