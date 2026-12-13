import React from 'react';

export type BackgroundVariant = 'splash' | 'main' | 'mode' | 'lobby' | 'dark' | 'light';

interface ArcadeBackgroundProps {
  intense?: boolean;
  variant?: BackgroundVariant;
}

const AMBIENT_MOTES = [
  { left: '8%', top: '14%', size: 6, color: '#FF3B5C', delay: '0s' },
  { left: '88%', top: '13%', size: 7, color: '#FACC15', delay: '1.1s' },
  { left: '16%', top: '58%', size: 5, color: '#22C55E', delay: '2.2s' },
  { left: '82%', top: '54%', size: 6, color: '#38BDF8', delay: '0.7s' },
  { left: '50%', top: '8%', size: 5, color: '#38BDF8', delay: '1.8s' },
  { left: '66%', top: '31%', size: 4, color: '#EC4899', delay: '2.9s' },
  { left: '34%', top: '26%', size: 5, color: '#FBBF24', delay: '1.4s' },
  { left: '72%', top: '76%', size: 6, color: '#A855F7', delay: '0.4s' },
  { left: '25%', top: '81%', size: 5, color: '#FB923C', delay: '2.5s' },
];

export const ArcadeBackground: React.FC<ArcadeBackgroundProps> = ({
  intense = false,
  variant = 'dark',
}) => {
  // 1. SPLASH: Deep Royal Violet/Indigo & Gold Prism Light Beams + Floating Crystal Sparks
  if (variant === 'splash') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden bg-[#100626]"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 98% 84% at 50% 42%, #6D28D9 0%, #3B1278 36%, #1D0B44 70%, #0C051F 100%)',
          }}
        />

        {/* Rotating Golden & Cyan Prism Rays */}
        <div
          className="animate-ray-spin absolute left-1/2 top-[44%] h-[155vmax] w-[155vmax] opacity-48 will-change-transform"
          style={{
            background:
              'repeating-conic-gradient(from 0deg, rgba(250,204,21,0.22) 0deg 8deg, transparent 8deg 20deg, rgba(56,189,248,0.22) 20deg 27deg, transparent 27deg 45deg)',
            maskImage: 'radial-gradient(circle, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.4) 46%, transparent 74%)',
            WebkitMaskImage:
              'radial-gradient(circle, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.4) 46%, transparent 74%)',
          }}
        />

        {/* Breathing Magenta & Gold Aurora Blooms */}
        <div
          className="animate-ambient-breathe absolute -top-24 left-1/4 h-[30rem] w-[30rem] rounded-full blur-2xl will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(236,72,153,0.36) 0%, rgba(168,85,247,0.2) 54%, transparent 76%)',
          }}
        />
        <div
          className="animate-ambient-breathe-alt absolute -bottom-28 right-1/4 h-[28rem] w-[28rem] rounded-full blur-2xl will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(250,204,21,0.32) 0%, rgba(56,189,248,0.18) 52%, transparent 76%)',
          }}
        />

        {/* Crisp Crystal Sparks */}
        {AMBIENT_MOTES.map((mote, index) => (
          <span
            key={index}
            className="animate-mote absolute rotate-45"
            style={{
              left: mote.left,
              top: mote.top,
              width: `${mote.size + 1}px`,
              height: `${mote.size + 1}px`,
              backgroundColor: index % 2 === 0 ? '#FEF08A' : '#BAE6FD',
              boxShadow: `0 0 14px ${mote.color}`,
              animationDelay: mote.delay,
            }}
          />
        ))}
      </div>
    );
  }

  // 2. MAIN MENU: Rich Crimson-Gold / Royal Magenta Spotlight Arena
  if (variant === 'main') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden bg-[#1E0616]"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 98% 76% at 50% 18%, #B45309 0%, #831843 36%, #3B0726 70%, #170412 100%)',
          }}
        />

        {/* Dual Sweeping Gold & Magenta Stadium Spotlight Cones */}
        <div
          className="animate-spotlight-left absolute -top-24 -left-16 h-[92vh] w-[54vw] origin-top will-change-transform"
          style={{
            background:
              'conic-gradient(from 164deg at 20% 0%, transparent 0deg, rgba(254,240,138,0.3) 13deg, rgba(255,255,255,0.14) 22deg, transparent 36deg)',
            maskImage: 'linear-gradient(to bottom, black 24%, transparent 94%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 24%, transparent 94%)',
          }}
        />
        <div
          className="animate-spotlight-right absolute -top-24 -right-16 h-[92vh] w-[54vw] origin-top will-change-transform"
          style={{
            background:
              'conic-gradient(from 156deg at 80% 0%, transparent 0deg, rgba(244,114,182,0.28) 13deg, rgba(253,224,71,0.14) 22deg, transparent 36deg)',
            maskImage: 'linear-gradient(to bottom, black 24%, transparent 94%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 24%, transparent 94%)',
          }}
        />

        {/* Radiant Gold & Ruby Center Stage Aura */}
        <div
          className="animate-ambient-breathe absolute left-1/2 top-[28%] h-[30rem] w-[30rem] -translate-x-1/2 rounded-full blur-2xl will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(251,191,36,0.32) 0%, rgba(236,72,153,0.2) 48%, transparent 74%)',
          }}
        />

        {/* Warm Gold & Rose Perspective Stadium Floor Grid */}
        <div className="absolute inset-x-0 bottom-0 h-[42vh] overflow-hidden opacity-42">
          <div
            className="animate-arcade-grid absolute -inset-x-24 -top-12 bottom-[-40%]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(253,224,71,0.32) 1px, transparent 1px), linear-gradient(to bottom, rgba(244,114,182,0.3) 1px, transparent 1px)',
              backgroundSize: '48px 48px',
              maskImage: 'linear-gradient(to bottom, transparent 0%, black 38%, black 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 38%, black 100%)',
            }}
          />
        </div>

        {/* Royal Gold Stadium Horizon Line */}
        <div
          className="absolute inset-x-0 bottom-[40vh] h-[2px] opacity-70"
          style={{
            background:
              'linear-gradient(90deg, transparent 4%, rgba(244,63,94,0.85) 24%, rgba(254,240,138,0.98) 50%, rgba(249,115,22,0.85) 76%, transparent 96%)',
            boxShadow: '0 0 22px rgba(250,204,21,0.58)',
          }}
        />

        {/* Shimmering Champagne & Ruby Sparks */}
        {AMBIENT_MOTES.slice(0, 7).map((mote, index) => (
          <span
            key={index}
            className="animate-mote absolute rounded-full"
            style={{
              left: mote.left,
              top: mote.top,
              width: `${mote.size}px`,
              height: `${mote.size}px`,
              backgroundColor: index % 2 === 0 ? '#FDE047' : '#FB7185',
              boxShadow: '0 0 14px rgba(251, 191, 36, 0.8)',
              animationDelay: mote.delay,
            }}
          />
        ))}
      </div>
    );
  }

  // 3. CHOOSE PLAY MODE & 4-CORNER DECK: Vibrant Emerald-Cyan / Electric-Violet Crystal Backdrop
  if (variant === 'mode') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden bg-[#071D22]"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 98% 80% at 50% 20%, #059669 0%, #0E7490 36%, #4C1D95 72%, #110827 100%)',
          }}
        />

        {/* Electric-Violet & Emerald-Cyan Crystal Blooms */}
        <div
          className="animate-ambient-breathe absolute -top-24 -left-24 h-[30rem] w-[30rem] rounded-full blur-2xl will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(34,211,238,0.34) 0%, rgba(16,185,129,0.2) 52%, transparent 74%)',
          }}
        />
        <div
          className="animate-ambient-breathe-alt absolute -top-20 -right-24 h-[30rem] w-[30rem] rounded-full blur-2xl will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(168,85,247,0.34) 0%, rgba(250,204,21,0.18) 52%, transparent 74%)',
          }}
        />
        <div
          className="animate-ambient-breathe-alt absolute -bottom-28 -left-20 h-[28rem] w-[28rem] rounded-full blur-2xl will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(255,59,92,0.26) 0%, rgba(236,72,153,0.16) 52%, transparent 74%)',
          }}
        />
        <div
          className="animate-ambient-breathe absolute -bottom-28 -right-20 h-[28rem] w-[28rem] rounded-full blur-2xl will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(56,189,248,0.3) 0%, rgba(139,92,246,0.2) 52%, transparent 74%)',
          }}
        />

        {/* Prismatic Crystal Facet Lattice */}
        <div
          className="absolute inset-0 opacity-[0.2]"
          style={{
            backgroundImage:
              'linear-gradient(30deg, rgba(103,232,249,0.38) 1px, transparent 1px), linear-gradient(150deg, rgba(192,132,252,0.32) 1px, transparent 1px)',
            backgroundSize: '54px 54px',
            maskImage: 'radial-gradient(ellipse 90% 84% at 50% 45%, black 25%, transparent 94%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 90% 84% at 50% 45%, black 25%, transparent 94%)',
          }}
        />

        {/* Floating Crystal Shards */}
        {AMBIENT_MOTES.map((mote, index) => (
          <span
            key={index}
            className="animate-mote absolute rotate-45 rounded-[2px]"
            style={{
              left: mote.left,
              top: mote.top,
              width: `${mote.size + 1}px`,
              height: `${mote.size + 1}px`,
              backgroundColor: mote.color,
              boxShadow: `0 0 12px ${mote.color}`,
              animationDelay: mote.delay,
            }}
          />
        ))}
      </div>
    );
  }

  // 4. GAME LOBBY: Rich, Luminous, Gradually Shifting Arcade Cosmos / Arena Gradient
  if (variant === 'lobby' || variant === 'light') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden bg-[#1D0930]"
      >
        {/* Luminous Jewel-Violet & Royal Magenta Base Stage */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 98% 76% at 50% 4%, #6B1D7A 0%, #3E125E 38%, #210B3B 72%, #120624 100%)',
          }}
        />

        {/* Rotating Soft Prismatic Arcade Halo */}
        <div
          className="animate-ray-spin absolute left-1/2 top-[26%] h-[145vmax] w-[145vmax] opacity-28 will-change-transform"
          style={{
            background:
              'repeating-conic-gradient(from 12deg, rgba(250,204,21,0.2) 0deg 10deg, transparent 10deg 26deg, rgba(45,212,191,0.18) 26deg 34deg, transparent 34deg 52deg)',
            maskImage: 'radial-gradient(circle, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.3) 48%, transparent 76%)',
            WebkitMaskImage:
              'radial-gradient(circle, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.3) 48%, transparent 76%)',
          }}
        />

        {/* Shift Phase A: Solar Amber-Gold & Electric Rose */}
        <div
          className="animate-color-shift absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 94% 74% at 18% 18%, rgba(251,191,36,0.38) 0%, rgba(244,63,94,0.28) 44%, transparent 78%)',
          }}
        />

        {/* Shift Phase B: Neon Turquoise-Emerald & Sapphire */}
        <div
          className="animate-color-shift-alt absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 94% 74% at 82% 22%, rgba(20,184,166,0.36) 0%, rgba(56,189,248,0.26) 46%, transparent 78%)',
          }}
        />

        {/* Gradual Compositor-Only Breathing Light Blooms */}
        <div
          className="animate-ambient-breathe absolute -top-28 -left-24 h-[30rem] w-[30rem] rounded-full blur-2xl will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(253,224,71,0.34) 0%, rgba(244,63,94,0.2) 52%, transparent 76%)',
          }}
        />
        <div
          className="animate-ambient-breathe-alt absolute top-1/4 -right-28 h-[32rem] w-[32rem] rounded-full blur-2xl will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(45,212,191,0.3) 0%, rgba(168,85,247,0.22) 52%, transparent 76%)',
          }}
        />
        <div
          className="animate-ambient-breathe absolute -bottom-36 left-1/3 h-[28rem] w-[28rem] rounded-full blur-2xl will-change-transform"
          style={{
            background:
              'radial-gradient(circle, rgba(236,72,153,0.3) 0%, rgba(249,115,22,0.18) 52%, transparent 76%)',
          }}
        />

        {/* Luminous Diagonal Showcase Lattice */}
        <div
          className="absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              'linear-gradient(125deg, rgba(254,240,138,0.32) 1px, transparent 1px), linear-gradient(35deg, rgba(103,232,249,0.24) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
            maskImage: 'radial-gradient(ellipse 90% 84% at 50% 42%, black 22%, transparent 94%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 90% 84% at 50% 42%, black 22%, transparent 94%)',
          }}
        />

        {/* Gradual Floating Jewel Particles */}
        {AMBIENT_MOTES.map((mote, index) => (
          <span
            key={index}
            className="animate-mote absolute rounded-full"
            style={{
              left: mote.left,
              top: mote.top,
              width: `${mote.size}px`,
              height: `${mote.size}px`,
              backgroundColor: mote.color,
              boxShadow: `0 0 14px ${mote.color}`,
              animationDelay: mote.delay,
            }}
          />
        ))}

        {/* Top Champagne-Gold Horizon Shimmer */}
        <div
          className="absolute inset-x-0 top-0 h-[1px] opacity-85"
          style={{
            background:
              'linear-gradient(90deg, transparent 4%, rgba(253,224,71,0.92) 50%, transparent 96%)',
          }}
        />
      </div>
    );
  }

  // 5. DARK FALLBACK (Active game backdrop)
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden bg-[#0B0B10]"
    >
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          background: intense
            ? 'radial-gradient(ellipse 84% 60% at 50% 24%, rgba(245,158,11,0.16) 0%, rgba(190,24,93,0.12) 44%, rgba(11,11,16,0.98) 84%)'
            : 'radial-gradient(ellipse 86% 62% at 50% 14%, rgba(251,146,60,0.1) 0%, rgba(168,85,247,0.08) 42%, rgba(11,11,16,0.99) 85%)',
        }}
      />
    </div>
  );
};
