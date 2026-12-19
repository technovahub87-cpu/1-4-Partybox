const http = require('http');
const { WebSocket, WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3001;
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const HEARTBEAT_INTERVAL_MS = 25000;

/**
 * In-memory room registry:
 * roomCode -> {
 *   roomCode: string,
 *   maxPlayers: 2 | 3 | 4,
 *   status: 'in_room' | 'in_lobby' | 'playing',
 *   selectedGameId: string | null,
 *   clients: Map<WebSocket, { slotId: 1 | 2 | 3 | 4, name: string, isHost: boolean, peerId: string, ready: boolean }>
 * }
 */
const rooms = new Map();
const socketMeta = new WeakMap();

function normalizeRoomCode(raw) {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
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

function generateUniqueRoomCode() {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    let suffix = '';
    for (let i = 0; i < 3; i += 1) {
      suffix += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    const code = `PB-${suffix}`;
    if (!rooms.has(code)) return code;
  }
  return `PB-${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

function clampMaxPlayers(val) {
  const num = Number(val);
  if (num === 2 || num === 3 || num === 4) return num;
  return 4;
}

function safeSend(ws, data) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(typeof data === 'string' ? data : JSON.stringify(data));
  } catch {
    // Ignore transient closed-socket send errors
  }
}

function serializePlayers(room) {
  return Array.from(room.clients.values())
    .sort((a, b) => a.slotId - b.slotId)
    .map((p) => ({
      slotId: p.slotId,
      name: p.name,
      isHost: p.isHost,
      ready: p.ready,
    }));
}

function broadcastRoomState(room) {
  const players = serializePlayers(room);
  for (const [clientWs, info] of room.clients.entries()) {
    safeSend(clientWs, {
      type: 'room:state',
      roomCode: room.roomCode,
      localSlotId: info.slotId,
      isHost: info.isHost,
      maxPlayers: room.maxPlayers,
      status: room.status,
      selectedGameId: room.selectedGameId,
      players,
    });
  }
}

function broadcastToOthers(room, senderWs, payload) {
  const encoded = JSON.stringify(payload);
  for (const clientWs of room.clients.keys()) {
    if (clientWs !== senderWs && clientWs.readyState === WebSocket.OPEN) {
      safeSend(clientWs, encoded);
    }
  }
}

function removeClientFromRoom(ws) {
  const meta = socketMeta.get(ws);
  if (!meta) return;
  socketMeta.delete(ws);

  const room = rooms.get(meta.roomCode);
  if (!room) return;

  const removed = room.clients.get(ws);
  room.clients.delete(ws);

  if (room.clients.size === 0) {
    rooms.delete(meta.roomCode);
    return;
  }

  // The room creator remains the only authority. Never promote a guest to Host.
  // If the creator disconnects, keep the room non-authoritative so guests cannot
  // launch or rematch on behalf of the original creator.
  if (removed && removed.isHost) {
    room.status = 'in_room';
    room.selectedGameId = null;
  }

  broadcastRoomState(room);
}

const server = http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && (path === '/' || path === '/health')) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Party Box Relay Online');
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8'));
    } catch {
      return;
    }

    if (!msg || typeof msg.type !== 'string') return;
    const type = msg.type;

    // 1. Create Room
    if (type === 'room:create' || type === 'create-room') {
      removeClientFromRoom(ws);

      const maxPlayers = clampMaxPlayers(msg.maxPlayers);
      const roomCode = generateUniqueRoomCode();
      const peerId = String(msg.peerId || `peer_${Math.random().toString(36).slice(2, 9)}`);
      const hostName = String(msg.playerName || msg.hostName || 'Host (P1)');

      const room = {
        roomCode,
        maxPlayers,
        status: 'in_room',
        selectedGameId: null,
        lastMatchCompleteSeq: 0,
        completedMatchIds: new Set(),
        clients: new Map(),
      };

      room.clients.set(ws, {
        slotId: 1,
        name: hostName,
        isHost: true,
        peerId,
        ready: true,
        lastInputSeq: 0,
      });

      rooms.set(roomCode, room);
      socketMeta.set(ws, { roomCode, slotId: 1, peerId });
      broadcastRoomState(room);
      return;
    }

    // 2. Join Room (P2 - P4)
    if (type === 'room:join' || type === 'join-room') {
      const code = normalizeRoomCode(msg.roomCode);
      if (!code || code.length < 4) {
        safeSend(ws, {
          type: 'room:error',
          roomCode: code,
          message: 'Please enter a valid room code (e.g. PB-742).',
        });
        return;
      }

      const room = rooms.get(code);
      if (!room) {
        safeSend(ws, {
          type: 'room:error',
          roomCode: code,
          message: `Room ${code} was not found. Check the code and try again.`,
        });
        return;
      }

      const takenSlots = new Set(Array.from(room.clients.values()).map((c) => c.slotId));
      const openSlot = [2, 3, 4].find((id) => id <= room.maxPlayers && !takenSlots.has(id));

      if (!openSlot) {
        safeSend(ws, {
          type: 'room:error',
          roomCode: code,
          message: `Room ${code} is full (${room.maxPlayers}/${room.maxPlayers} players).`,
        });
        return;
      }

      removeClientFromRoom(ws);

      const peerId = String(msg.peerId || `peer_${Math.random().toString(36).slice(2, 9)}`);
      const playerName = String(msg.playerName || `Player ${openSlot}`);

      room.clients.set(ws, {
        slotId: openSlot,
        name: playerName,
        isHost: false,
        peerId,
        ready: true,
        lastInputSeq: 0,
      });
      socketMeta.set(ws, { roomCode: code, slotId: openSlot, peerId });
      broadcastRoomState(room);
      return;
    }

    // 3. Leave Room
    if (type === 'room:leave' || type === 'leave-room') {
      removeClientFromRoom(ws);
      return;
    }

    const meta = socketMeta.get(ws);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const sender = room.clients.get(ws);
    if (!sender) return;

    // 4. Host Room Size Config
    if (type === 'room:config' && sender.isHost) {
      room.maxPlayers = clampMaxPlayers(msg.maxPlayers);
      broadcastRoomState(room);
      return;
    }

    // 5. Enter Game Lobby
    if (type === 'room:start_lobby') {
      if (!sender.isHost) return;
      room.status = 'in_lobby';
      broadcastToOthers(room, ws, {
        type: 'room:start_lobby',
        roomCode: room.roomCode,
      });
      broadcastRoomState(room);
      return;
    }

    // 6. Select / Launch Game
    if (type === 'game:launch' || type === 'select-game') {
      if (!sender.isHost) return;
      const gameId = typeof msg.gameId === 'string' ? msg.gameId : null;
      if (!gameId) return;
      room.status = 'playing';
      room.selectedGameId = gameId;

      broadcastToOthers(room, ws, {
        type: type === 'select-game' ? 'select-game' : 'game:launch',
        roomCode: room.roomCode,
        gameId,
      });
      return;
    }

    // 7. Return to Lobby
    if (type === 'game:exit_lobby') {
      if (!sender.isHost) return;
      room.status = 'in_lobby';
      room.selectedGameId = null;
      broadcastToOthers(room, ws, {
        type: 'game:exit_lobby',
        roomCode: room.roomCode,
      });
      return;
    }

    // 8. Relay match completion and host-authorized rematches
    if (type === 'match:complete') {
      if (!sender.isHost || !msg.result || typeof msg.result !== 'object') return;
      // New clients provide stable matchId/seq values. Keep older clients
      // compatible by assigning a relay-scoped envelope when those fields are absent.
      const legacyPacket = msg.matchId === undefined && msg.seq === undefined;
      const seq = legacyPacket ? room.lastMatchCompleteSeq + 1 : msg.seq;
      const matchId = legacyPacket
        ? `legacy-${room.roomCode}-${seq}`
        : typeof msg.matchId === 'string'
          ? msg.matchId.trim()
          : '';
      if (!matchId || matchId.length > 128) return;
      if (!Number.isSafeInteger(seq) || seq <= room.lastMatchCompleteSeq) return;
      if (room.completedMatchIds.has(matchId)) return;

      // The relay is authoritative: accept each host completion once, in order,
      // then broadcast the validated envelope (including to every guest).
      room.lastMatchCompleteSeq = seq;
      room.completedMatchIds.add(matchId);
      broadcastToOthers(room, ws, {
        type: 'match:complete',
        roomCode: room.roomCode,
        matchId,
        seq,
        result: msg.result,
      });
      return;
    }

    if (type === 'game:rematch') {
      if (!sender.isHost) return;
      const gameId = typeof msg.gameId === 'string' ? msg.gameId : room.selectedGameId;
      if (!gameId) return;
      room.status = 'playing';
      room.selectedGameId = gameId;
      broadcastToOthers(room, ws, {
        type: 'game:rematch',
        roomCode: room.roomCode,
        gameId,
      });
      broadcastRoomState(room);
      return;
    }

    // 9. Relay Room State Sync
    if (type === 'room-state') {
      broadcastToOthers(room, ws, {
        type: 'room-state',
        roomCode: room.roomCode,
        payload: msg.payload ?? null,
      });
      return;
    }

    // 10. Relay Player Input (P1 - P4) to other players in the same room
    if (type === 'player:input' || type === 'player-input') {
      const incoming = msg.payload;
      if (room.status !== 'playing') return;
      if (!incoming || typeof incoming !== 'object') return;
      // Accept legacy clients that do not send a sequence number; enforce ordering when present.
      if (incoming.seq !== undefined) {
        if (!Number.isSafeInteger(incoming.seq) || incoming.seq <= (sender.lastInputSeq || 0)) return;
        sender.lastInputSeq = incoming.seq;
      }
      if (!['key', 'pad'].includes(incoming.kind)) return;
      if (!['down', 'move', 'up'].includes(incoming.phase)) return;

      const payload = {
        ...incoming,
        // The server, not the client, is authoritative for the sender's player slot.
        slotId: sender.slotId,
      };
      if (payload.kind === 'key') {
        if (typeof payload.key !== 'string' || payload.key.length > 24) return;
      } else {
        const aimX = Number(payload.aimX ?? 0);
        const aimY = Number(payload.aimY ?? 0);
        if (!Number.isFinite(aimX) || !Number.isFinite(aimY)) return;
        payload.aimX = Math.max(-1, Math.min(1, aimX));
        payload.aimY = Math.max(-1, Math.min(1, aimY));
      }

      broadcastToOthers(room, ws, {
        type: 'player:input',
        roomCode: room.roomCode,
        payload,
      });
    }
  });

  ws.on('close', () => {
    removeClientFromRoom(ws);
  });

  ws.on('error', () => {
    removeClientFromRoom(ws);
  });
});

// Keep-alive sweep for Render / proxy idle timeouts
const heartbeatTimer = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      removeClientFromRoom(ws);
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_INTERVAL_MS);

wss.on('close', () => {
  clearInterval(heartbeatTimer);
});

server.listen(PORT, () => {
  console.log(`Party Box Relay listening on port ${PORT}`);
});
