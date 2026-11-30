const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const Farkle = require('./public/js/farkle.js');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

// HTTP Static Server
const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const safePath = path.normalize(urlPath === '/' ? '/index.html' : urlPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500);
      res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

// WebSocket Multiplayer Server
const wss = new WebSocketServer({ server });
const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function rollDice(count) {
  return Farkle.rollDice(count);
}

function createInitialGameState(targetScore) {
  return {
    targetScore,
    phase: 'waiting', // waiting | ready | selecting | farkle | gameover
    currentTurn: 0,
    remainingCount: 6,
    rolledDice: [],
    selectedIndices: [],
    keptDice: [],
    turnScore: 0,
    hotDice: false,
    winner: null,
    lastEvent: null, // { type, message, score, by }
  };
}

function sanitizeRoomState(room) {
  const selectedValues = room.game.selectedIndices.map((i) => room.game.rolledDice[i]).filter(Boolean);
  const evalSel = Farkle.evaluateSelection(selectedValues);

  return {
    code: room.code,
    players: room.players.map((p, idx) => ({
      index: idx,
      name: p.name,
      score: p.score,
      connected: p.ws && p.ws.readyState === 1,
    })),
    game: {
      ...room.game,
      selectionValid: evalSel.valid,
      selectionScore: evalSel.score,
      selectionLabels: evalSel.labels,
    },
  };
}

function broadcast(room, payload, excludeWs = null) {
  const data = JSON.stringify(payload);
  for (const p of room.players) {
    if (p.ws && p.ws.readyState === 1 && p.ws !== excludeWs) {
      p.ws.send(data);
    }
  }
}

function broadcastState(room) {
  const state = sanitizeRoomState(room);
  for (let i = 0; i < room.players.length; i++) {
    const p = room.players[i];
    if (p.ws && p.ws.readyState === 1) {
      p.ws.send(JSON.stringify({ type: 'state', yourIndex: i, state }));
    }
  }
}

function nextTurn(room, reasonEvent = null) {
  const g = room.game;
  g.currentTurn = g.currentTurn === 0 ? 1 : 0;
  g.phase = 'ready';
  g.remainingCount = 6;
  g.rolledDice = [];
  g.selectedIndices = [];
  g.keptDice = [];
  g.turnScore = 0;
  g.hotDice = false;
  if (reasonEvent) g.lastEvent = reasonEvent;
}

function lockSelectionIfNeeded(room) {
  const g = room.game;
  if (g.phase !== 'selecting') return { ok: true, addedScore: 0, hotDice: false };

  const selectedValues = g.selectedIndices.map((i) => g.rolledDice[i]);
  const res = Farkle.evaluateSelection(selectedValues);
  if (!res.valid) {
    return { ok: false, error: '请选择有效的计分骰子组合' };
  }

  g.turnScore += res.score;
  g.keptDice = g.keptDice.concat(selectedValues);
  const left = g.rolledDice.length - g.selectedIndices.length;

  let isHot = false;
  if (left === 0) {
    // Hot Dice!
    g.remainingCount = 6;
    g.keptDice = [];
    g.hotDice = true;
    isHot = true;
  } else {
    g.remainingCount = left;
    g.hotDice = false;
  }

  g.rolledDice = [];
  g.selectedIndices = [];
  return { ok: true, addedScore: res.score, hotDice: isHot };
}

function clearRoomTimers(room) {
  if (room.farkleTimer) {
    clearTimeout(room.farkleTimer);
    room.farkleTimer = null;
  }
}

