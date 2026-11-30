(function () {
  'use strict';

  const PIP_MAP = {
    1: [5],
    2: [3, 7],
    3: [3, 5, 7],
    4: [1, 3, 7, 9],
    5: [1, 3, 5, 7, 9],
    6: [1, 3, 4, 6, 7, 9],
  };

  // ==================== DOM REFS ====================
  const $ = (id) => document.getElementById(id);

  const views = {
    lobby: $('lobby-view'),
    waiting: $('waiting-view'),
    game: $('game-view'),
  };

  const els = {
    playerName: $('player-name'),
    lobbyTargets: $('lobby-targets'),
    btnCreateRoom: $('btn-create-room'),
    roomCodeInput: $('room-code-input'),
    btnJoinRoom: $('btn-join-room'),
    btnPlayAi: $('btn-play-ai'),
    btnLobbyRules: $('btn-lobby-rules'),

    waitingRoomCode: $('waiting-room-code'),
    waitingTargetScore: $('waiting-target-score'),
    btnCopyLink: $('btn-copy-link'),
    btnCancelRoom: $('btn-cancel-room'),

    btnExitGame: $('btn-exit-game'),
    roomBadge: $('room-badge'),
    targetDisplay: $('target-display'),
    btnEnableShake: $('btn-enable-shake'),
    btnMute: $('btn-mute'),
    btnRules: $('btn-rules'),

    pcard: [$('pcard-0'), $('pcard-1')],
    pname: [$('pname-0'), $('pname-1')],
    ptag: [$('ptag-0'), $('ptag-1')],
    pscore: [$('pscore-0'), $('pscore-1')],
    pturn: [$('pturn-0'), $('pturn-1')],
    pbar: [$('pbar-0'), $('pbar-1')],

    statusBanner: $('status-banner'),
    cupWrapper: $('cup-wrapper'),
    cupSvg: document.querySelector('.dice-cup-svg'),
    cupShadow: document.querySelector('.cup-shadow'),
    cupPrompt: $('cup-prompt'),
    rolledDiceArea: $('rolled-dice-area'),
    selectionBar: $('selection-bar'),
    selectionText: $('selection-text'),
    keptDiceList: $('kept-dice-list'),
    turnScoreValue: $('turn-score-value'),

    btnRoll: $('btn-roll'),
    dualActions: $('dual-actions'),
    btnKeepRoll: $('btn-keep-roll'),
    btnBank: $('btn-bank'),
    opponentWait: $('opponent-wait'),

    rulesModal: $('rules-modal'),
    btnCloseRules: $('btn-close-rules'),
    gameoverModal: $('gameover-modal'),
    gameoverEmoji: $('gameover-emoji'),
    gameoverTitle: $('gameover-title'),
    gameoverDesc: $('gameover-desc'),
    gameoverScores: $('gameover-scores'),
    rematchTargets: $('rematch-targets'),
    btnRematch: $('btn-rematch'),
    btnBackLobby: $('btn-back-lobby'),
    toast: $('toast'),
  };

  // ==================== APP STATE ====================
  const USE_P2P =
    location.protocol === 'file:' ||
    location.hostname.endsWith('github.io') ||
    new URLSearchParams(location.search).get('p2p') === '1';

  let mode = null; // 'online' | 'ai'
  let ws = null;
  let p2p = null;
  let yourIndex = 0;
  let roomState = null;
  let selectedTarget = 4000;
  let rematchTarget = 4000;

  let isRollingAnim = false;
  let holdTimer = null;
  let holdStartTime = 0;
  let isHolding = false;
  let lastPointer = null;
  let lastRattleSoundTime = 0;
  let lastRemoteSendTime = 0;
  let remoteSettleTimer = null;
  let diceRotations = [];
  let pendingReveal = false;
  let aiTimers = [];
  let toastTimer = null;

  // ==================== SPRING-DAMPER CUP PHYSICS ====================
  const cupPhys = {
    x: 0, y: 0, rot: 0,
    vx: 0, vy: 0, vrot: 0,
    liftY: 0,
    targetLiftY: 0,
    running: false,
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function startCupPhysicsLoop() {
    if (cupPhys.running) return;
    cupPhys.running = true;
    const step = () => {
      if (!cupPhys.running) return;
      const stiffness = 0.2;
      const damping = 0.76;

      cupPhys.vx = (cupPhys.vx - cupPhys.x * stiffness) * damping;
      cupPhys.vy = (cupPhys.vy - cupPhys.y * stiffness) * damping;
      cupPhys.vrot = (cupPhys.vrot - cupPhys.rot * stiffness) * damping;

      cupPhys.x = clamp(cupPhys.x + cupPhys.vx, -46, 46);
      cupPhys.y = clamp(cupPhys.y + cupPhys.vy, -38, 28);
      cupPhys.rot = clamp(cupPhys.rot + cupPhys.vrot, -34, 34);
      cupPhys.liftY += (cupPhys.targetLiftY - cupPhys.liftY) * 0.22;

      if (els.cupSvg) {
        els.cupSvg.style.transform =
          `translate3d(${cupPhys.x.toFixed(1)}px, ${(cupPhys.y + cupPhys.liftY).toFixed(1)}px, 0) rotate(${cupPhys.rot.toFixed(1)}deg)`;
      }
      if (els.cupShadow) {
        const liftFactor = clamp(1 + (cupPhys.y + cupPhys.liftY) / 140, 0.72, 1.08);
        els.cupShadow.style.transform =
          `translate3d(${(cupPhys.x * 0.65).toFixed(1)}px, 60px, 0) scale(${liftFactor.toFixed(2)})`;
        els.cupShadow.style.opacity = clamp(0.5 * liftFactor, 0.24, 0.58).toFixed(2);
      }

      const settled =
        Math.abs(cupPhys.x) < 0.2 &&
        Math.abs(cupPhys.y) < 0.2 &&
        Math.abs(cupPhys.rot) < 0.2 &&
        Math.abs(cupPhys.vx) < 0.15 &&
        Math.abs(cupPhys.vy) < 0.15 &&
        Math.abs(cupPhys.liftY - cupPhys.targetLiftY) < 0.2;

      if (settled && cupPhys.targetLiftY === 0 && !isHolding && !ShakeController.isShaking) {
        cupPhys.running = false;
        if (els.cupSvg) els.cupSvg.style.transform = '';
        if (els.cupShadow) {
          els.cupShadow.style.transform = '';
          els.cupShadow.style.opacity = '';
        }
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function stopCupPhysics() {
    cupPhys.running = false;
    cupPhys.x = cupPhys.y = cupPhys.rot = 0;
    cupPhys.vx = cupPhys.vy = cupPhys.vrot = 0;
    cupPhys.liftY = cupPhys.targetLiftY = 0;
    if (els.cupSvg) els.cupSvg.style.transform = '';
    if (els.cupShadow) {
      els.cupShadow.style.transform = '';
      els.cupShadow.style.opacity = '';
    }
    els.cupWrapper.classList.remove('physics-active');
  }

  function applyCupMotion(ax, ay, intensity, playAudio = true) {
    els.cupWrapper.classList.remove('hidden-cup', 'idle-pulse', 'slamming');
    els.cupWrapper.classList.add('physics-active');
    cupPhys.targetLiftY = -16 - intensity * 10;

    cupPhys.vx += clamp(ax * 2.1, -30, 30);
    cupPhys.vy += clamp(-ay * 1.5, -24, 24);
    cupPhys.vrot += clamp(ax * 1.75, -24, 24);
    startCupPhysicsLoop();

    if (playAudio) {
      const now = Date.now();
      const minGap = Math.round(145 - intensity * 85); // 60ms when hard, 145ms when gentle
      if (now - lastRattleSoundTime >= minGap) {
        lastRattleSoundTime = now;
        SoundFX.playMotionClick(intensity);
      }
    }
  }

  // ==================== HELPERS ====================
  function showView(name) {
    Object.keys(views).forEach((k) => {
      views[k].classList.toggle('active', k === name);
    });
  }

  function showToast(msg, duration = 2200) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), duration);
  }

  function getPlayerName() {
    const val = (els.playerName.value || '').trim();
    if (val) localStorage.setItem('kcd_farkle_name', val);
    return val || '亨利';
  }

  function clearAiTimers() {
    aiTimers.forEach((t) => clearTimeout(t));
    aiTimers = [];
  }

  function setAiTimeout(fn, ms) {
    const id = setTimeout(fn, ms);
    aiTimers.push(id);
    return id;
  }

  function canLocalPlayerRoll() {
    if (!roomState || isRollingAnim) return false;
    const g = roomState.game;
    if (g.currentTurn !== yourIndex) return false;
    if (g.phase === 'ready') return true;
    if (g.phase === 'selecting' && g.selectionValid) return true;
    return false;
  }

  // ==================== CUP ANIMATIONS (KCD PACING) ====================
  function showCupIdle(promptText) {
    stopCupPhysics();
    els.cupWrapper.classList.remove('hidden-cup', 'slamming');
    els.cupWrapper.classList.add('idle-pulse');
    els.cupPrompt.textContent = promptText || '摇晃手机 或 按住晃动骰盅';
  }

  function pulseRemoteCupMotion(ax, ay, intensity = 0.65) {
    els.rolledDiceArea.innerHTML = '';
    els.cupPrompt.textContent = '对手摇骰中...';
    const useAx = ax || (Math.random() > 0.5 ? 1 : -1) * (6 + intensity * 10);
    const useAy = ay || (Math.random() * 8 - 4);
    applyCupMotion(useAx, useAy, intensity, true);

    if (remoteSettleTimer) clearTimeout(remoteSettleTimer);
    remoteSettleTimer = setTimeout(() => {
      cupPhys.targetLiftY = 0;
    }, 320);
  }

  function playSlamAndOpen(diceCount, onOpened) {
    isRollingAnim = true;
    stopCupPhysics();
    els.cupWrapper.classList.remove('hidden-cup', 'idle-pulse');
    els.cupWrapper.classList.add('slamming');
    els.cupPrompt.textContent = '落盅...';
    SoundFX.playCupSlam();

    // Weighty slam (260ms) + dramatic anticipation settle beat (260ms) -> smooth lift & scatter
    setTimeout(() => {
      els.cupPrompt.textContent = '开盅！';
    }, 280);

    setTimeout(() => {
      els.cupWrapper.classList.remove('slamming');
      els.cupWrapper.classList.add('hidden-cup');
      SoundFX.playCupOpen(diceCount);
      pendingReveal = true;
      isRollingAnim = false;
      if (typeof onOpened === 'function') onOpened();
    }, 520);
  }

  function runQuickShakeAndCommit() {
    if (!canLocalPlayerRoll()) return;
    SoundFX.unlock();
    isRollingAnim = true;
    els.rolledDiceArea.innerHTML = '';
    els.cupPrompt.textContent = '摇骰中...';

    // Organic unhurried 4-beat shake (~680ms) before slamming
    const beats = [
      { t: 0,   ax: -12, ay: 6,  int: 0.72 },
      { t: 170, ax: 14,  ay: -5, int: 0.88 },
      { t: 340, ax: -11, ay: 7,  int: 0.82 },
      { t: 510, ax: 9,   ay: -4, int: 0.65 },
    ];
    beats.forEach((b) => {
      setTimeout(() => {
        applyCupMotion(b.ax, b.ay, b.int, true);
        sendShakePulse(b.ax, b.ay, b.int);
      }, b.t);
    });

    setTimeout(() => {
      commitRollAction();
    }, 690);
  }

  // ==================== HOLD / DRAG-TO-SHAKE INTERACTION ====================
  function startHoldShake(e) {
    if (!canLocalPlayerRoll()) return;
    if (e && e.cancelable) e.preventDefault();
    SoundFX.unlock();
    if (ShakeController.permissionState === 'prompt') {
      requestShakePermissionSilent();
    }

    isHolding = true;
    holdStartTime = Date.now();
    lastPointer = e ? { x: e.clientX, y: e.clientY } : null;
    els.rolledDiceArea.innerHTML = '';
    els.cupPrompt.textContent = '晃动或松手开盅';

    applyCupMotion(-9, 5, 0.65, true);
    sendShakePulse(-9, 5, 0.65);

    if (holdTimer) clearInterval(holdTimer);
    let side = 1;
    holdTimer = setInterval(() => {
      if (!isHolding) return;
      // Gentle natural sway while held without dragging
      side = -side;
      const ax = side * (7 + Math.random() * 5);
      const ay = Math.random() * 6 - 3;
      const intensity = 0.55 + Math.random() * 0.25;
      applyCupMotion(ax, ay, intensity, true);
      sendShakePulse(ax, ay, intensity);
      if (navigator.vibrate) navigator.vibrate(12);
    }, 185);
  }

  function moveHoldShake(e) {
    if (!isHolding || !lastPointer) return;
    const dx = e.clientX - lastPointer.x;
    const dy = e.clientY - lastPointer.y;
    lastPointer = { x: e.clientX, y: e.clientY };

    const speed = Math.sqrt(dx * dx + dy * dy);
    if (speed < 2.5) return;

    const intensity = clamp(speed / 26, 0.25, 1.0);
    const ax = clamp(dx * 0.85, -22, 22);
    const ay = clamp(-dy * 0.75, -18, 18);
    applyCupMotion(ax, ay, intensity, true);
    sendShakePulseThrottled(ax, ay, intensity);
  }

  function endHoldShake() {
    if (!isHolding) return;
    isHolding = false;
    lastPointer = null;
    if (holdTimer) {
      clearInterval(holdTimer);
      holdTimer = null;
    }

    const heldMs = Date.now() - holdStartTime;
    if (heldMs < 280) {
      // Quick tap -> run smooth natural 3-beat shake before slamming
      isRollingAnim = true;
      setTimeout(() => { applyCupMotion(12, -5, 0.8, true); sendShakePulse(12, -5, 0.8); }, 130);
      setTimeout(() => { applyCupMotion(-10, 5, 0.72, true); sendShakePulse(-10, 5, 0.72); }, 290);
      setTimeout(() => { commitRollAction(); }, 460);
    } else {
      commitRollAction();
    }
  }

  // ==================== ONLINE TRANSPORT (WS / P2P) ====================
  function handleRemoteMessage(msg) {
    if (!msg) return;

    if (msg.type === 'error') {
      isRollingAnim = false;
      showToast(msg.message);
      return;
    }

    if (msg.type === 'shake_pulse') {
      pulseRemoteCupMotion(msg.ax, msg.ay, msg.intensity || 0.65);
      return;
    }

    if (msg.type === 'roll_result') {
      const count = msg.rolled ? msg.rolled.length : 6;
      diceRotations = Array.from({ length: count }, () => (Math.random() * 14 - 7).toFixed(1) + 'deg');
      playSlamAndOpen(count, () => {
        renderGame();
        if (msg.farkle) {
          setTimeout(() => SoundFX.playFarkle(), 520);
        } else if (msg.hotDice) {
          setTimeout(() => SoundFX.playHotDice(), 340);
        }
      });
      return;
    }

    if (msg.type === 'opponent_left') {
      showToast(msg.message || '对手已离开');
      exitToLobby();
      return;
    }

    if (msg.type === 'state') {
      const prevPhase = roomState ? roomState.game.phase : null;
      const prevEvent = roomState && roomState.game.lastEvent ? roomState.game.lastEvent.type : null;
      yourIndex = msg.yourIndex;
      roomState = msg.state;

      if (roomState.game.phase === 'waiting') {
        els.waitingRoomCode.textContent = roomState.code;
        els.waitingTargetScore.textContent = roomState.game.targetScore;
        showView('waiting');
      } else {
        showView('game');
        if (!isRollingAnim) {
          renderGame();
        }
        if (roomState.game.lastEvent && roomState.game.lastEvent.type === 'bank' && prevEvent !== 'bank') {
          SoundFX.playBank();
        }
        if (roomState.game.phase === 'gameover' && prevPhase !== 'gameover') {
          SoundFX.playWin();
        }
      }
    }
  }

  function connectWS(onOpen) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      onOpen();
      return;
    }
    if (ws) {
      try { ws.close(); } catch {}
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}`);

    ws.onopen = () => onOpen();
    ws.onerror = () => showToast('连接服务器失败，请稍后重试');
    ws.onclose = () => {
      if (mode === 'online' && roomState && roomState.game.phase !== 'gameover') {
        showToast('与服务器断开连接');
      }
    };

    ws.onmessage = (evt) => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch { return; }
      handleRemoteMessage(msg);
    };
  }

  function ensureP2P() {
    if (!p2p) {
      p2p = new P2PTransport(handleRemoteMessage, (errText) => {
        isRollingAnim = false;
        showToast(errText);
      });
    }
    return p2p;
  }

  function sendWS(payload) {
    if (USE_P2P) {
      if (p2p) p2p.send(payload);
      return;
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function sendShakePulse(ax, ay, intensity) {
    if (mode === 'online') {
      sendWS({ type: 'shake_pulse', ax, ay, intensity });
    }
  }

  function sendShakePulseThrottled(ax, ay, intensity) {
    const now = Date.now();
    if (now - lastRemoteSendTime < 75) return;
    lastRemoteSendTime = now;
    sendShakePulse(ax, ay, intensity);
  }

  function commitRollAction() {
    if (mode === 'online') {
      isRollingAnim = true;
      sendWS({ type: 'roll' });
    } else if (mode === 'ai') {
      localRoll();
    }
  }

  // ==================== LOCAL AI MODE ====================
  function startAiMatch(target) {
    mode = 'ai';
    clearAiTimers();
    yourIndex = 0;
    const playerName = getPlayerName();

    roomState = {
      code: '单人',
      players: [
        { index: 0, name: playerName, score: 0, connected: true },
        { index: 1, name: '酒馆老板', score: 0, connected: true },
      ],
      game: {
        targetScore: target,
        phase: 'ready',
        currentTurn: 0,
        remainingCount: 6,
        rolledDice: [],
        selectedIndices: [],
        keptDice: [],
        turnScore: 0,
        hotDice: false,
        winner: null,
        selectionValid: false,
        selectionScore: 0,
        selectionLabels: [],
        lastEvent: { type: 'start', message: '对局开始！请摇骰' },
      },
    };
    showView('game');
    renderGame();
  }

  function updateLocalSelectionEval() {
    const g = roomState.game;
    const vals = g.selectedIndices.map((i) => g.rolledDice[i]).filter(Boolean);
    const res = FarkleRules.evaluateSelection(vals);
    g.selectionValid = res.valid;
    g.selectionScore = res.score;
    g.selectionLabels = res.labels;
  }

  function localLockSelection() {
    const g = roomState.game;
    if (g.phase !== 'selecting') return { ok: true, hotDice: false };
    updateLocalSelectionEval();
    if (!g.selectionValid) return { ok: false };

    const vals = g.selectedIndices.map((i) => g.rolledDice[i]);
    g.turnScore += g.selectionScore;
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
    updateLocalSelectionEval();
    return { ok: true, hotDice: hot };
  }

  function localRoll() {
    const g = roomState.game;
    let hot = false;
    if (g.phase === 'selecting') {
      const lock = localLockSelection();
      if (!lock.ok) {
        isRollingAnim = false;
        showToast('请选择有效的计分骰子');
        return;
      }
      hot = lock.hotDice;
    }

    const rolled = FarkleRules.rollDice(g.remainingCount);
    g.rolledDice = rolled;
    g.selectedIndices = [];
    g.hotDice = hot;
    updateLocalSelectionEval();

    const canScore = FarkleRules.hasAnyScoringMove(rolled);
    diceRotations = rolled.map(() => (Math.random() * 14 - 7).toFixed(1) + 'deg');

    if (!canScore) {
      g.phase = 'farkle';
      g.lastEvent = {
        type: 'farkle',
        by: g.currentTurn,
        message: `${roomState.players[g.currentTurn].name} 爆掉了！本回合归零`,
      };
      playSlamAndOpen(rolled.length, () => {
        renderGame();
        setAiTimeout(() => SoundFX.playFarkle(), 520);
        setAiTimeout(() => {
          localNextTurn(`${roomState.players[g.currentTurn === 0 ? 1 : 0].name} 的回合`);
        }, 2400);
      });
    } else {
      g.phase = 'selecting';
      g.lastEvent = hot
        ? { type: 'hot_dice', by: g.currentTurn, message: '热骰！6 颗骰子全部重掷！' }
        : { type: 'roll', by: g.currentTurn, message: `${roomState.players[g.currentTurn].name} 掷出了 ${rolled.length} 颗骰子` };
      playSlamAndOpen(rolled.length, () => {
        renderGame();
        if (hot) setAiTimeout(() => SoundFX.playHotDice(), 340);
        if (g.currentTurn === 1) {
          runAiDecision();
        }
      });
    }
  }

  function localBank() {
    const g = roomState.game;
    if (g.phase === 'selecting') {
      const lock = localLockSelection();
      if (!lock.ok) return;
    }
    const banked = g.turnScore;
    const p = roomState.players[g.currentTurn];
    p.score += banked;
    SoundFX.playBank();

    if (p.score >= g.targetScore) {
      g.phase = 'gameover';
      g.winner = g.currentTurn;
      g.turnScore = 0;
      g.lastEvent = { type: 'win', by: g.currentTurn, message: `${p.name} 率先达成 ${g.targetScore} 分！` };
      renderGame();
      SoundFX.playWin();
    } else {
      localNextTurn(`${p.name} 见好就收，落袋 +${banked} 分`);
    }
  }

  function localNextTurn(msg) {
    const g = roomState.game;
    g.currentTurn = g.currentTurn === 0 ? 1 : 0;
    g.phase = 'ready';
    g.remainingCount = 6;
    g.rolledDice = [];
    g.selectedIndices = [];
    g.keptDice = [];
    g.turnScore = 0;
    g.hotDice = false;
    g.lastEvent = { type: 'turn_change', message: msg };
    updateLocalSelectionEval();
    renderGame();

    if (g.currentTurn === 1) {
      runAiTurnRoll();
    }
  }

  function runAiTurnRoll() {
    setAiTimeout(() => {
      if (!roomState || roomState.game.currentTurn !== 1 || roomState.game.phase === 'gameover') return;
      els.rolledDiceArea.innerHTML = '';
      pulseRemoteCupMotion(-11, 5, 0.72);
      setAiTimeout(() => pulseRemoteCupMotion(13, -5, 0.85), 190);
      setAiTimeout(() => pulseRemoteCupMotion(-9, 4, 0.75), 390);
      setAiTimeout(() => localRoll(), 640);
    }, 780);
  }

  function runAiDecision() {
    const g = roomState.game;
    const best = FarkleRules.findBestSelection(g.rolledDice);
    if (!best.indices.length) return;

    setAiTimeout(() => {
      if (!roomState || g.currentTurn !== 1 || g.phase !== 'selecting') return;
      g.selectedIndices = best.indices.slice();
      updateLocalSelectionEval();
      SoundFX.playSelect(true);
      renderGame();

      const projectedTurn = g.turnScore + g.selectionScore;
      const aiTotal = roomState.players[1].score + projectedTurn;
      const diceLeft = g.rolledDice.length - g.selectedIndices.length;

      // Decide: bank if winning, or if diceLeft <= 2 and turnScore >= 300, or turnScore >= 750
      const shouldHotRoll = diceLeft === 0;
      const shouldBank =
        !shouldHotRoll &&
        (aiTotal >= g.targetScore ||
          (diceLeft <= 2 && projectedTurn >= 300) ||
          (diceLeft === 3 && projectedTurn >= 550) ||
          projectedTurn >= 800);

      setAiTimeout(() => {
        if (!roomState || g.currentTurn !== 1) return;
        if (shouldBank) {
          localBank();
        } else {
          runAiTurnRoll();
        }
      }, 1050);
    }, 950);
  }

  // ==================== RENDERING ====================
  function createDieElement(val, idx, isSelected, isFarkle, isInteractive, shouldAnimate) {
    const die = document.createElement('div');
    die.className = 'die';
    die.dataset.val = String(val);
    if (isSelected) die.classList.add('selected');
    if (isFarkle) die.classList.add('farkle-die');
    if (!isInteractive) die.classList.add('readonly');
    if (shouldAnimate) {
      die.classList.add('reveal-anim');
      die.style.animationDelay = `${idx * 62}ms`;
    }
    die.style.setProperty('--rot', diceRotations[idx] || '0deg');

    const pips = PIP_MAP[val] || [];
    for (let cell = 1; cell <= 9; cell++) {
      const slot = document.createElement('span');
      if (pips.includes(cell)) slot.className = 'pip';
      die.appendChild(slot);
    }

    if (isInteractive) {
      die.addEventListener('click', () => handleDieTap(idx));
    }
    return die;
  }

  function handleDieTap(idx) {
    if (!roomState || isRollingAnim) return;
    const g = roomState.game;
    if (g.currentTurn !== yourIndex || g.phase !== 'selecting') return;

    SoundFX.unlock();
    const alreadySelected = g.selectedIndices.includes(idx);
    SoundFX.playSelect(!alreadySelected);

    if (mode === 'online') {
      sendWS({ type: 'toggle_die', index: idx });
    } else {
      if (alreadySelected) {
        g.selectedIndices = g.selectedIndices.filter((i) => i !== idx);
      } else {
        g.selectedIndices.push(idx);
      }
      updateLocalSelectionEval();
      renderGame();
    }
  }

  function renderGame() {
    if (!roomState) return;
    const g = roomState.game;
    const isMyTurn = g.currentTurn === yourIndex;

    // Header badges
    els.roomBadge.textContent = mode === 'online' ? `房 ${roomState.code}` : '单人试玩';
    els.targetDisplay.textContent = g.targetScore;

    // Scoreboard
    roomState.players.forEach((p, idx) => {
      els.pname[idx].textContent = p.name;
      els.ptag[idx].textContent = idx === yourIndex ? '你' : (mode === 'ai' ? 'NPC' : '对手');
      els.pscore[idx].textContent = p.score;
      els.pcard[idx].classList.toggle('active-turn', g.currentTurn === idx && g.phase !== 'gameover');

      const pct = Math.min(100, Math.round((p.score / g.targetScore) * 100));
      els.pbar[idx].style.width = `${pct}%`;

      if (g.currentTurn === idx && g.phase !== 'gameover') {
        const liveAdd = g.turnScore + (g.selectionValid ? g.selectionScore : 0);
        els.pturn[idx].textContent = liveAdd > 0 ? `+${liveAdd}` : '';
      } else {
        els.pturn[idx].textContent = '';
      }
    });

    // Status Banner
    els.statusBanner.className = 'status-banner';
    if (g.phase === 'farkle') {
      els.statusBanner.classList.add('farkle');
      els.statusBanner.textContent = g.lastEvent ? g.lastEvent.message : '爆掉了！本回合归零';
    } else if (g.hotDice && g.phase === 'selecting') {
      els.statusBanner.classList.add('hotdice');
      els.statusBanner.textContent = '🔥 热骰！6 颗全部重掷！';
    } else if (g.phase === 'ready') {
      els.statusBanner.textContent = isMyTurn
        ? (g.turnScore > 0 ? `你的回合 · 剩余 ${g.remainingCount} 颗骰子` : '你的回合 · 摇晃手机或按住骰盅')
        : `轮到 ${roomState.players[g.currentTurn].name} 掷骰`;
    } else if (g.phase === 'selecting') {
      els.statusBanner.textContent = isMyTurn
        ? '点击挑选计分骰子，选好后摇一摇或见好就收'
        : `${roomState.players[g.currentTurn].name} 正在挑选骰子...`;
    } else if (g.phase === 'gameover') {
      els.statusBanner.textContent = g.lastEvent ? g.lastEvent.message : '对局结束';
    }

    // Cup visibility & Rolled Dice
    if (g.phase === 'ready') {
      els.rolledDiceArea.innerHTML = '';
      showCupIdle(isMyTurn ? '摇晃手机 或 按住骰盅' : `等待 ${roomState.players[g.currentTurn].name} 摇骰`);
    } else if (g.phase === 'selecting' || g.phase === 'farkle') {
      els.cupWrapper.classList.add('hidden-cup');
      els.cupWrapper.classList.remove('idle-pulse', 'shaking', 'slamming');

      const animateNow = pendingReveal;
      pendingReveal = false;

      els.rolledDiceArea.innerHTML = '';
      const interactive = isMyTurn && g.phase === 'selecting';
      g.rolledDice.forEach((val, idx) => {
        const dieEl = createDieElement(
          val,
          idx,
          g.selectedIndices.includes(idx),
          g.phase === 'farkle',
          interactive,
          animateNow
        );
        els.rolledDiceArea.appendChild(dieEl);
      });
    }

    // Selection Feedback Bar
    els.selectionBar.className = 'selection-bar';
    if (g.phase === 'farkle') {
      els.selectionBar.classList.add('invalid');
      els.selectionText.textContent = '无任何可计分点数，本回合暂存分作废';
    } else if (g.phase === 'selecting') {
      if (g.selectedIndices.length === 0) {
        els.selectionText.textContent = isMyTurn ? '点击上方骰子选择计分组合' : '对手思考中...';
      } else if (g.selectionValid) {
        els.selectionBar.classList.add('valid');
        els.selectionText.textContent = `${g.selectionLabels.join(' + ')} = +${g.selectionScore}`;
      } else {
        els.selectionBar.classList.add('invalid');
        els.selectionText.textContent = '包含无效骰子（仅1、5、三条及以上、顺子计分）';
      }
    } else {
      els.selectionText.textContent = g.lastEvent && g.lastEvent.type === 'bank'
        ? g.lastEvent.message
        : `目标 ${g.targetScore} 分 · 先达标者获胜`;
    }

    // Kept Dice Tray
    els.keptDiceList.innerHTML = '';
    if (g.keptDice.length === 0) {
      const empty = document.createElement('span');
      empty.style.fontSize = '12px';
      empty.style.color = 'rgba(184,165,141,0.5)';
      empty.textContent = '暂无';
      els.keptDiceList.appendChild(empty);
    } else {
      g.keptDice.forEach((val) => {
        const m = document.createElement('span');
        m.className = 'mini-die';
        m.dataset.val = String(val);
        m.textContent = String(val);
        els.keptDiceList.appendChild(m);
      });
    }
    const displayTurnScore = g.turnScore + (g.selectionValid ? g.selectionScore : 0);
    els.turnScoreValue.textContent = displayTurnScore;

    // Bottom Action Bar
    els.btnRoll.classList.add('hidden');
    els.dualActions.classList.add('hidden');
    els.opponentWait.classList.add('hidden');

    if (g.phase === 'gameover') {
      showGameOverModal();
      return;
    } else {
      els.gameoverModal.classList.add('hidden');
    }

    if (!isMyTurn) {
      els.opponentWait.classList.remove('hidden');
      els.opponentWait.textContent = `等待 ${roomState.players[g.currentTurn].name} 操作...`;
    } else if (g.phase === 'ready') {
      els.btnRoll.classList.remove('hidden');
      els.btnRoll.textContent = `按住摇骰 / 点击速摇 (${g.remainingCount}颗)`;
    } else if (g.phase === 'selecting') {
      els.dualActions.classList.remove('hidden');
      const leftAfter = g.rolledDice.length - g.selectedIndices.length;
      const totalBank = g.turnScore + (g.selectionValid ? g.selectionScore : 0);

      els.btnKeepRoll.disabled = !g.selectionValid;
      els.btnKeepRoll.textContent = g.selectionValid
        ? (leftAfter === 0 ? '🔥 热骰！6颗重掷' : `继续摇 (剩${leftAfter}颗)`)
        : '继续摇';

      els.btnBank.disabled = !g.selectionValid;
      els.btnBank.textContent = g.selectionValid ? `见好就收 (+${totalBank})` : '见好就收';
    } else if (g.phase === 'farkle') {
      els.opponentWait.classList.remove('hidden');
      els.opponentWait.textContent = '爆掉了！即将切换回合...';
    }
  }

  function showGameOverModal() {
    const g = roomState.game;
    const isWin = g.winner === yourIndex;
    els.gameoverEmoji.textContent = isWin ? '🏆' : '🍺';
    els.gameoverTitle.textContent = isWin ? '酒馆胜者！' : '惜败一局';
    els.gameoverDesc.textContent = isWin
      ? `你率先达到 ${g.targetScore} 分，赢得牌局！`
      : `${roomState.players[g.winner].name} 率先达到 ${g.targetScore} 分`;

    els.gameoverScores.innerHTML = roomState.players
      .map(
        (p) =>
          `<div class="go-score-item"><span>${p.name}</span><strong>${p.score}</strong></div>`
      )
      .join('');

    rematchTarget = g.targetScore;
    syncPillSelection(els.rematchTargets, rematchTarget);
    els.gameoverModal.classList.remove('hidden');
  }

  function exitToLobby() {
    clearAiTimers();
    isHolding = false;
    isRollingAnim = false;
    if (holdTimer) clearInterval(holdTimer);
    if (ws) {
      try { ws.close(); } catch {}
      ws = null;
    }
    if (p2p) {
      try { p2p.close(); } catch {}
      p2p = null;
    }
    roomState = null;
    mode = null;
    els.gameoverModal.classList.add('hidden');
    showView('lobby');
  }

  // ==================== SHAKE SENSOR SETUP ====================
  function updateShakeButton() {
    if (ShakeController.permissionState === 'prompt') {
      els.btnEnableShake.classList.remove('hidden');
    } else {
      els.btnEnableShake.classList.add('hidden');
    }
  }

  async function requestShakePermissionSilent() {
    const state = await ShakeController.requestPermission();
    updateShakeButton();
    if (state === 'granted') {
      showToast('已开启手机摇一摇！');
    }
  }

  ShakeController.canShake = () => canLocalPlayerRoll();
  ShakeController.onShakeStart = () => {
    SoundFX.unlock();
    els.rolledDiceArea.innerHTML = '';
    els.cupPrompt.textContent = '继续摇晃，停手即开盅';
  };
  ShakeController.onShakeMotion = ({ ax, ay, intensity }) => {
    SoundFX.unlock();
    applyCupMotion(ax, ay, intensity, true);
    sendShakePulseThrottled(ax, ay, intensity);
  };
  ShakeController.onShakeCommit = () => {
    if (!canLocalPlayerRoll()) return;
    commitRollAction();
  };
  ShakeController.onShakeCancel = () => {
    cupPhys.targetLiftY = 0;
    if (roomState && roomState.game.phase === 'ready') {
      els.cupPrompt.textContent = '摇晃手机 或 按住晃动骰盅';
    }
  };

  if (ShakeController.permissionState === 'granted') {
    ShakeController.start();
  }
  updateShakeButton();

  // ==================== EVENT LISTENERS ====================
  function syncPillSelection(container, value) {
    container.querySelectorAll('.pill').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.target) === Number(value));
    });
  }

  els.lobbyTargets.addEventListener('click', (e) => {
    const btn = e.target.closest('.pill');
    if (!btn) return;
    selectedTarget = Number(btn.dataset.target);
    syncPillSelection(els.lobbyTargets, selectedTarget);
  });

  els.rematchTargets.addEventListener('click', (e) => {
    const btn = e.target.closest('.pill');
    if (!btn) return;
    rematchTarget = Number(btn.dataset.target);
    syncPillSelection(els.rematchTargets, rematchTarget);
  });

  els.btnCreateRoom.addEventListener('click', () => {
    SoundFX.unlock();
    if (ShakeController.permissionState === 'prompt') requestShakePermissionSilent();
    mode = 'online';
    if (USE_P2P) {
      showToast('正在创建联机房间...');
      ensureP2P().createRoom(getPlayerName(), selectedTarget);
    } else {
      connectWS(() => {
        sendWS({ type: 'create_room', name: getPlayerName(), targetScore: selectedTarget });
      });
    }
  });

  els.btnJoinRoom.addEventListener('click', () => {
    const code = (els.roomCodeInput.value || '').trim().toUpperCase();
    if (code.length < 4) {
      showToast('请输入4位房间号');
      return;
    }
    SoundFX.unlock();
    if (ShakeController.permissionState === 'prompt') requestShakePermissionSilent();
    mode = 'online';
    if (USE_P2P) {
      showToast('正在连接房间...');
      ensureP2P().joinRoom(code, getPlayerName());
    } else {
      connectWS(() => {
        sendWS({ type: 'join_room', code, name: getPlayerName() });
      });
    }
  });

  els.btnPlayAi.addEventListener('click', () => {
    SoundFX.unlock();
    if (ShakeController.permissionState === 'prompt') requestShakePermissionSilent();
    startAiMatch(selectedTarget);
  });

  els.btnCopyLink.addEventListener('click', async () => {
    if (!roomState) return;
    const url = `${location.origin}${location.pathname}?room=${roomState.code}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('邀请链接已复制，发给好友即可开玩！');
    } catch {
      showToast(`房间号：${roomState.code}（可手动复制网址）`);
    }
  });

  els.btnCancelRoom.addEventListener('click', exitToLobby);
  els.btnExitGame.addEventListener('click', exitToLobby);

  // Hold / drag-to-shake on both Cup and Roll button
  [els.cupWrapper, els.btnRoll].forEach((target) => {
    target.addEventListener('pointerdown', startHoldShake);
  });
  window.addEventListener('pointermove', moveHoldShake);
  window.addEventListener('pointerup', endHoldShake);
  window.addEventListener('pointercancel', endHoldShake);

  els.btnKeepRoll.addEventListener('click', () => {
    if (!canLocalPlayerRoll()) return;
    runQuickShakeAndCommit();
  });

  els.btnBank.addEventListener('click', () => {
    if (!roomState || isRollingAnim) return;
    const g = roomState.game;
    if (g.currentTurn !== yourIndex || !g.selectionValid) return;
    SoundFX.unlock();
    if (mode === 'online') {
      sendWS({ type: 'bank' });
    } else {
      localBank();
    }
  });

  els.btnEnableShake.addEventListener('click', async () => {
    const res = await ShakeController.requestPermission();
    updateShakeButton();
    if (res === 'granted') {
      showToast('摇一摇已开启！摇晃手机即可摇骰');
    } else {
      showToast('未获得陀螺仪权限，可长按骰盅摇骰');
    }
  });

  els.btnMute.addEventListener('click', () => {
    SoundFX.setMuted(!SoundFX.muted);
    els.btnMute.textContent = SoundFX.muted ? '🔇' : '🔊';
  });

  const openRules = () => els.rulesModal.classList.remove('hidden');
  const closeRules = () => els.rulesModal.classList.add('hidden');
  els.btnRules.addEventListener('click', openRules);
  els.btnLobbyRules.addEventListener('click', openRules);
  els.btnCloseRules.addEventListener('click', closeRules);
  els.rulesModal.addEventListener('click', (e) => {
    if (e.target === els.rulesModal) closeRules();
  });

  els.btnRematch.addEventListener('click', () => {
    SoundFX.unlock();
    if (mode === 'online') {
      sendWS({ type: 'rematch', targetScore: rematchTarget });
    } else {
      startAiMatch(rematchTarget);
    }
  });

  els.btnBackLobby.addEventListener('click', exitToLobby);

  // ==================== INIT ====================
  const savedName = localStorage.getItem('kcd_farkle_name');
  if (savedName) els.playerName.value = savedName;

  const params = new URLSearchParams(location.search);
  const urlRoom = params.get('room');
  if (urlRoom) {
    const clean = urlRoom.trim().toUpperCase().slice(0, 4);
    els.roomCodeInput.value = clean;
    showToast(`已填入邀请房间 ${clean}，点击「加入房间」即可开战`, 3200);
  }
}());
