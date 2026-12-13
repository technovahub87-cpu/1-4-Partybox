import React, { useEffect, useState } from 'react';
import { PartyBoxLogo } from './PartyBoxLogo';
import { soundEngine } from '../utils/sound';

interface SplashScreenProps {
  onComplete: () => void;
}

const DURATION_MS = 3000;

const STAGE_LABELS = [
  { at: 0, text: 'Igniting crystal core' },
  { at: 32, text: 'Calibrating 4-corner touch pads' },
  { at: 68, text: 'Tuning Web Audio arcade synth' },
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

        {/* Sleek Crystal-Metallic Progress Bar */}
        <div className="mt-10 w-full max-w-sm">
          <div className="mb-2.5 flex items-center justify-between text-xs sm:text-sm font-semibold text-sky-100/90">
            <span>{activeStage}</span>
            <span className="font-mono tabular-nums text-amber-300">
              {Math.round(progress)}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
            aria-label="Loading Party Box 1-4"
            className="relative h-4 w-full overflow-hidden rounded-full border border-sky-300/35 bg-[#0A0D1E]/95 p-0.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.75),0_0_26px_rgba(56,189,248,0.22)]"
          >
            <div
              className="relative h-full overflow-hidden rounded-full transition-[width] duration-75 ease-linear"
              style={{
                width: `${progress}%`,
                background:
                  'linear-gradient(90deg, #FF3B5C 0%, #38BDF8 38%, #22C55E 70%, #FACC15 100%)',
                boxShadow: '0 0 16px rgba(56, 189, 248, 0.72)',
              }}
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[45%] bg-gradient-to-b from-white/55 to-transparent"
              />
            </div>
          </div>

          <div className="mt-7 flex justify-center">
            <button
              type="button"
              onClick={handleSkip}
              className="btn-crystal-glass min-h-[44px] rounded-xl px-6 py-2.5 text-xs sm:text-sm font-bold text-sky-100 transition-all duration-150 hover:border-amber-300/65 hover:text-white active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Tap to continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
