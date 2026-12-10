import React, { useEffect, useState } from 'react';
import { PartyBoxLogo } from './PartyBoxLogo';
import { soundEngine } from '../utils/sound';

interface SplashScreenProps {
  onComplete: () => void;
}

const DURATION_MS = 3000;

const STAGE_LABELS = [
  { at: 0, text: 'Powering up arcade core' },
  { at: 32, text: 'Preparing 4-player controllers' },
  { at: 68, text: 'Initializing Web Audio synth' },
  { at: 92, text: 'Party Box 1-4 ready' },
];

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [progress, setProgress] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, (elapsed / DURATION_MS) * 100);
      setProgress(pct);

      if (elapsed < DURATION_MS) {
        rafId = requestAnimationFrame(tick);
      } else {
        setFadingOut(true);
        const timer = window.setTimeout(() => {
          onComplete();
        }, 320);
        return () => window.clearTimeout(timer);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [onComplete]);

  const handleSkip = () => {
    if (fadingOut) return;
    soundEngine.playBootChime();
    setProgress(100);
    setFadingOut(true);
    window.setTimeout(onComplete, 220);
  };

  const activeStage =
    [...STAGE_LABELS].reverse().find((s) => progress >= s.at)?.text ?? STAGE_LABELS[0].text;

  return (
    <div
      className={`relative z-10 flex min-h-[100dvh] w-full flex-col items-center justify-center px-6 py-8 transition-opacity duration-300 ${
        fadingOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="flex w-full max-w-md flex-col items-center">
        <div className="animate-float-slow">
          <PartyBoxLogo size="xl" showWordmark />
        </div>

        {/* Loading Progress Bar */}
        <div className="mt-10 w-full max-w-sm">
          <div className="mb-2.5 flex items-center justify-between text-xs sm:text-sm font-medium text-slate-300">
            <span>{activeStage}</span>
            <span className="font-mono tabular-nums text-sky-300">
              {Math.round(progress)}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
            aria-label="Loading Party Box 1-4"
            className="relative h-3.5 w-full overflow-hidden rounded-full border border-amber-300/30 bg-[#171721] p-0.5 shadow-[0_0_24px_rgba(250,204,21,0.18)]"
          >
            <div
              className="h-full rounded-full transition-[width] duration-75 ease-linear"
              style={{
                width: `${progress}%`,
                background:
                  'linear-gradient(90deg, #FF3B5C 0%, #2D8CFF 40%, #22C55E 72%, #FACC15 100%)',
                boxShadow: '0 0 14px rgba(56, 189, 248, 0.7)',
              }}
            />
          </div>

          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={handleSkip}
              className="min-h-[44px] rounded-xl px-5 py-2.5 text-xs font-semibold text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Tap to continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
