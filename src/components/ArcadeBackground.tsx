import React from 'react';

interface ArcadeBackgroundProps {
  intense?: boolean;
  variant?: 'dark' | 'light';
}

const AMBIENT_MOTES = [
  { left: '11%', top: '18%', size: 6, color: '#FF3B5C', delay: '0s' },
  { left: '85%', top: '15%', size: 7, color: '#FACC15', delay: '1.1s' },
  { left: '20%', top: '64%', size: 5, color: '#22C55E', delay: '2.2s' },
  { left: '79%', top: '58%', size: 6, color: '#FB923C', delay: '0.7s' },
  { left: '50%', top: '10%', size: 5, color: '#38BDF8', delay: '1.8s' },
  { left: '66%', top: '34%', size: 4, color: '#EC4899', delay: '2.9s' },
];

export const ArcadeBackground: React.FC<ArcadeBackgroundProps> = ({
  intense = false,
  variant = 'dark',
}) => {
  if (variant === 'light') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden bg-[#F4F1EA]"
        style={{
          background:
            'linear-gradient(155deg, #F7F4ED 0%, #EFEAD8 52%, #EAE4D7 100%)',
        }}
      >
        {/* Soft warm sunlit gold, mint, and coral ambient glows */}
        <div
          className="absolute -top-28 -left-24 h-96 w-96 rounded-full opacity-35 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(251,146,60,0.42) 0%, transparent 72%)' }}
        />
        <div
          className="absolute top-1/4 -right-24 h-[26rem] w-[26rem] rounded-full opacity-35 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(45,212,191,0.34) 0%, transparent 72%)' }}
        />
        <div
          className="absolute -bottom-32 left-1/3 h-96 w-96 rounded-full opacity-30 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(250,204,21,0.42) 0%, transparent 72%)' }}
        />

        {/* Subtle geometric drafting grid on sand-mist floor */}
        <div
          className="absolute inset-0 opacity-35"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(20,24,36,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(20,24,36,0.045) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden bg-[#0B0B10]"
    >
      {/* Rich dark charcoal / obsidian backdrop with subtle warm amber & ruby gem depth */}
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          background: intense
            ? 'radial-gradient(ellipse 84% 60% at 50% 24%, rgba(245,158,11,0.16) 0%, rgba(190,24,93,0.12) 44%, rgba(11,11,16,0.98) 84%)'
            : 'radial-gradient(ellipse 86% 62% at 50% 14%, rgba(251,146,60,0.1) 0%, rgba(168,85,247,0.08) 42%, rgba(11,11,16,0.99) 85%)',
        }}
      />

      {/* Side gem-tone ambient blooms */}
      <div
        className="absolute -top-32 -left-32 h-96 w-96 rounded-full opacity-18 blur-3xl"
        style={{ background: 'radial-gradient(circle, #E11D48 0%, transparent 70%)' }}
      />
      <div
        className="absolute -bottom-36 -right-32 h-[28rem] w-[28rem] rounded-full opacity-20 blur-3xl"
        style={{ background: 'radial-gradient(circle, #D97706 0%, transparent 70%)' }}
      />
      <div
        className="absolute top-1/3 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full opacity-12 blur-3xl"
        style={{ background: 'radial-gradient(circle, #10B981 0%, transparent 70%)' }}
      />

      {/* Subtle floating jewel motes */}
      {AMBIENT_MOTES.map((mote, index) => (
        <span
          key={index}
          className="animate-mote absolute rounded-full blur-[1px]"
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

      {/* Subtle dark-gold & gunmetal perspective floor grid */}
      <div className="absolute inset-x-0 bottom-0 h-[42vh] overflow-hidden opacity-28">
        <div
          className="animate-arcade-grid absolute -inset-x-24 -top-12 bottom-[-40%]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(250,204,21,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(244,114,182,0.2) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
            maskImage: 'linear-gradient(to bottom, transparent 0%, black 38%, black 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 38%, black 100%)',
          }}
        />
      </div>

      {/* Warm champagne-gold horizon accent line */}
      <div
        className="absolute inset-x-0 bottom-[40vh] h-[2px] opacity-38"
        style={{
          background:
            'linear-gradient(90deg, transparent 4%, rgba(244,63,94,0.5) 25%, rgba(250,204,21,0.75) 50%, rgba(16,185,129,0.5) 75%, transparent 96%)',
          boxShadow: '0 0 16px rgba(250,204,21,0.4)',
        }}
      />
    </div>
  );
};