wss.on('connection', (ws) => {
  ws.roomCode = null;
  ws.playerIndex = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const sendError = (text) => {
      if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'error', message: text }));
    };

    if (msg.type === 'ping') return;

    if (msg.type === 'create_room') {
      const name = String(msg.name || '酒馆客1').trim().slice(0, 12) || '酒馆客1';
      const target = Farkle.TARGET_OPTIONS.includes(Number(msg.targetScore))
        ? Number(msg.targetScore)
        : 4000;

      const code = generateRoomCode();
      const room = {
        code,
        players: [{ name, score: 0, ws }],
        game: createInitialGameState(target),
        farkleTimer: null,
        starterIndex: 0,
      };
      rooms.set(code, room);
      ws.roomCode = code;
      ws.playerIndex = 0;

      broadcastState(room);
      return;
    }

    if (msg.type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase();
      const name = String(msg.name || '酒馆客2').trim().slice(0, 12) || '酒馆客2';
      const room = rooms.get(code);

      if (!room) {
        sendError('房间不存在，请检查房间号');
        return;
      }
      if (room.players.length >= 2) {
        sendError('房间已满，无法加入');
        return;
      }

      room.players.push({ name, score: 0, ws });
      ws.roomCode = code;
      ws.playerIndex = 1;

      room.game.phase = 'ready';
      room.game.currentTurn = 0;
      room.game.lastEvent = {
        type: 'start',
        message: `${name} 加入了牌桌，对局开始！`,
      };

      broadcastState(room);
      return;
    }

    // Subsequent actions require an active room
    const room = ws.roomCode ? rooms.get(ws.roomCode) : null;
    if (!room) {
      sendError('未加入任何房间');
      return;
    }

    const g = room.game;
    const isMyTurn = ws.playerIndex === g.currentTurn;

    if (msg.type === 'shake_pulse') {
      if (!isMyTurn || (g.phase !== 'ready' && g.phase !== 'selecting')) return;
      broadcast(room, {
        type: 'shake_pulse',
        ax: Math.max(-25, Math.min(25, Number(msg.ax) || 0)),
        ay: Math.max(-25, Math.min(25, Number(msg.ay) || 0)),
        intensity: Math.min(1, Math.max(0.15, Number(msg.intensity) || 0.6)),
        by: ws.playerIndex,
      }, ws);
      return;
    }

    if (msg.type === 'toggle_die') {
      if (!isMyTurn || g.phase !== 'selecting') return;
      const idx = Number(msg.index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= g.rolledDice.length) return;

      const pos = g.selectedIndices.indexOf(idx);
      if (pos >= 0) {
        g.selectedIndices.splice(pos, 1);
      } else {
        g.selectedIndices.push(idx);
      }
      broadcastState(room);
      return;
    }

    if (msg.type === 'lock_for_roll') {
      if (!isMyTurn || g.phase !== 'selecting') return;
      const lock = lockSelectionIfNeeded(room);
      if (!lock.ok) {
        sendError(lock.error);
        return;
      }
      g.phase = 'ready';
      g.lastEvent = lock.hotDice
        ? { type: 'hot_dice', by: ws.playerIndex, message: '热骰！6 颗骰子已入盅，请摇骰！' }
        : { type: 'lock', by: ws.playerIndex, message: `${room.players[ws.playerIndex].name} 收好计分骰，准备摇剩余 ${g.remainingCount} 颗` };
      broadcastState(room);
      return;
    }

    if (msg.type === 'roll') {
      if (!isMyTurn) return;
      if (g.phase !== 'ready' && g.phase !== 'selecting') return;

      // If currently in 'selecting', lock selected dice first
      let triggeredHotDice = false;
      if (g.phase === 'selecting') {
        const lock = lockSelectionIfNeeded(room);
        if (!lock.ok) {
          sendError(lock.error);
          return;
        }
        triggeredHotDice = lock.hotDice;
      }

      const rolled = rollDice(g.remainingCount);
      g.rolledDice = rolled;
      g.selectedIndices = [];
      g.hotDice = triggeredHotDice;

      const canScore = Farkle.hasAnyScoringMove(rolled);
      if (!canScore) {
        g.phase = 'farkle';
        g.lastEvent = {
          type: 'farkle',
          by: ws.playerIndex,
          lostScore: g.turnScore,
          message: `${room.players[ws.playerIndex].name} 爆掉了！本回合归零`,
        };
        broadcast(room, { type: 'roll_result', rolled, farkle: true, hotDice: triggeredHotDice, by: ws.playerIndex });
        broadcastState(room);

        clearRoomTimers(room);
        room.farkleTimer = setTimeout(() => {
          if (!rooms.has(room.code) || room.game.phase !== 'farkle') return;
          nextTurn(room, {
            type: 'turn_change',
            message: `轮到 ${room.players[g.currentTurn === 0 ? 1 : 0].name} 掷骰`,
          });
          broadcastState(room);
        }, 2500);
      } else {
        g.phase = 'selecting';
        g.lastEvent = triggeredHotDice
          ? { type: 'hot_dice', by: ws.playerIndex, message: '热骰！6 颗骰子全部重掷！' }
          : { type: 'roll', by: ws.playerIndex, message: `${room.players[ws.playerIndex].name} 掷出了 ${rolled.length} 颗骰子` };
        broadcast(room, { type: 'roll_result', rolled, farkle: false, hotDice: triggeredHotDice, by: ws.playerIndex });
        broadcastState(room);
      }
      return;
    }

    if (msg.type === 'bank') {
      if (!isMyTurn) return;
      if (g.phase !== 'selecting' && !(g.phase === 'ready' && g.turnScore > 0)) return;

      if (g.phase === 'selecting') {
        const lock = lockSelectionIfNeeded(room);
        if (!lock.ok) {
          sendError(lock.error);
          return;
        }
      }

      const banked = g.turnScore;
      const player = room.players[ws.playerIndex];
      player.score += banked;

      if (player.score >= g.targetScore) {
        g.phase = 'gameover';
        g.winner = ws.playerIndex;
        g.turnScore = 0;
        g.lastEvent = {
          type: 'win',
          by: ws.playerIndex,
          score: banked,
          message: `${player.name} 拿下 +${banked} 分，率先达成 ${g.targetScore} 分获胜！`,
        };
        broadcastState(room);
      } else {
        nextTurn(room, {
          type: 'bank',
          by: ws.playerIndex,
          score: banked,
          message: `${player.name} 见好就收，落袋 +${banked} 分`,
        });
        broadcastState(room);
      }
      return;
    }

    if (msg.type === 'rematch') {
      if (room.players.length < 2) return;
      clearRoomTimers(room);
      const newTarget = Farkle.TARGET_OPTIONS.includes(Number(msg.targetScore))
        ? Number(msg.targetScore)
        : g.targetScore;
      room.starterIndex = room.starterIndex === 0 ? 1 : 0;
      room.players.forEach((p) => { p.score = 0; });
      room.game = createInitialGameState(newTarget);
      room.game.phase = 'ready';
      room.game.currentTurn = room.starterIndex;
      room.game.lastEvent = {
        type: 'start',
        message: `新的一局开始！目标 ${newTarget} 分，${room.players[room.starterIndex].name} 先手`,
      };
      broadcastState(room);
      return;
    }
  });

  ws.on('close', () => {
    const code = ws.roomCode;
    if (!code || !rooms.has(code)) return;
    const room = rooms.get(code);
    clearRoomTimers(room);

    const leaver = room.players[ws.playerIndex];
    const remaining = room.players.filter((p) => p.ws !== ws && p.ws && p.ws.readyState === 1);

    if (remaining.length === 0) {
      rooms.delete(code);
    } else {
      broadcast(room, {
        type: 'opponent_left',
        message: `${leaver ? leaver.name : '对手'} 离开了牌桌`,
      }, ws);
      rooms.delete(code);
    }
  });
});

function getLocalIPs() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🎲 天国拯救·法克尔双人联机服务器已启动!`);
  console.log(`   本机访问: http://localhost:${PORT}`);
  const ips = getLocalIPs();
  for (const ip of ips) {
    console.log(`   局域网手机访问: http://${ip}:${PORT}`);
  }
  console.log('');
});
