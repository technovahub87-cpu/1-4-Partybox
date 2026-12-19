import { useEffect, useState } from 'react';
import { GameId, PLAYER_SLOTS, PlayerCount } from '../data/games';
import type { MatchResult } from '../components/games/types';

export type OnlineTransportMode = 'websocket' | 'loopback';

export type OnlineRoomStatus =
  | 'idle'
  | 'connecting'
  | 'in_room'
  | 'in_lobby'
  | 'playing'
  | 'error';

export interface RoomPlayerSlot {
  slotId: 1 | 2 | 3 | 4;
  name: string;
  isHost: boolean;
  isLocal: boolean;
  connected: boolean;
  ready: boolean;
}

export interface OnlineRoomState {
  active: boolean;
  roomCode: string;
  status: OnlineRoomStatus;
  transport: OnlineTransportMode;
  isHost: boolean;
  localSlotId: 1 | 2 | 3 | 4;
  maxPlayers: 2 | 3 | 4;
  players: RoomPlayerSlot[];
  selectedGameId: GameId | null;
  statusText: string;
  errorMessage: string | null;
}

export interface PlayerInputPayload {
  slotId: 1 | 2 | 3 | 4;
  kind: 'key' | 'pad';
  phase: 'down' | 'move' | 'up';
  key?: string;
  aimX?: number;
  aimY?: number;
  seq?: number;
}

export type MultiplayerInboundEvent =
  | { type: 'room:start_lobby'; roomCode: string }
  | { type: 'game:launch'; roomCode: string; gameId: GameId }
  | { type: 'game:exit_lobby'; roomCode: string }
  | { type: 'game:rematch'; roomCode: string; gameId: GameId }
  | { type: 'match:complete'; roomCode: string; matchId: string; seq: number; result: MatchResult }
  | { type: 'player:input'; roomCode: string; payload: PlayerInputPayload };

interface LoopbackRoomRecord {
  roomCode: string;
  maxPlayers: 2 | 3 | 4;
  status: 'in_room' | 'in_lobby' | 'playing';
  selectedGameId: GameId | null;
  connectedSlots: Array<{
    slotId: 1 | 2 | 3 | 4;
    name: string;
    isHost: boolean;
    peerId: string;
    ready: boolean;
  }>;
  updatedAt: number;
}

type BroadcastPacket =
  | {
      channelType: 'room:sync';
      senderId: string;
      room: LoopbackRoomRecord;
    }
  | {
      channelType: 'room:join_request';
      senderId: string;
      roomCode: string;
      playerName: string;
    }
  | {
      channelType: 'room:leave';
      senderId: string;
      roomCode: string;
      slotId: 1 | 2 | 3 | 4;
    }
  | {
      channelType: 'room:start_lobby';
      senderId: string;
      roomCode: string;
    }
  | {
      channelType: 'game:launch';
      senderId: string;
      roomCode: string;
      gameId: GameId;
    }
  | {
      channelType: 'game:exit_lobby';
      senderId: string;
      roomCode: string;
    }
  | {
      channelType: 'game:rematch';
      senderId: string;
      roomCode: string;
      gameId: GameId;
    }
  | {
      channelType: 'match:complete';
      senderId: string;
      roomCode: string;
      matchId: string;
      seq: number;
      result: MatchResult;
    }
  | {
      channelType: 'player:input';
      senderId: string;
      roomCode: string;
      payload: PlayerInputPayload;
    };

const BROADCAST_CHANNEL_NAME = 'partybox-online-rooms-v1';
const LOOPBACK_STORAGE_KEY = 'partybox_loopback_rooms_v1';
const ROOM_TTL_MS = 1000 * 60 * 30; // 30 min expiry for stale local loopback rooms
const WS_CONNECT_TIMEOUT_MS = 5000;

const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const REMOTE_DISPATCHED_EVENTS = new WeakSet<Event>();

export function isRemoteDispatchedEvent(event: Event): boolean {
  return REMOTE_DISPATCHED_EVENTS.has(event);
}

export function normalizeRoomCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('PB') && cleaned.length >= 3) {
    const suffix = cleaned.slice(2, 5);
    return suffix ? `PB-${suffix}` : 'PB';
  }
  if (cleaned.length <= 3) {
    return `PB-${cleaned}`;
  }
  return `${cleaned.slice(0, 2)}-${cleaned.slice(2, 5)}`;
}

export function generateRoomCode(): string {
  let suffix = '';
  for (let i = 0; i < 3; i++) {
    suffix += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return `PB-${suffix}`;
}

function createInitialSlots(
  maxPlayers: 2 | 3 | 4,
  localSlotId: 1 | 2 | 3 | 4,
  connectedList: Array<{ slotId: 1 | 2 | 3 | 4; name: string; isHost: boolean; ready: boolean }>
): RoomPlayerSlot[] {
  return ([1, 2, 3, 4] as const).slice(0, maxPlayers).map((slotId) => {
    const found = connectedList.find((c) => c.slotId === slotId);
    const meta = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    if (found) {
      return {
        slotId,
        name: found.name,
        isHost: found.isHost,
        isLocal: slotId === localSlotId,
        connected: true,
        ready: found.ready,
      };
    }
    return {
      slotId,
      name: `${meta.label} (${meta.colorName})`,
      isHost: false,
      isLocal: false,
      connected: false,
      ready: false,
    };
  });
}

const INITIAL_STATE: OnlineRoomState = {
  active: false,
  roomCode: '',
  status: 'idle',
  transport: 'loopback',
  isHost: false,
  localSlotId: 1,
  maxPlayers: 4,
  players: createInitialSlots(4, 1, []),
  selectedGameId: null,
  statusText: '',
  errorMessage: null,
};

function readLoopbackRooms(): Record<string, LoopbackRoomRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOOPBACK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, LoopbackRoomRecord>;
    const now = Date.now();
    const fresh: Record<string, LoopbackRoomRecord> = {};
    for (const [code, rec] of Object.entries(parsed)) {
      if (rec && now - rec.updatedAt < ROOM_TTL_MS) {
        fresh[code] = rec;
      }
    }
    return fresh;
  } catch {
    return {};
  }
}

