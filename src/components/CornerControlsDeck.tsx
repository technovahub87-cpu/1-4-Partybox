import React, { useCallback, useEffect, useState } from 'react';
import { Bot, Hand, Keyboard, X } from 'lucide-react';
import { PLAYER_SLOTS, PlayerCount, PlayerSlot } from '../data/games';
import { soundEngine } from '../utils/sound';

interface CornerControlsDeckProps {
  selectedPlayers: PlayerCount;
  fullscreen?: boolean;
  onCloseFullscreen?: () => void;
}

// Corner visual grid order:
// Row 1: Top-Left (P3 Green), Top-Right (P4 Yellow)
// Row 2: Bottom-Left (P1 Red), Bottom-Right (P2 Blue)
const CORNER_ORDER: Array<1 | 2 | 3 | 4> = [3, 4, 1, 2];

function formatCompactKeys(slotId: 1 | 2 | 3 | 4, fallback: string): string {
  switch (slotId) {
    case 1:
      return 'WASD + Space';
    case 2:
      return 'Arrows + Enter';
    case 3:
      return 'IJKL + U';
    case 4:
      return 'TFGH + R';
    default:
      return fallback;
  }
}

export const CornerControlsDeck: React.FC<CornerControlsDeckProps> = ({
  selectedPlayers,
  fullscreen = false,
  onCloseFullscreen,
}) => {
  const [pressedIds, setPressedIds] = useState<Record<number, boolean>>({});
  const [tapCounts, setTapCounts] = useState<Record<number, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });

  const triggerCorner = useCallback(
    (slot: PlayerSlot, isActive: boolean) => {
      if (!isActive) return;
      setPressedIds((prev) => ({ ...prev, [slot.id]: true }));
      setTapCounts((prev) => ({ ...prev, [slot.id]: (prev[slot.id] ?? 0) + 1 }));
      soundEngine.playCornerPing(slot.id);
    },
    []
  );

  const releaseCorner = useCallback((slotId: number) => {
    setPressedIds((prev) => ({ ...prev, [slotId]: false }));
  }, []);

  // Simultaneous multi-player keyboard support alongside touch/mouse
  useEffect(() => {
    const activeSlots = PLAYER_SLOTS.slice(0, selectedPlayers);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const key = e.key.toLowerCase();
      const matched = activeSlots.find((slot) => slot.triggerKeys.includes(key));
      if (matched) {
        if (key === ' ' || key.startsWith('arrow')) {
          e.preventDefault();
        }
        triggerCorner(matched, true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const matched = activeSlots.find((slot) => slot.triggerKeys.includes(key));
      if (matched) {
        releaseCorner(matched.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [selectedPlayers, triggerCorner, releaseCorner]);

  const renderCornerPad = (slotId: 1 | 2 | 3 | 4, wideSoloSpan = false) => {
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isPlayerActive = slot.id <= selectedPlayers;
    const isAiOpponent = selectedPlayers === 1 && slot.id === 2;
    const isPressed = Boolean(pressedIds[slot.id]);

    const cornerTitle = isAiOpponent
      ? 'AI Opponent'
      : isPlayerActive
        ? `${slot.label} · ${slot.colorName}`
        : `${slot.label} · Standby`;

    const compactKeys = formatCompactKeys(slot.id, slot.desktopKeys);

    return (
      <div
        key={slot.id}
        className={`relative flex flex-col min-[520px]:flex-row items-center justify-between gap-2.5 sm:gap-4 overflow-hidden rounded-2xl border p-3 sm:p-4 transition-all duration-100 select-none ${
          wideSoloSpan ? 'col-span-2 !flex-row' : ''
        } ${fullscreen ? 'min-h-[150px] sm:min-h-[184px]' : 'min-h-[118px] sm:min-h-[126px]'} ${
          isPlayerActive ? '' : 'opacity-65'
        }`}
        style={{
          borderColor: isPressed
            ? slot.hex
            : isPlayerActive
              ? `${slot.hex}75`
              : 'rgba(255,255,255,0.16)',
          background: isPlayerActive
            ? `linear-gradient(150deg, ${slot.hex}2A 0%, rgba(19, 25, 48, 0.94) 55%, rgba(10, 12, 26, 0.98) 100%)`
            : 'linear-gradient(150deg, rgba(18, 22, 38, 0.88) 0%, rgba(10, 12, 24, 0.96) 100%)',
          boxShadow: isPressed
            ? `0 0 34px ${slot.glowRgba}, inset 0 1px 0 rgba(255,255,255,0.4), inset 0 0 22px ${slot.glowRgba}`
            : 'inset 0 1px 0 rgba(255,255,255,0.24), 0 10px 24px rgba(0, 0, 0, 0.56)',
        }}
      >
        {/* Top Crystal Highlight Rim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-0 h-[1px]"
          style={{
            background: `linear-gradient(90deg, transparent, ${slot.hex}CC, transparent)`,
          }}
        />

        <div className={`min-w-0 w-full min-[520px]:flex-1 ${wideSoloSpan ? 'flex-1 text-left' : 'text-center min-[520px]:text-left'}`}>
          <div className="font-display text-xs sm:text-base font-extrabold leading-tight text-white whitespace-nowrap">
            {cornerTitle}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-slate-300/90 whitespace-nowrap">
            {wideSoloSpan ? 'Comfort Solo Pad' : slot.touchZone}
          </div>

          <div className={`mt-2 flex items-center ${wideSoloSpan ? 'justify-start' : 'justify-center min-[520px]:justify-start'}`}>
            {isPlayerActive ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/35 px-2 py-1 font-mono text-[10px] sm:text-xs font-bold text-sky-100 whitespace-nowrap">
                <Keyboard className="h-3.5 w-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                <span>{compactKeys}</span>
              </span>
            ) : (
              <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                {isAiOpponent ? 'Controlled by CPU' : '3P or 4P mode'}
              </span>
            )}
          </div>
        </div>

        {/* Glowing Round Metallic Corner Touch Button */}
        <button
          type="button"
          disabled={!isPlayerActive}
          onPointerDown={(e) => {
            e.preventDefault();
            triggerCorner(slot, isPlayerActive);
          }}
          onPointerUp={() => releaseCorner(slot.id)}
          onPointerLeave={() => releaseCorner(slot.id)}
          onPointerCancel={() => releaseCorner(slot.id)}
          aria-label={`${slot.label} ${slot.colorName} ${slot.touchZone} round touch button`}
          style={{
            ...(isAiOpponent ? { background: 'var(--p2-grad)' } : {}),
            ...(isPressed
              ? {
                  borderColor: '#FFFFFF',
                  boxShadow: `0 0 36px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.8)`,
                }
              : {}),
            color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
            touchAction: 'none',
          }}
          className={`corner-pad-round p${slot.id} flex shrink-0 flex-col items-center justify-center font-display font-extrabold transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${
            fullscreen
              ? 'h-[88px] w-[88px] sm:h-[120px] sm:w-[120px] text-base'
              : 'h-[76px] w-[76px] sm:h-[104px] sm:w-[104px] text-sm sm:text-base'
          } ${isPlayerActive ? 'cursor-pointer active:scale-90 opacity-100' : 'cursor-default opacity-55'}`}
        >
          {isAiOpponent ? (
            <Bot className="h-7 w-7 text-white" aria-hidden="true" />
          ) : (
            <>
              <span className="leading-none">{slot.label}</span>
              <span className="mt-1 text-[10px] sm:text-xs font-bold opacity-95 flex items-center gap-1 tabular-nums whitespace-nowrap">
                <Hand className="h-3 w-3" aria-hidden="true" />
                {!isPlayerActive
                  ? '3P/4P'
                  : isPressed
                    ? 'GO!'
                    : tapCounts[slot.id] > 0
                      ? `${tapCounts[slot.id]}x`
                      : 'TAP'}
              </span>
            </>
          )}
        </button>
      </div>
    );
  };

  // In 1-Player mode, make P1 span the comfortable bottom deck while Top-Left/Top-Right show AI/slots
  const renderGrid = () => {
    if (selectedPlayers === 1) {
      return (
        <div className="grid grid-cols-2 gap-3">
          {renderCornerPad(3)}
          {renderCornerPad(2)}
          {renderCornerPad(1, true)}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
        {CORNER_ORDER.map((id) => renderCornerPad(id))}
      </div>
    );
  };

  if (fullscreen) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="4-Corner Multi-Touch and Keyboard Test Arena"
        className="fixed inset-0 z-50 flex flex-col justify-between bg-[#08121E]/96 p-3 sm:p-6 backdrop-blur-md"
      >
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
          <div>
            <h2 className="title-crystal-chrome font-display text-lg sm:text-2xl font-black">
              4-Corner Touch &amp; Keyboard Arena
            </h2>
            <p className="text-xs sm:text-sm text-slate-200/85">
              Tap your corner on touch devices or press your assigned keyboard keys simultaneously.
            </p>
          </div>
          {onCloseFullscreen && (
            <button
              type="button"
              onClick={onCloseFullscreen}
              aria-label="Close corner test arena"
              className="btn-crystal-glass inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white hover:border-amber-400 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Close</span>
            </button>
          )}
        </div>

        <div className="mx-auto my-auto w-full max-w-5xl py-4">
          {renderGrid()}
        </div>

        <div className="mx-auto flex w-full max-w-5xl items-center justify-center text-xs text-slate-300/85">
          <span>
            Supports simultaneous multi-touch corners + desktop keyboard keys ({selectedPlayers === 1 ? '1P vs AI' : `${selectedPlayers}P Local`})
          </span>
        </div>
      </div>
    );
  }

  return renderGrid();
};
