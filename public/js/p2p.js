// Serverless WebRTC P2P Multiplayer Transport (PeerJS) for GitHub Pages
(function (root) {
  'use strict';

  const PEER_PREFIX = 'kcd-farkle-v1-';

  function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function rollDice(count) {
    return root.FarkleRules.rollDice(count);
  }

  class P2PTransport {
    constructor(onMessage, onError) {
      this.onMessage = onMessage;
      this.onError = onError;
      this.peer = null;
      this.conn = null;
      this.isHost = false;
      this.room = null;
      this.farkleTimer = null;
    }

    close() {
      if (this.farkleTimer) {
        clearTimeout(this.farkleTimer);
        this.farkleTimer = null;
      }
      if (this.conn) {
        try { this.conn.close(); } catch {}
        this.conn = null;
      }
      if (this.peer) {
        try { this.peer.destroy(); } catch {}
        this.peer = null;
      }
      this.room = null;
    }

    _ensurePeerLib() {
      if (typeof root.Peer !== 'function') {
        this.onError('联机组件加载中，请稍候重试');
        return false;
      }
      return true;
    }

    // ==================== HOST SIDE ====================
    createRoom(name, targetScore) {
      if (!this._ensurePeerLib()) return;
      this.close();
      this.isHost = true;

      const code = generateRoomCode();
      const target = root.FarkleRules.TARGET_OPTIONS.includes(Number(targetScore))
        ? Number(targetScore)
        : 4000;

      this.room = {
        code,
        starterIndex: 0,
        players: [{ name: name || '酒馆客1', score: 0, connected: true }],
        game: {
          targetScore: target,
          phase: 'waiting',
          currentTurn: 0,
          remainingCount: 6,
          rolledDice: [],
          selectedIndices: [],
          keptDice: [],
          turnScore: 0,
          hotDice: false,
          winner: null,
          lastEvent: null,
        },
      };

      this.peer = new root.Peer(PEER_PREFIX + code, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' },
          ],
        },
      });

      this.peer.on('open', () => {
        this._emitState();
      });

      this.peer.on('connection', (conn) => {
        if (this.conn && this.conn.open) {
          conn.on('open', () => {
            conn.send({ type: 'error', message: '房间已满，无法加入' });
            setTimeout(() => conn.close(), 300);
          });
          return;
        }
        this.conn = conn;
        conn.on('data', (msg) => {
          this._handleAction(1, msg);
        });
        conn.on('close', () => {
          if (this.room && this.room.players[1]) {
            this.onMessage({
              type: 'opponent_left',
              message: `${this.room.players[1].name} 离开了牌桌`,
            });
          }
        });
      });

      this.peer.on('error', (err) => {
        if (err && err.type === 'unavailable-id') {
          this.createRoom(name, targetScore);
          return;
        }
        this.onError('创建联机房间失败，请检查网络后重试');
      });
    }

    // ==================== GUEST SIDE ====================
    joinRoom(code, name) {
      if (!this._ensurePeerLib()) return;
      this.close();
      this.isHost = false;
      const cleanCode = String(code || '').trim().toUpperCase();

      this.peer = new root.Peer({
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' },
          ],
        },
      });

      let connected = false;
      const timeoutId = setTimeout(() => {
        if (!connected) {
          this.onError('连接超时：请确认房间号正确或房主在线');
          this.close();
        }
      }, 9000);

      this.peer.on('open', () => {
        this.conn = this.peer.connect(PEER_PREFIX + cleanCode, { reliable: true });
        this.conn.on('open', () => {
          connected = true;
          clearTimeout(timeoutId);
          this.conn.send({ type: 'join_room', code: cleanCode, name: name || '酒馆客2' });
        });
        this.conn.on('data', (msg) => {
          this.onMessage(msg);
        });
        this.conn.on('close', () => {
          if (connected) {
            this.onMessage({ type: 'opponent_left', message: '房主已离开牌桌' });
          }
        });
        this.conn.on('error', () => {
          clearTimeout(timeoutId);
          this.onError('连接房间失败');
        });
      });

      this.peer.on('error', (err) => {
        clearTimeout(timeoutId);
        if (err && err.type === 'peer-unavailable') {
          this.onError('房间不存在，请检查4位房间号');
        } else {
          this.onError('联机服务连接失败，请重试');
        }
      });
    }

    // ==================== UNIFIED SEND ====================
    send(msg) {
      if (this.isHost) {
        this._handleAction(0, msg);
      } else if (this.conn && this.conn.open) {
        this.conn.send(msg);
      }
    }

    // ==================== HOST GAME STATE MACHINE ====================
    _sanitizeState() {
      const g = this.room.game;
      const vals = g.selectedIndices.map((i) => g.rolledDice[i]).filter(Boolean);
      const ev = root.FarkleRules.evaluateSelection(vals);
      return {
        code: this.room.code,
        players: this.room.players.map((p, idx) => ({
          index: idx,
          name: p.name,
          score: p.score,
          connected: true,
        })),
        game: {
          ...g,
          selectionValid: ev.valid,
          selectionScore: ev.score,
          selectionLabels: ev.labels,
        },
      };
    }

    _emitState() {
      const state = this._sanitizeState();
      this.onMessage({ type: 'state', yourIndex: 0, state });
      if (this.conn && this.conn.open) {
        this.conn.send({ type: 'state', yourIndex: 1, state });
      }
    }

    _emitBoth(payload) {
      this.onMessage(payload);
      if (this.conn && this.conn.open) {
        this.conn.send(payload);
      }
    }

    _emitOther(fromIndex, payload) {
      if (fromIndex === 0) {
        if (this.conn && this.conn.open) this.conn.send(payload);
      } else {
        this.onMessage(payload);
      }
    }

    _nextTurn(reasonEvent) {
      const g = this.room.game;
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

    _lockSelection() {
      const g = this.room.game;
      if (g.phase !== 'selecting') return { ok: true, hotDice: false };
      const vals = g.selectedIndices.map((i) => g.rolledDice[i]);
      const res = root.FarkleRules.evaluateSelection(vals);
      if (!res.valid) return { ok: false };

      g.turnScore += res.score;
      g.keptDice = g.keptDice.concat(vals);
      const left = g.rolledDice.length - g.selectedIndices.length;

      let hot = false;
      if (left === 0) {
        g.remainingCount = 6;
        g.keptDice = [];
        g.hotDice = true;
        hot = true;
      } else {
        g.remainingCount = left;
        g.hotDice = false;
      }
      g.rolledDice = [];
      g.selectedIndices = [];
      return { ok: true, hotDice: hot };
    }

    _handleAction(playerIndex, msg) {
      if (!this.room || !msg) return;
      const g = this.room.game;

      if (msg.type === 'join_room' && playerIndex === 1) {
        const guestName = String(msg.name || '酒馆客2').trim().slice(0, 12) || '酒馆客2';
        this.room.players[1] = { name: guestName, score: 0, connected: true };
        g.phase = 'ready';
        g.currentTurn = 0;
        g.lastEvent = { type: 'start', message: `${guestName} 加入了牌桌，对局开始！` };
        this._emitState();
        return;
      }

      if (msg.type === 'rematch') {
        if (this.room.players.length < 2) return;
        if (this.farkleTimer) clearTimeout(this.farkleTimer);
        const newTarget = root.FarkleRules.TARGET_OPTIONS.includes(Number(msg.targetScore))
          ? Number(msg.targetScore)
          : g.targetScore;
        this.room.starterIndex = this.room.starterIndex === 0 ? 1 : 0;
        this.room.players.forEach((p) => { p.score = 0; });
        this.room.game = {
          targetScore: newTarget,
          phase: 'ready',
          currentTurn: this.room.starterIndex,
          remainingCount: 6,
          rolledDice: [],
          selectedIndices: [],
          keptDice: [],
          turnScore: 0,
          hotDice: false,
          winner: null,
          lastEvent: {
            type: 'start',
            message: `新的一局开始！目标 ${newTarget} 分，${this.room.players[this.room.starterIndex].name} 先手`,
          },
        };
        this._emitState();
        return;
      }

      if (playerIndex !== g.currentTurn) return;

      if (msg.type === 'shake_pulse') {
        if (g.phase !== 'ready' && g.phase !== 'selecting') return;
        this._emitOther(playerIndex, {
          type: 'shake_pulse',
          ax: Math.max(-25, Math.min(25, Number(msg.ax) || 0)),
          ay: Math.max(-25, Math.min(25, Number(msg.ay) || 0)),
          intensity: Math.min(1, Math.max(0.15, Number(msg.intensity) || 0.6)),
          by: playerIndex,
        });
        return;
      }

      if (msg.type === 'toggle_die') {
        if (g.phase !== 'selecting') return;
        const idx = Number(msg.index);
        if (!Number.isInteger(idx) || idx < 0 || idx >= g.rolledDice.length) return;
        const pos = g.selectedIndices.indexOf(idx);
        if (pos >= 0) g.selectedIndices.splice(pos, 1);
        else g.selectedIndices.push(idx);
        this._emitState();
        return;
      }

      if (msg.type === 'lock_for_roll') {
        if (g.phase !== 'selecting') return;
        const lock = this._lockSelection();
        if (!lock.ok) return;
        g.phase = 'ready';
        g.lastEvent = lock.hotDice
          ? { type: 'hot_dice', by: playerIndex, message: '热骰！6 颗骰子已入盅，请摇骰！' }
          : { type: 'lock', by: playerIndex, message: `${this.room.players[playerIndex].name} 收好计分骰，准备摇剩余 ${g.remainingCount} 颗` };
        this._emitState();
        return;
      }

      if (msg.type === 'roll') {
        if (g.phase !== 'ready' && g.phase !== 'selecting') return;
        let hot = false;
        if (g.phase === 'selecting') {
          const lock = this._lockSelection();
          if (!lock.ok) return;
          hot = lock.hotDice;
        }
        const rolled = rollDice(g.remainingCount);
        g.rolledDice = rolled;
        g.selectedIndices = [];
        g.hotDice = hot;

        const canScore = root.FarkleRules.hasAnyScoringMove(rolled);
        if (!canScore) {
          g.phase = 'farkle';
          g.lastEvent = {
            type: 'farkle',
            by: playerIndex,
            message: `${this.room.players[playerIndex].name} 爆掉了！本回合归零`,
          };
          this._emitBoth({ type: 'roll_result', rolled, farkle: true, hotDice: hot, by: playerIndex });
          this._emitState();

          if (this.farkleTimer) clearTimeout(this.farkleTimer);
          this.farkleTimer = setTimeout(() => {
            if (!this.room || this.room.game.phase !== 'farkle') return;
            this._nextTurn({
              type: 'turn_change',
              message: `轮到 ${this.room.players[g.currentTurn === 0 ? 1 : 0].name} 掷骰`,
            });
            this._emitState();
          }, 2500);
        } else {
          g.phase = 'selecting';
          g.lastEvent = hot
            ? { type: 'hot_dice', by: playerIndex, message: '热骰！6 颗骰子全部重掷！' }
            : { type: 'roll', by: playerIndex, message: `${this.room.players[playerIndex].name} 掷出了 ${rolled.length} 颗骰子` };
          this._emitBoth({ type: 'roll_result', rolled, farkle: false, hotDice: hot, by: playerIndex });
          this._emitState();
        }
        return;
      }

      if (msg.type === 'bank') {
        if (g.phase !== 'selecting' && !(g.phase === 'ready' && g.turnScore > 0)) return;
        if (g.phase === 'selecting') {
          const lock = this._lockSelection();
          if (!lock.ok) return;
        }
        const banked = g.turnScore;
        const p = this.room.players[playerIndex];
        p.score += banked;

        if (p.score >= g.targetScore) {
          g.phase = 'gameover';
          g.winner = playerIndex;
          g.turnScore = 0;
          g.lastEvent = {
            type: 'win',
            by: playerIndex,
            score: banked,
            message: `${p.name} 拿下 +${banked} 分，率先达成 ${g.targetScore} 分获胜！`,
          };
          this._emitState();
        } else {
          this._nextTurn({
            type: 'bank',
            by: playerIndex,
            score: banked,
            message: `${p.name} 见好就收，落袋 +${banked} 分`,
          });
          this._emitState();
        }
      }
    }
  }

  root.P2PTransport = P2PTransport;
}(window));