function writeLoopbackRooms(rooms: Record<string, LoopbackRoomRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOOPBACK_STORAGE_KEY, JSON.stringify(rooms));
  } catch {
    // Ignore storage quota errors
  }
}

function getSlotPrimaryKey(slotId: 1 | 2 | 3 | 4): string {
  switch (slotId) {
    case 1:
      return ' ';
    case 2:
      return 'Enter';
    case 3:
      return 'u';
    case 4:
      return 'r';
  }
}

function getSlotDirectionalKey(
  slotId: 1 | 2 | 3 | 4,
  aimX: number,
  aimY: number
): string | null {
  if (Math.hypot(aimX, aimY) < 0.28) return null;
  const horiz = Math.abs(aimX) >= Math.abs(aimY);
  if (slotId === 1) {
    if (horiz) return aimX < 0 ? 'a' : 'd';
    return aimY < 0 ? 'w' : 's';
  }
  if (slotId === 2) {
    if (horiz) return aimX < 0 ? 'ArrowLeft' : 'ArrowRight';
    return aimY < 0 ? 'ArrowUp' : 'ArrowDown';
  }
  if (slotId === 3) {
    if (horiz) return aimX < 0 ? 'j' : 'l';
    return aimY < 0 ? 'i' : 'k';
  }
  if (horiz) return aimX < 0 ? 'f' : 'h';
  return aimY < 0 ? 't' : 'g';
}

function matchKeyToSlot(key: string): 1 | 2 | 3 | 4 | null {
  const lower = key.toLowerCase();
  const matched = PLAYER_SLOTS.find((slot) => slot.triggerKeys.includes(lower));
  return matched ? matched.id : null;
}

class MultiplayerService {
  private peerId = `pb_${Math.random().toString(36).slice(2, 10)}`;
  private state: OnlineRoomState = { ...INITIAL_STATE };
  private stateListeners = new Set<(state: OnlineRoomState) => void>();
  private eventListeners = new Set<(event: MultiplayerInboundEvent) => void>();
  private ws: WebSocket | null = null;
  private wsConnectTimer: number | null = null;
  private channel: BroadcastChannel | null = null;
  private inputSeq = 0;
  private matchCompletionSeq = 0;
  private receivedMatchCompletionSeqByRoom = new Map<string, number>();
  private receivedMatchCompletionIdsByRoom = new Map<string, Set<string>>();
  private activeRemoteAimKey: Record<number, string | null> = {};
  private activeRemotePadIds: Record<number, boolean> = {};

  constructor() {
    this.initBroadcastChannel();
  }

  private getConfiguredWsUrl(): string {
    const raw = (import.meta.env?.VITE_MULTIPLAYER_WS_URL ?? '') as string;
    return typeof raw === 'string' ? raw.trim() : '';
  }

  public isLiveServerConfigured(): boolean {
    return this.getConfiguredWsUrl().length > 0;
  }

  private initBroadcastChannel(): void {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    try {
      this.channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      this.channel.onmessage = (msg: MessageEvent<BroadcastPacket>) => {
        const packet = msg.data;
        if (!packet || packet.senderId === this.peerId) return;
        this.handleBroadcastPacket(packet);
      };
    } catch {
      this.channel = null;
    }
  }

  private postBroadcast(packet: BroadcastPacket): void {
    if (!this.channel) return;
    try {
      this.channel.postMessage(packet);
    } catch {
      // Ignore closed channel errors
    }
  }

  private emitState(next: OnlineRoomState): void {
    this.state = next;
    this.stateListeners.forEach((fn) => fn(next));
  }

  private emitInboundEvent(event: MultiplayerInboundEvent): void {
    this.eventListeners.forEach((fn) => fn(event));
  }

  public getState(): OnlineRoomState {
    return this.state;
  }

