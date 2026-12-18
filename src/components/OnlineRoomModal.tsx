import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  Globe,
  LogOut,
  Plus,
  RefreshCw,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { PLAYER_SLOTS, PlayerCount } from '../data/games';
import {
  multiplayerService,
  normalizeRoomCode,
  useOnlineRoomState,
} from '../services/multiplayer';
import { soundEngine } from '../utils/sound';

interface OnlineRoomModalProps {
  onClose: () => void;
  onEnterOnlineLobby: (playerCount: PlayerCount) => void;
}

type ModalTab = 'create' | 'join';

export const OnlineRoomModal: React.FC<OnlineRoomModalProps> = ({
  onClose,
  onEnterOnlineLobby,
}) => {
  const room = useOnlineRoomState();
  const [tab, setTab] = useState<ModalTab>(() =>
    room.active && !room.isHost ? 'join' : 'create'
  );
  const [joinCodeInput, setJoinCodeInput] = useState<string>(
    room.active && !room.isHost ? room.roomCode : ''
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Auto-create a room when opening on the Create tab if not already active
  useEffect(() => {
    if (tab === 'create' && !room.active && room.status !== 'connecting') {
      void multiplayerService.createRoom(4);
    }
  }, [tab, room.active, room.status]);

  // Lock background page scroll while modal is open and close on Escape
  useEffect(() => {
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const handleSwitchTab = (nextTab: ModalTab) => {
    soundEngine.playClick();
    setLocalError(null);
    setTab(nextTab);
    if (nextTab === 'create' && (!room.active || !room.isHost)) {
      void multiplayerService.createRoom(4);
    }
  };

  const handleCopyCode = async () => {
    if (!room.roomCode) return;
    soundEngine.playClick();
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleCreateFreshRoom = () => {
    soundEngine.playClick();
    setCopied(false);
    void multiplayerService.createRoom(room.maxPlayers);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim();
    if (!cleaned) {
      setLocalError('Please enter a room code to join (e.g. PB-742).');
      soundEngine.playLocked();
      return;
    }
    const normalized = normalizeRoomCode(cleaned);
    if (normalized.length < 4) {
      setLocalError('Room code looks too short. Example: PB-742.');
      soundEngine.playLocked();
      return;
    }

    setLocalError(null);
    soundEngine.playClick();
    const joined = await multiplayerService.joinRoom(normalized);
    if (joined.active) {
      soundEngine.playSelectPlayer(joined.localSlotId);
    } else if (joined.errorMessage) {
      soundEngine.playLocked();
    }
  };

  const handleStartMatch = () => {
    const connectedPlayers = multiplayerService.getState().players.filter((player) => player.connected).length;
    if (!room.active || connectedPlayers < 2) {
      setLocalError('At least two players must be connected before starting an online match.');
      soundEngine.playLocked();
      return;
    }
    soundEngine.playStartGame();
    multiplayerService.startOnlineLobby();
    onEnterOnlineLobby(multiplayerService.getEffectivePlayerCount());
  };

  const handleLeaveRoom = () => {
    soundEngine.playBack();
    setLocalError(null);
    setJoinCodeInput('');
    multiplayerService.leaveRoom();
  };

  const visibleError = localError || room.errorMessage;
  const connectedCount = room.players.filter((p) => p.connected).length;
  const canAddPreviewPeer =
    room.active &&
    room.isHost &&
    room.transport === 'loopback' &&
    connectedCount < room.maxPlayers;

  const renderSlotList = () => (
    <div className="mt-4 grid grid-cols-2 gap-2.5">
      {room.players.map((player) => {
        const slotMeta = PLAYER_SLOTS.find((s) => s.id === player.slotId)!;
        const statusLabel = player.isHost
          ? 'Host Ready'
          : player.connected
            ? player.isLocal
              ? 'Joined · You'
              : 'Joined'
            : 'Waiting...';

        return (
          <div
            key={player.slotId}
            style={{
              borderColor: player.connected ? `${slotMeta.hex}88` : 'rgba(255,255,255,0.14)',
              background: player.connected
                ? `linear-gradient(155deg, ${slotMeta.hex}24 0%, rgba(16, 20, 42, 0.94) 100%)`
                : 'rgba(13, 17, 36, 0.72)',
            }}
            className="flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-colors"
          >
            <span
              className={`player-badge-round p${player.slotId} flex h-9 w-9 shrink-0 items-center justify-center font-display text-xs font-extrabold ${
                player.connected ? '' : 'opacity-40 grayscale'
              }`}
              style={{
                color: player.slotId === 4 ? '#422006' : player.slotId === 3 ? '#052E16' : '#FFFFFF',
              }}
            >
              {slotMeta.label}
            </span>

            <div className="min-w-0 flex-1">
              <div className="truncate text-xs sm:text-sm font-extrabold text-white">
                {player.connected ? player.name : `${slotMeta.label} Slot`}
              </div>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold">
                {player.connected ? (
                  <>
                    <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                    <span className="truncate text-emerald-200">{statusLabel}</span>
                  </>
                ) : (
                  <>
                    <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="truncate text-slate-400">{statusLabel}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="online-room-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{ position: 'fixed', inset: 0, zIndex: 50 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060914]/80 p-3 sm:p-4 backdrop-blur-md"
    >
      <div className="glass-crystal-panel animate-screen-enter arcade-scroll relative max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-2xl p-4 sm:p-6 text-slate-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-400/45 bg-gradient-to-br from-cyan-400/25 to-indigo-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]">
              <Globe className="h-5 w-5 text-cyan-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="online-room-modal-title"
                className="title-crystal-chrome font-display text-lg sm:text-xl font-extrabold leading-tight"
              >
                Online Multiplayer Room
              </h2>
              <p className="mt-0.5 text-[11px] sm:text-xs text-slate-300 leading-snug">
                {multiplayerService.isLiveServerConfigured()
                  ? 'Live room server connected · Sync across devices'
                  : 'Instant room preview · Open a second tab or test locally'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close online room dialog"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-300 transition-colors hover:border-amber-400/60 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-300 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Segmented Tabs: Create Room / Join Room */}
        <div
          role="tablist"
          aria-label="Online room action"
          className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl border border-white/15 bg-[#0A0E1F]/90 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'create'}
            onClick={() => handleSwitchTab('create')}
            className={`min-h-[42px] rounded-lg px-3 py-2 font-display text-sm font-extrabold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'create'
                ? 'bg-gradient-to-b from-cyan-400 to-sky-500 text-slate-950 shadow-[0_4px_14px_rgba(56,189,248,0.35)]'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            Create Room
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'join'}
            onClick={() => handleSwitchTab('join')}
            className={`min-h-[42px] rounded-lg px-3 py-2 font-display text-sm font-extrabold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'join'
                ? 'bg-gradient-to-b from-cyan-400 to-sky-500 text-slate-950 shadow-[0_4px_14px_rgba(56,189,248,0.35)]'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            Join Room
          </button>
        </div>

        {/* Create Room View */}
        {tab === 'create' && (
          <div className="mt-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-300/30 bg-[#0B1126]/90 px-4 py-3.5">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  Room Code
                </div>
                <div className="mt-0.5 font-mono text-2xl sm:text-3xl font-extrabold tracking-widest text-white tabular-nums">
                  {room.active && room.isHost ? room.roomCode : '-----'}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  disabled={!room.active || !room.roomCode}
                  className="btn-crystal-glass inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-100 transition-colors hover:border-cyan-300/70 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                      <span className="text-emerald-200">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                      <span>Copy Code</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleCreateFreshRoom}
                  aria-label="Generate new room code"
                  title="Generate new room code"
                  className="btn-crystal-glass inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl px-2.5 py-2 text-slate-200 transition-colors hover:border-cyan-300/70 hover:text-white cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4 text-sky-300" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Room Capacity Selector */}
            <div className="mt-3.5 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-300">Room Size</span>
              <div className="flex items-center gap-1.5">
                {([2, 3, 4] as const).map((count) => {
                  const active = room.maxPlayers === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        multiplayerService.setRoomMaxPlayers(count);
                      }}
                      className={`min-h-[36px] rounded-lg border px-3 py-1 font-mono text-xs font-extrabold tabular-nums transition-colors cursor-pointer ${
                        active
                          ? 'border-cyan-300 bg-cyan-400/20 text-cyan-100'
                          : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35'
                      }`}
                    >
                      {count}P
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Connected Player Slots */}
            {renderSlotList()}

            {visibleError && (
              <p role="alert" className="mt-3 text-xs font-semibold text-rose-300">
                {visibleError}
              </p>
            )}

            {/* Host Actions */}
            <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              {canAddPreviewPeer && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSelectPlayer((connectedCount + 1) as PlayerCount);
                    multiplayerService.addLoopbackPreviewPlayer();
                  }}
                  className="btn-crystal-glass inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold text-cyan-100 transition-colors hover:border-cyan-300/70 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserPlus className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                  <span>Add Test Peer</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleStartMatch}
                disabled={!room.active || connectedCount < 2}
                className="btn-play-metallic inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-display text-sm sm:text-base whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{connectedCount < 2 ? 'Waiting for a second player' : 'Start Online Match'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Join Room View */}
        {tab === 'join' && (
          <div className="mt-5">
            <form onSubmit={handleJoinSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => {
                  setLocalError(null);
                  setJoinCodeInput(e.target.value.toUpperCase());
                }}
                placeholder="PB-742"
                maxLength={7}
                aria-label="Enter room code"
                className="min-h-[48px] flex-1 rounded-xl border border-white/25 bg-[#090D1F] px-4 py-2 font-mono text-lg font-extrabold tracking-widest text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none tabular-nums"
              />
              <button
                type="submit"
                disabled={room.status === 'connecting'}
                className="btn-play-metallic inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-display text-sm sm:text-base whitespace-nowrap shrink-0 disabled:opacity-70 cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{room.status === 'connecting' ? 'Connecting...' : 'Join Room'}</span>
              </button>
            </form>

            {/* Live Status Line */}
            {room.status === 'connecting' && (
              <p role="status" className="mt-3 text-xs sm:text-sm font-semibold text-cyan-300">
                Connecting to room {normalizeRoomCode(joinCodeInput)}...
              </p>
            )}

            {visibleError && (
              <p role="alert" className="mt-3 text-xs sm:text-sm font-semibold text-rose-300">
                {visibleError}
              </p>
            )}

            {room.active && !room.isHost && (
              <div className="mt-4">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/35 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-emerald-200">
                  <span>
                    Joined Room <span className="font-mono">{room.roomCode}</span> · Assigned{' '}
                    <span className="font-mono">P{room.localSlotId}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleLeaveRoom}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-200 hover:border-rose-400/60 hover:text-rose-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Leave</span>
                  </button>
                </div>

                {renderSlotList()}

                <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-300">
                    Waiting for host to launch, or enter lobby preview now.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playStartGame();
                      onEnterOnlineLobby(multiplayerService.getEffectivePlayerCount());
                    }}
                    className="btn-play-metallic inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-5 py-2 font-display text-sm whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Enter Game Lobby</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return modalContent;
  }

  return createPortal(modalContent, document.body);
};
