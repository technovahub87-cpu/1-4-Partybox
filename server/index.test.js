const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { WebSocket } = require('ws');

let serverProcess;
let serverPort;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const address = listener.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      listener.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

async function waitForHealth(url) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The child server may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Relay server did not become healthy in time.');
}

function connectClient() {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${serverPort}`);
    socket.once('open', () => resolve(socket));
    socket.once('error', reject);
  });
}

function waitForMessage(socket, predicate, timeoutMs = 2500) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      socket.off('message', onMessage);
    };
    const onMessage = (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString('utf8'));
      } catch {
        return;
      }
      if (predicate(message)) {
        cleanup();
        resolve(message);
      }
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for the expected relay message.'));
    }, timeoutMs);
    socket.on('message', onMessage);
  });
}

async function expectNoMessage(socket, predicate, durationMs = 220) {
  const received = await waitForMessage(socket, predicate, durationMs)
    .then(() => true)
    .catch(() => false);
  assert.equal(received, false, 'A guest-only action must not be relayed.');
}

function send(socket, payload) {
  socket.send(JSON.stringify(payload));
}

before(async () => {
  serverPort = await getFreePort();
  serverProcess = spawn(process.execPath, ['index.js'], {
    cwd: __dirname,
    env: { ...process.env, PORT: String(serverPort) },
    stdio: 'ignore',
  });
  await waitForHealth(`http://127.0.0.1:${serverPort}/health`);
});

after(() => {
  if (serverProcess && !serverProcess.killed) serverProcess.kill();
});

test('host authority, match result, rematch, input slots and host disconnect', async () => {
  const host = await connectClient();
  const guestA = await connectClient();
  const guestB = await connectClient();

  try {
    const hostCreated = waitForMessage(host, (m) => m.type === 'room:state' && m.isHost);
    send(host, { type: 'room:create', maxPlayers: 3, playerName: 'Host' });
    const room = await hostCreated;
    const roomCode = room.roomCode;

    const hostJoined = waitForMessage(host, (m) => m.type === 'room:state' && m.players?.length === 2);
    const guestAJoined = waitForMessage(guestA, (m) => m.type === 'room:state' && m.players?.length === 2);
    send(guestA, { type: 'room:join', roomCode, playerName: 'Guest A' });
    await Promise.all([hostJoined, guestAJoined]);

    const hostThree = waitForMessage(host, (m) => m.type === 'room:state' && m.players?.length === 3);
    const guestBThree = waitForMessage(guestB, (m) => m.type === 'room:state' && m.players?.length === 3);
    send(guestB, { type: 'room:join', roomCode, playerName: 'Guest B' });
    await Promise.all([hostThree, guestBThree]);

    await expectNoMessage(guestB, (m) => m.type === 'room:start_lobby');
    send(guestA, { type: 'room:start_lobby', roomCode });

    const guestLobbyA = waitForMessage(guestA, (m) => m.type === 'room:start_lobby');
    const guestLobbyB = waitForMessage(guestB, (m) => m.type === 'room:start_lobby');
    send(host, { type: 'room:start_lobby', roomCode });
    await Promise.all([guestLobbyA, guestLobbyB]);

    await expectNoMessage(
      guestB,
      (m) => m.type === 'game:launch',
    );
    send(guestA, { type: 'game:launch', roomCode, gameId: 'tic-tac-toe' });

    const launchA = waitForMessage(guestA, (m) => m.type === 'game:launch');
    const launchB = waitForMessage(guestB, (m) => m.type === 'game:launch');
    send(host, { type: 'game:launch', roomCode, gameId: 'tic-tac-toe' });
    await Promise.all([launchA, launchB]);

    const result = {
      entries: [
        { slotId: 1, name: 'Host', isAi: false, isWinner: true, numericScore: 10, scoreLabel: '10' },
        { slotId: 2, name: 'Guest A', isAi: false, isWinner: false, numericScore: 5, scoreLabel: '5' },
      ],
    };

    await expectNoMessage(guestB, (m) => m.type === 'match:complete');
    send(guestA, { type: 'match:complete', roomCode, result });

    const resultA = waitForMessage(guestA, (m) => m.type === 'match:complete');
    const resultB = waitForMessage(guestB, (m) => m.type === 'match:complete');
    send(host, { type: 'match:complete', roomCode, result });
    const [receivedA, receivedB] = await Promise.all([resultA, resultB]);
    assert.deepEqual(receivedA.result, result);
    assert.deepEqual(receivedB.result, result);

    await expectNoMessage(guestB, (m) => m.type === 'game:rematch');
    send(guestA, { type: 'game:rematch', roomCode, gameId: 'tic-tac-toe' });

    const rematchA = waitForMessage(guestA, (m) => m.type === 'game:rematch');
    const rematchB = waitForMessage(guestB, (m) => m.type === 'game:rematch');
    send(host, { type: 'game:rematch', roomCode, gameId: 'tic-tac-toe' });
    await Promise.all([rematchA, rematchB]);

    const hostInput = waitForMessage(host, (m) => m.type === 'player:input');
    send(guestA, {
      type: 'player:input',
      roomCode,
      payload: { slotId: 1, kind: 'key', phase: 'down', key: 'ArrowUp' },
    });
    const relayedInput = await hostInput;
    assert.equal(relayedInput.payload.slotId, 2, 'The server must assign the guest slot, not trust client slotId.');

    const guestAHostGone = waitForMessage(
      guestA,
      (m) => m.type === 'room:state' && !m.players?.some((player) => player.isHost),
    );
    const guestBHostGone = waitForMessage(
      guestB,
      (m) => m.type === 'room:state' && !m.players?.some((player) => player.isHost),
    );
    host.close();
    const [orphanA, orphanB] = await Promise.all([guestAHostGone, guestBHostGone]);
    assert.equal(orphanA.isHost, false);
    assert.equal(orphanB.isHost, false);
    assert.equal(orphanA.players.some((player) => player.isHost), false);

    await expectNoMessage(guestB, (m) => m.type === 'game:rematch');
    send(guestA, { type: 'game:rematch', roomCode, gameId: 'tic-tac-toe' });
  } finally {
    host.close();
    guestA.close();
    guestB.close();
  }
});