  public subscribe(listener: (state: OnlineRoomState) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.state);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public subscribeEvents(listener: (event: MultiplayerInboundEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  public getEffectivePlayerCount(): PlayerCount {
    if (!this.state.active) return 2;
    const connected = this.state.players.filter((p) => p.connected).length;
    const count = Math.max(2, Math.min(this.state.maxPlayers, Math.max(connected, 2)));
    return count as PlayerCount;
  }

  private cleanupSocket(): void {
    if (this.wsConnectTimer !== null) {
      window.clearTimeout(this.wsConnectTimer);
      this.wsConnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }

  public async createRoom(maxPlayers: 2 | 3 | 4 = 4): Promise<OnlineRoomState> {
    this.leaveRoom(true);
    const wsUrl = this.getConfiguredWsUrl();

    if (wsUrl) {
      return this.createRoomViaWebSocket(wsUrl, maxPlayers);
    }

    // Smart local/cross-tab loopback room creation
    const roomCode = generateRoomCode();
    const record: LoopbackRoomRecord = {
      roomCode,
      maxPlayers,
      status: 'in_room',
      selectedGameId: null,
      connectedSlots: [
        {
          slotId: 1,
          name: 'Host (You)',
          isHost: true,
          peerId: this.peerId,
          ready: true,
        },
      ],
      updatedAt: Date.now(),
    };

    const rooms = readLoopbackRooms();
    rooms[roomCode] = record;
    writeLoopbackRooms(rooms);

    this.postBroadcast({
      channelType: 'room:sync',
      senderId: this.peerId,
      room: record,
    });

    const nextState: OnlineRoomState = {
      active: true,
      roomCode,
      status: 'in_room',
      transport: 'loopback',
      isHost: true,
      localSlotId: 1,
      maxPlayers,
      players: createInitialSlots(maxPlayers, 1, record.connectedSlots),
      selectedGameId: null,
      statusText: 'Room ready · Share code or start preview match',
      errorMessage: null,
    };
    this.emitState(nextState);
    return nextState;
  }

  public async joinRoom(rawCode: string): Promise<OnlineRoomState> {
    const normalized = normalizeRoomCode(rawCode);
    if (!normalized || normalized.length < 4) {
      const errState: OnlineRoomState = {
        ...INITIAL_STATE,
        status: 'error',
        errorMessage: 'Please enter a valid room code (e.g. PB-742).',
        statusText: 'Invalid room code',
      };
      this.emitState(errState);
      return errState;
    }

    this.leaveRoom(true);
    const wsUrl = this.getConfiguredWsUrl();

    this.emitState({
      ...INITIAL_STATE,
      active: false,
      roomCode: normalized,
      status: 'connecting',
      transport: wsUrl ? 'websocket' : 'loopback',
      statusText: 'Connecting...',
      errorMessage: null,
    });

    if (wsUrl) {
      return this.joinRoomViaWebSocket(wsUrl, normalized);
    }

    // Brief realistic async tick so "Connecting..." UI state renders cleanly without lag
    await new Promise<void>((resolve) => window.setTimeout(resolve, 180));

    const rooms = readLoopbackRooms();
    let record = rooms[normalized];

    if (!record) {
      // Single-browser preview fallback: synthesize a clean loopback host so Join Room works seamlessly
      record = {
        roomCode: normalized,
        maxPlayers: 4,
        status: 'in_room',
        selectedGameId: null,
        connectedSlots: [
          {
            slotId: 1,
            name: 'Room Host',
            isHost: true,
            peerId: 'loopback_host',
            ready: true,
          },
        ],
        updatedAt: Date.now(),
      };
    }

    const takenIds = new Set(record.connectedSlots.map((c) => c.slotId));
    const openSlot = ([2, 3, 4] as const).find(
      (id) => id <= record.maxPlayers && !takenIds.has(id)
    );

    if (!openSlot) {
      const fullState: OnlineRoomState = {
        ...INITIAL_STATE,
        roomCode: normalized,
        status: 'error',
        errorMessage: `Room ${normalized} is full (${record.maxPlayers}/${record.maxPlayers} players).`,
        statusText: 'Room Full',
      };
      this.emitState(fullState);
      return fullState;
    }

    record.connectedSlots.push({
      slotId: openSlot,
      name: `Player ${openSlot} (You)`,
      isHost: false,
      peerId: this.peerId,
      ready: true,
    });
    record.updatedAt = Date.now();
    rooms[normalized] = record;
    writeLoopbackRooms(rooms);

    this.postBroadcast({
      channelType: 'room:join_request',
      senderId: this.peerId,
      roomCode: normalized,
      playerName: `Player ${openSlot}`,
    });
    this.postBroadcast({
      channelType: 'room:sync',
      senderId: this.peerId,
      room: record,
    });

    const nextState: OnlineRoomState = {
      active: true,
      roomCode: normalized,
      status: record.status === 'in_lobby' ? 'in_lobby' : 'in_room',
      transport: 'loopback',
      isHost: false,
      localSlotId: openSlot,
      maxPlayers: record.maxPlayers,
      players: createInitialSlots(record.maxPlayers, openSlot, record.connectedSlots),
      selectedGameId: record.selectedGameId,
      statusText: `Joined Room ${normalized} as P${openSlot}`,
      errorMessage: null,
    };
    this.emitState(nextState);
    return nextState;
  }

  public addLoopbackPreviewPlayer(): void {
    if (!this.state.active || this.state.transport !== 'loopback' || !this.state.isHost) return;
    const rooms = readLoopbackRooms();
    const record = rooms[this.state.roomCode];
    if (!record) return;

    const taken = new Set(record.connectedSlots.map((c) => c.slotId));
    const nextSlot = ([2, 3, 4] as const).find(
      (id) => id <= record.maxPlayers && !taken.has(id)
    );
    if (!nextSlot) return;

    record.connectedSlots.push({
      slotId: nextSlot,
      name: `Online Friend P${nextSlot}`,
      isHost: false,
      peerId: `preview_peer_${nextSlot}`,
      ready: true,
    });
    record.updatedAt = Date.now();
    rooms[this.state.roomCode] = record;
    writeLoopbackRooms(rooms);

    this.postBroadcast({
      channelType: 'room:sync',
      senderId: this.peerId,
      room: record,
    });

    this.emitState({
      ...this.state,
      players: createInitialSlots(record.maxPlayers, this.state.localSlotId, record.connectedSlots),
      statusText: `P${nextSlot} joined room ${this.state.roomCode}`,
    });
  }

  public setRoomMaxPlayers(maxPlayers: 2 | 3 | 4): void {
    if (!this.state.active || !this.state.isHost) return;
    if (this.state.transport === 'websocket' && this.ws?.readyState === WebSocket.OPEN) {
      this.sendWs({ type: 'room:config', roomCode: this.state.roomCode, maxPlayers });
    } else if (this.state.transport === 'loopback') {
      const rooms = readLoopbackRooms();
      const record = rooms[this.state.roomCode];
      if (record) {
        record.maxPlayers = maxPlayers;
        record.connectedSlots = record.connectedSlots.filter((c) => c.slotId <= maxPlayers);
        record.updatedAt = Date.now();
        rooms[this.state.roomCode] = record;
        writeLoopbackRooms(rooms);
        this.postBroadcast({
          channelType: 'room:sync',
          senderId: this.peerId,
          room: record,
        });
        this.emitState({
          ...this.state,
          maxPlayers,
          players: createInitialSlots(maxPlayers, this.state.localSlotId, record.connectedSlots),
        });
        return;
      }
    }
    this.emitState({
      ...this.state,
      maxPlayers,
      players: createInitialSlots(
        maxPlayers,
        this.state.localSlotId,
        this.state.players.filter((p) => p.connected && p.slotId <= maxPlayers)
      ),
    });
  }

  public startOnlineLobby(): void {
    if (!this.state.active || !this.state.isHost) return;
    const roomCode = this.state.roomCode;

    if (this.state.transport === 'websocket' && this.ws?.readyState === WebSocket.OPEN) {
      this.sendWs({ type: 'room:start_lobby', roomCode });
    } else if (this.state.transport === 'loopback') {
      const rooms = readLoopbackRooms();
      const record = rooms[roomCode];
      if (record) {
        record.status = 'in_lobby';
        record.updatedAt = Date.now();
        rooms[roomCode] = record;
        writeLoopbackRooms(rooms);
        this.postBroadcast({
          channelType: 'room:sync',
          senderId: this.peerId,
          room: record,
        });
      }
      this.postBroadcast({
        channelType: 'room:start_lobby',
        senderId: this.peerId,
        roomCode,
      });
    }

    this.emitState({
      ...this.state,
      status: 'in_lobby',
      statusText: `In Lobby · Room ${roomCode}`,
    });
  }

  public syncGameLaunch(gameId: GameId): void {
    if (!this.state.active || !this.state.isHost) return;
    const roomCode = this.state.roomCode;

    if (this.state.transport === 'websocket' && this.ws?.readyState === WebSocket.OPEN) {
      this.sendWs({ type: 'game:launch', roomCode, gameId });
    } else if (this.state.transport === 'loopback') {
      const rooms = readLoopbackRooms();
      const record = rooms[roomCode];
      if (record) {
        record.status = 'playing';
        record.selectedGameId = gameId;
        record.updatedAt = Date.now();
        rooms[roomCode] = record;
        writeLoopbackRooms(rooms);
      }
      this.postBroadcast({
        channelType: 'game:launch',
        senderId: this.peerId,
        roomCode,
        gameId,
      });
    }

    this.emitState({
      ...this.state,
      status: 'playing',
      selectedGameId: gameId,
      statusText: `Playing · Room ${roomCode}`,
    });
  }

  public syncExitToLobby(): void {
    if (!this.state.active || !this.state.isHost) return;
    const roomCode = this.state.roomCode;

    if (this.state.transport === 'websocket' && this.ws?.readyState === WebSocket.OPEN) {
      this.sendWs({ type: 'game:exit_lobby', roomCode });
    } else if (this.state.transport === 'loopback') {
      const rooms = readLoopbackRooms();
      const record = rooms[roomCode];
      if (record) {
        record.status = 'in_lobby';
        record.selectedGameId = null;
        record.updatedAt = Date.now();
        rooms[roomCode] = record;
        writeLoopbackRooms(rooms);
      }
      this.postBroadcast({
        channelType: 'game:exit_lobby',
        senderId: this.peerId,
        roomCode,
      });
    }

    this.emitState({
      ...this.state,
      status: 'in_lobby',
      selectedGameId: null,
      statusText: `In Lobby · Room ${roomCode}`,
    });
  }

  public syncMatchResult(result: MatchResult): void {
    if (!this.state.active || !this.state.isHost) return;
    const roomCode = this.state.roomCode;
    const seq = ++this.matchCompletionSeq;
    const matchId = `${this.peerId}-match-${Date.now()}-${seq}`;
    if (this.state.transport === 'websocket' && this.ws?.readyState === WebSocket.OPEN) {
      this.sendWs({ type: 'match:complete', roomCode, matchId, seq, result });
    } else if (this.state.transport === 'loopback') {
      this.postBroadcast({
        channelType: 'match:complete',
        senderId: this.peerId,
        roomCode,
        matchId,
        seq,
        result,
      });
    }
  }

  private acceptMatchCompletion(roomCode: string, matchId: string, seq: number): boolean {
    const lastSeq = this.receivedMatchCompletionSeqByRoom.get(roomCode) ?? 0;
    const receivedIds = this.receivedMatchCompletionIdsByRoom.get(roomCode) ?? new Set<string>();
    if (!roomCode || !matchId || !Number.isSafeInteger(seq) || seq <= lastSeq) return false;
    if (receivedIds.has(matchId)) return false;
    this.receivedMatchCompletionSeqByRoom.set(roomCode, seq);
    receivedIds.add(matchId);
    this.receivedMatchCompletionIdsByRoom.set(roomCode, receivedIds);
    return true;
  }

  public syncRematch(gameId: GameId): void {
    if (!this.state.active || !this.state.isHost) return;
    const roomCode = this.state.roomCode;
    if (this.state.transport === 'websocket' && this.ws?.readyState === WebSocket.OPEN) {
      this.sendWs({ type: 'game:rematch', roomCode, gameId });
    } else if (this.state.transport === 'loopback') {
      const rooms = readLoopbackRooms();
      const record = rooms[roomCode];
      if (record) {
        record.status = 'playing';
        record.selectedGameId = gameId;
        record.updatedAt = Date.now();
        rooms[roomCode] = record;
        writeLoopbackRooms(rooms);
      }
      this.postBroadcast({
        channelType: 'game:rematch',
        senderId: this.peerId,
        roomCode,
        gameId,
      });
    }
  }

  public leaveRoom(silent = false): void {
    const prev = this.state;
    if (prev.active && prev.roomCode) {
      if (prev.transport === 'websocket' && this.ws?.readyState === WebSocket.OPEN) {
        this.sendWs({
          type: 'room:leave',
          roomCode: prev.roomCode,
          slotId: prev.localSlotId,
        });
      } else if (prev.transport === 'loopback') {
        const rooms = readLoopbackRooms();
        const record = rooms[prev.roomCode];
        if (record) {
          if (prev.isHost) {
            delete rooms[prev.roomCode];
          } else {
            record.connectedSlots = record.connectedSlots.filter(
              (c) => c.peerId !== this.peerId
            );
            record.updatedAt = Date.now();
            rooms[prev.roomCode] = record;
            this.postBroadcast({
              channelType: 'room:sync',
              senderId: this.peerId,
              room: record,
            });
          }
          writeLoopbackRooms(rooms);
        }
        this.postBroadcast({
          channelType: 'room:leave',
          senderId: this.peerId,
          roomCode: prev.roomCode,
          slotId: prev.localSlotId,
        });
      }
    }

    this.cleanupSocket();
    this.activeRemoteAimKey = {};
    this.activeRemotePadIds = {};

    if (!silent) {
      this.emitState({ ...INITIAL_STATE });
    } else {
      this.state = { ...INITIAL_STATE };
    }
  }

  public sendPlayerInput(payload: Omit<PlayerInputPayload, 'seq'>): void {
    if (!this.state.active || this.state.status !== 'playing') return;
    const packetPayload: PlayerInputPayload = {
      ...payload,
      seq: ++this.inputSeq,
    };

    if (this.state.transport === 'websocket' && this.ws?.readyState === WebSocket.OPEN) {
      this.sendWs({
        type: 'player:input',
        roomCode: this.state.roomCode,
        payload: packetPayload,
      });
      return;
    }

    if (this.state.transport === 'loopback') {
      this.postBroadcast({
        channelType: 'player:input',
        senderId: this.peerId,
        roomCode: this.state.roomCode,
        payload: packetPayload,
      });
    }
  }

  /**
   * Dispatches an incoming remote player's key/tap/aim action into the active game
   * using standard DOM events so all 60 games respond natively without per-game rewrites.
   */
  public dispatchRemoteInput(payload: PlayerInputPayload): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    if (payload.kind === 'key' && payload.key) {
      const eventType = payload.phase === 'up' ? 'keyup' : 'keydown';
      const ev = new KeyboardEvent(eventType, {
        key: payload.key,
        bubbles: true,
        cancelable: true,
      });
      REMOTE_DISPATCHED_EVENTS.add(ev);
      window.dispatchEvent(ev);
      return;
    }

    if (payload.kind === 'pad') {
      const padEl = document.querySelector<HTMLButtonElement>(
        `button.corner-pad-round.p${payload.slotId}`
      );

      if (padEl && typeof PointerEvent !== 'undefined') {
        const rect = padEl.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5 + (payload.aimX ?? 0) * 28;
        const cy = rect.top + rect.height * 0.5 + (payload.aimY ?? 0) * 28;
        const pointerId = 900 + payload.slotId;

        if (payload.phase === 'down') {
          this.activeRemotePadIds[payload.slotId] = true;
          const ev = new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            clientX: cx,
            clientY: cy,
            pointerId,
            pointerType: 'touch',
            isPrimary: false,
          });
          REMOTE_DISPATCHED_EVENTS.add(ev);
          padEl.dispatchEvent(ev);
        } else if (payload.phase === 'move') {
          const ev = new PointerEvent('pointermove', {
            bubbles: true,
            cancelable: true,
            clientX: cx,
            clientY: cy,
            pointerId,
            pointerType: 'touch',
            isPrimary: false,
          });
          REMOTE_DISPATCHED_EVENTS.add(ev);
          padEl.dispatchEvent(ev);
        } else {
          this.activeRemotePadIds[payload.slotId] = false;
          const ev = new PointerEvent('pointerup', {
            bubbles: true,
            cancelable: true,
            clientX: cx,
            clientY: cy,
            pointerId,
            pointerType: 'touch',
            isPrimary: false,
          });
          REMOTE_DISPATCHED_EVENTS.add(ev);
          padEl.dispatchEvent(ev);
        }
        return;
      }

      // Fallback to slot trigger keys if the game uses pure keyboard/board controls
      const slotId = payload.slotId;
      if (payload.phase === 'down') {
        const key = getSlotPrimaryKey(slotId);
        const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        REMOTE_DISPATCHED_EVENTS.add(ev);
        window.dispatchEvent(ev);
      } else if (payload.phase === 'move' && payload.aimX !== undefined && payload.aimY !== undefined) {
        const dirKey = getSlotDirectionalKey(slotId, payload.aimX, payload.aimY);
        const prevDirKey = this.activeRemoteAimKey[slotId] ?? null;
        if (prevDirKey && prevDirKey !== dirKey) {
          const upEv = new KeyboardEvent('keyup', { key: prevDirKey, bubbles: true, cancelable: true });
          REMOTE_DISPATCHED_EVENTS.add(upEv);
          window.dispatchEvent(upEv);
        }
        if (dirKey && dirKey !== prevDirKey) {
          const downEv = new KeyboardEvent('keydown', { key: dirKey, bubbles: true, cancelable: true });
          REMOTE_DISPATCHED_EVENTS.add(downEv);
          window.dispatchEvent(downEv);
        }
        this.activeRemoteAimKey[slotId] = dirKey;
      } else if (payload.phase === 'up') {
        const key = getSlotPrimaryKey(slotId);
        const ev = new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true });
        REMOTE_DISPATCHED_EVENTS.add(ev);
        window.dispatchEvent(ev);

        const prevDirKey = this.activeRemoteAimKey[slotId];
        if (prevDirKey) {
          const dirUpEv = new KeyboardEvent('keyup', { key: prevDirKey, bubbles: true, cancelable: true });
          REMOTE_DISPATCHED_EVENTS.add(dirUpEv);
          window.dispatchEvent(dirUpEv);
          this.activeRemoteAimKey[slotId] = null;
        }
      }
    }
  }

  /**
   * Attaches global keyboard & corner-pad capture during active online gameplay
   * to relay the local player's inputs to peers and apply incoming remote inputs.
   */
  public attachGameplayInputBridge(): () => void {
    if (typeof window === 'undefined' || typeof document === 'undefined' || !this.state.active) {
      return () => {};
    }

    const blockForeignInput = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isRemoteDispatchedEvent(e)) return;
      const slot = matchKeyToSlot(e.key);
      if (!slot) return;
      if (slot !== this.state.localSlotId) {
        blockForeignInput(e);
        return;
      }
      if (e.repeat) return;
      this.sendPlayerInput({
        slotId: this.state.localSlotId,
        kind: 'key',
        phase: 'down',
        key: e.key,
      });
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isRemoteDispatchedEvent(e)) return;
      const slot = matchKeyToSlot(e.key);
      if (!slot) return;
      if (slot !== this.state.localSlotId) {
        blockForeignInput(e);
        return;
      }
      this.sendPlayerInput({
        slotId: this.state.localSlotId,
        kind: 'key',
        phase: 'up',
        key: e.key,
      });
    };

    const activePointers = new Map<number, 1 | 2 | 3 | 4>();

    const detectPadSlot = (target: EventTarget | null): 1 | 2 | 3 | 4 | null => {
      if (!(target instanceof Element)) return null;
      const pad = target.closest('.corner-pad-round');
      if (!pad) return null;
      if (pad.classList.contains('p1')) return 1;
      if (pad.classList.contains('p2')) return 2;
      if (pad.classList.contains('p3')) return 3;
      if (pad.classList.contains('p4')) return 4;
      return null;
    };

    const computePadAim = (pad: Element, clientX: number, clientY: number) => {
      const rect = pad.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, (clientX - (rect.left + rect.width * 0.5)) / Math.max(1, rect.width * 0.5)));
      const ny = Math.max(-1, Math.min(1, (clientY - (rect.top + rect.height * 0.5)) / Math.max(1, rect.height * 0.5)));
      return { aimX: Number(nx.toFixed(2)), aimY: Number(ny.toFixed(2)) };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (isRemoteDispatchedEvent(e)) return;
      const slotId = detectPadSlot(e.target);
      if (!slotId) return;
      if (slotId !== this.state.localSlotId) {
        blockForeignInput(e);
        return;
      }
      activePointers.set(e.pointerId, slotId);
      const pad = (e.target as Element).closest('.corner-pad-round');
      const aim = pad ? computePadAim(pad, e.clientX, e.clientY) : { aimX: 0, aimY: 0 };
      this.sendPlayerInput({
        slotId: this.state.localSlotId,
        kind: 'pad',
        phase: 'down',
        aimX: aim.aimX,
        aimY: aim.aimY,
      });
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isRemoteDispatchedEvent(e)) return;
      const slotId = activePointers.get(e.pointerId);
      if (!slotId) return;
      if (slotId !== this.state.localSlotId) {
        blockForeignInput(e);
        return;
      }
      const pad = document.querySelector(`.corner-pad-round.p${slotId}`);
      if (!pad) return;
      const aim = computePadAim(pad, e.clientX, e.clientY);
      this.sendPlayerInput({
        slotId: this.state.localSlotId,
        kind: 'pad',
        phase: 'move',
        aimX: aim.aimX,
        aimY: aim.aimY,
      });
    };

    const onPointerUpOrCancel = (e: PointerEvent) => {
      if (isRemoteDispatchedEvent(e)) return;
      const slotId = activePointers.get(e.pointerId);
      if (!slotId) return;
      if (slotId !== this.state.localSlotId) {
        blockForeignInput(e);
        activePointers.delete(e.pointerId);
        return;
      }
      activePointers.delete(e.pointerId);
      this.sendPlayerInput({
        slotId: this.state.localSlotId,
        kind: 'pad',
        phase: 'up',
      });
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', onPointerUpOrCancel, true);
    document.addEventListener('pointercancel', onPointerUpOrCancel, true);

    const unsubEvents = this.subscribeEvents((ev) => {
      if (ev.type === 'player:input' && ev.payload.slotId !== this.state.localSlotId) {
        this.dispatchRemoteInput(ev.payload);
      }
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', onPointerUpOrCancel, true);
      document.removeEventListener('pointercancel', onPointerUpOrCancel, true);
      unsubEvents();
    };
  }

  private handleBroadcastPacket(packet: BroadcastPacket): void {
    if (!this.state.active) return;

    if (packet.channelType === 'room:sync' && packet.room.roomCode === this.state.roomCode) {
      const rec = packet.room;
      this.emitState({
        ...this.state,
        maxPlayers: rec.maxPlayers,
        players: createInitialSlots(rec.maxPlayers, this.state.localSlotId, rec.connectedSlots),
        selectedGameId: rec.selectedGameId,
      });
      return;
    }

    if (packet.channelType === 'room:join_request' && packet.roomCode === this.state.roomCode && this.state.isHost) {
      const rooms = readLoopbackRooms();
      const record = rooms[this.state.roomCode];
      if (record) {
        this.postBroadcast({
          channelType: 'room:sync',
          senderId: this.peerId,
          room: record,
        });
      }
      return;
    }

    if (packet.channelType === 'room:start_lobby' && packet.roomCode === this.state.roomCode) {
      this.emitState({
        ...this.state,
        status: 'in_lobby',
        statusText: `In Lobby · Room ${packet.roomCode}`,
      });
      this.emitInboundEvent({ type: 'room:start_lobby', roomCode: packet.roomCode });
      return;
    }

    if (packet.channelType === 'game:launch' && packet.roomCode === this.state.roomCode) {
      this.emitState({
        ...this.state,
        status: 'playing',
        selectedGameId: packet.gameId,
      });
      this.emitInboundEvent({
        type: 'game:launch',
        roomCode: packet.roomCode,
        gameId: packet.gameId,
      });
      return;
    }

    if (packet.channelType === 'game:rematch' && packet.roomCode === this.state.roomCode) {
      this.emitState({ ...this.state, status: 'playing', selectedGameId: packet.gameId });
      this.emitInboundEvent({
        type: 'game:rematch',
        roomCode: packet.roomCode,
        gameId: packet.gameId,
      });
      return;
    }

    if (
      packet.channelType === 'match:complete' &&
      packet.roomCode === this.state.roomCode &&
      this.acceptMatchCompletion(packet.roomCode, packet.matchId, packet.seq)
    ) {
      this.emitInboundEvent({
        type: 'match:complete',
        roomCode: packet.roomCode,
        matchId: packet.matchId,
        seq: packet.seq,
        result: packet.result,
      });
      return;
    }

    if (packet.channelType === 'game:exit_lobby' && packet.roomCode === this.state.roomCode) {
      this.emitState({
        ...this.state,
        status: 'in_lobby',
        selectedGameId: null,
      });
      this.emitInboundEvent({ type: 'game:exit_lobby', roomCode: packet.roomCode });
      return;
    }

    if (packet.channelType === 'player:input' && packet.roomCode === this.state.roomCode) {
      this.emitInboundEvent({
        type: 'player:input',
        roomCode: packet.roomCode,
        payload: packet.payload,
      });
    }
  }

  private sendWs(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // Ignore transient socket send errors
      }
    }
  }

  private createRoomViaWebSocket(wsUrl: string, maxPlayers: 2 | 3 | 4): Promise<OnlineRoomState> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (s: OnlineRoomState) => {
        if (settled) return;
        settled = true;
        resolve(s);
      };

      try {
        const socket = new WebSocket(wsUrl);
        this.ws = socket;

        this.wsConnectTimer = window.setTimeout(() => {
          if (!settled) {
            this.cleanupSocket();
            const errState: OnlineRoomState = {
              ...INITIAL_STATE,
              status: 'error',
              transport: 'websocket',
              errorMessage: 'Multiplayer server timed out. Please try again.',
              statusText: 'Connection timed out',
            };
            this.emitState(errState);
            finish(errState);
          }
        }, WS_CONNECT_TIMEOUT_MS);

        socket.onopen = () => {
          this.sendWs({ type: 'room:create', maxPlayers, peerId: this.peerId });
        };

        socket.onmessage = (event) => {
          this.handleWsMessage(event.data, (resolvedState) => finish(resolvedState));
        };

        socket.onerror = () => {
          if (!settled) {
            this.cleanupSocket();
            const errState: OnlineRoomState = {
              ...INITIAL_STATE,
              status: 'error',
              transport: 'websocket',
              errorMessage: 'Unable to reach multiplayer server right now.',
              statusText: 'Connection error',
            };
            this.emitState(errState);
            finish(errState);
          }
        };

        socket.onclose = () => {
          if (!settled) {
            const errState: OnlineRoomState = {
              ...INITIAL_STATE,
              status: 'error',
              transport: 'websocket',
              errorMessage: 'Disconnected from multiplayer server.',
              statusText: 'Disconnected',
            };
            this.emitState(errState);
            finish(errState);
          } else if (this.state.active && this.state.transport === 'websocket') {
            this.emitState({
              ...this.state,
              statusText: 'Connection lost — return to modes to reconnect',
            });
          }
        };
      } catch {
        const errState: OnlineRoomState = {
          ...INITIAL_STATE,
          status: 'error',
          transport: 'websocket',
          errorMessage: 'Invalid multiplayer server URL.',
          statusText: 'Server configuration error',
        };
        this.emitState(errState);
        finish(errState);
      }
    });
  }

  private joinRoomViaWebSocket(wsUrl: string, roomCode: string): Promise<OnlineRoomState> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (s: OnlineRoomState) => {
        if (settled) return;
        settled = true;
        resolve(s);
      };

      try {
        const socket = new WebSocket(wsUrl);
        this.ws = socket;

        this.wsConnectTimer = window.setTimeout(() => {
          if (!settled) {
            this.cleanupSocket();
            const errState: OnlineRoomState = {
              ...INITIAL_STATE,
              roomCode,
              status: 'error',
              transport: 'websocket',
              errorMessage: 'Connection timed out while joining room.',
              statusText: 'Connection timed out',
            };
            this.emitState(errState);
            finish(errState);
          }
        }, WS_CONNECT_TIMEOUT_MS);

        socket.onopen = () => {
          this.sendWs({ type: 'room:join', roomCode, peerId: this.peerId });
        };

        socket.onmessage = (event) => {
          this.handleWsMessage(event.data, (resolvedState) => finish(resolvedState));
        };

        socket.onerror = () => {
          if (!settled) {
            this.cleanupSocket();
            const errState: OnlineRoomState = {
              ...INITIAL_STATE,
              roomCode,
              status: 'error',
              transport: 'websocket',
              errorMessage: 'Could not reach the multiplayer server.',
              statusText: 'Connection error',
            };
            this.emitState(errState);
            finish(errState);
          }
        };

        socket.onclose = () => {
          if (!settled) {
            const errState: OnlineRoomState = {
              ...INITIAL_STATE,
              roomCode,
              status: 'error',
              transport: 'websocket',
              errorMessage: 'Connection closed before joining room.',
              statusText: 'Disconnected',
            };
            this.emitState(errState);
            finish(errState);
          } else if (this.state.active && this.state.transport === 'websocket') {
            this.emitState({
              ...this.state,
              statusText: 'Connection lost — return to modes to reconnect',
            });
          }
        };
      } catch {
        const errState: OnlineRoomState = {
          ...INITIAL_STATE,
          roomCode,
          status: 'error',
          transport: 'websocket',
          errorMessage: 'Invalid multiplayer server URL.',
          statusText: 'Server configuration error',
        };
        this.emitState(errState);
        finish(errState);
      }
    });
  }

  private handleWsMessage(
    raw: unknown,
    onInitialResolve?: (state: OnlineRoomState) => void
  ): void {
    if (typeof raw !== 'string') return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = msg.type as string | undefined;
    if (!type) return;

    if (type === 'room:state') {
      if (this.wsConnectTimer !== null) {
        window.clearTimeout(this.wsConnectTimer);
        this.wsConnectTimer = null;
      }
      const roomCode = String(msg.roomCode ?? '');
      const localSlotId = (Number(msg.localSlotId ?? 1) as 1 | 2 | 3 | 4) || 1;
      const maxPlayers = (Number(msg.maxPlayers ?? 4) as 2 | 3 | 4) || 4;
      const isHost = Boolean(msg.isHost ?? localSlotId === 1);
      const rawPlayers = Array.isArray(msg.players)
        ? (msg.players as Array<{
            slotId: 1 | 2 | 3 | 4;
            name: string;
            isHost: boolean;
            ready: boolean;
          }>)
        : [];
      const roomStatus = (msg.status as OnlineRoomStatus | undefined) ?? 'in_room';
      const hostConnected = rawPlayers.some((player) => player.isHost);
      const hostDisconnected = !hostConnected;
      const nextState: OnlineRoomState = {
        active: true,
        roomCode,
        status: hostDisconnected ? 'error' : roomStatus,
        transport: 'websocket',
        isHost,
        localSlotId,
        maxPlayers,
        players: createInitialSlots(maxPlayers, localSlotId, rawPlayers),
        selectedGameId: (msg.selectedGameId as GameId | null) ?? null,
        statusText: hostDisconnected
          ? 'Room creator disconnected · leave this room'
          : isHost
            ? `Host Ready · Room ${roomCode}`
            : `Joined Room ${roomCode}`,
        errorMessage: hostDisconnected
          ? 'The room creator disconnected. A guest cannot take over this room. Leave and create a new room to continue.'
          : null,
      };
      this.emitState(nextState);
      onInitialResolve?.(nextState);
      return;
    }

    if (type === 'room:error') {
      if (this.wsConnectTimer !== null) {
        window.clearTimeout(this.wsConnectTimer);
        this.wsConnectTimer = null;
      }
      const errState: OnlineRoomState = {
        ...INITIAL_STATE,
        roomCode: String(msg.roomCode ?? this.state.roomCode),
        status: 'error',
        transport: 'websocket',
        errorMessage: String(msg.message ?? 'Could not join room.'),
        statusText: 'Room error',
      };
      this.emitState(errState);
      onInitialResolve?.(errState);
      return;
    }

    if (type === 'room:start_lobby') {
      const code = String(msg.roomCode ?? this.state.roomCode);
      this.emitState({
        ...this.state,
        status: 'in_lobby',
        statusText: `In Lobby · Room ${code}`,
      });
      this.emitInboundEvent({ type: 'room:start_lobby', roomCode: code });
      return;
    }

    if (type === 'game:launch' && typeof msg.gameId === 'string') {
      const code = String(msg.roomCode ?? this.state.roomCode);
      const gameId = msg.gameId as GameId;
      this.emitState({
        ...this.state,
        status: 'playing',
        selectedGameId: gameId,
      });
      this.emitInboundEvent({ type: 'game:launch', roomCode: code, gameId });
      return;
    }

    if (type === 'game:rematch' && typeof msg.gameId === 'string') {
      const code = String(msg.roomCode ?? this.state.roomCode);
      const gameId = msg.gameId as GameId;
      this.emitState({ ...this.state, status: 'playing', selectedGameId: gameId });
      this.emitInboundEvent({ type: 'game:rematch', roomCode: code, gameId });
      return;
    }

    if (
      type === 'match:complete' &&
      msg.result &&
      typeof msg.result === 'object' &&
      typeof msg.matchId === 'string' &&
      Number.isSafeInteger(msg.seq) &&
      this.acceptMatchCompletion(String(msg.roomCode ?? this.state.roomCode), msg.matchId, msg.seq as number)
    ) {
      const code = String(msg.roomCode ?? this.state.roomCode);
      this.emitInboundEvent({
        type: 'match:complete',
        roomCode: code,
        matchId: msg.matchId,
        seq: msg.seq as number,
        result: msg.result as MatchResult,
      });
      return;
    }

    if (type === 'game:exit_lobby') {
      const code = String(msg.roomCode ?? this.state.roomCode);
      this.emitState({
        ...this.state,
        status: 'in_lobby',
        selectedGameId: null,
      });
      this.emitInboundEvent({ type: 'game:exit_lobby', roomCode: code });
      return;
    }

    if (type === 'player:input' && msg.payload) {
      const code = String(msg.roomCode ?? this.state.roomCode);
      this.emitInboundEvent({
        type: 'player:input',
        roomCode: code,
        payload: msg.payload as PlayerInputPayload,
      });
    }
  }
}

export const multiplayerService = new MultiplayerService();

export function useOnlineRoomState(): OnlineRoomState {
  const [roomState, setRoomState] = useState<OnlineRoomState>(() => multiplayerService.getState());

  useEffect(() => {
    return multiplayerService.subscribe(setRoomState);
  }, []);

  return roomState;
}
