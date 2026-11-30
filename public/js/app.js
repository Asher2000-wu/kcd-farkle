(function () {
  'use strict';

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

    canvasHost: $('canvas-3d-host'),
    stageContainer: document.querySelector('.stage-container'),
    statusBanner: $('status-banner'),
    dramaticStamp: $('dramatic-stamp'),
    selectionBar: $('selection-bar'),
    selectionText: $('selection-text'),
    turnScoreValue: $('turn-score-value'),

    dualActions: $('dual-actions'),
    btnKeepRoll: $('btn-keep-roll'),
    btnBank: $('btn-bank'),

    rulesModal: $('rules-modal'),
    btnCloseRules: $('btn-close-rules'),
    gameoverModal: $('gameover-modal'),
    gameoverBanner: $('gameover-banner'),
    gameoverDesc: $('gameover-desc'),
    gameoverScores: $('gameover-scores'),
    rematchTargets: $('rematch-targets'),
    btnRematch: $('btn-rematch'),
    btnBackLobby: $('btn-back-lobby'),
    toast: $('toast'),
  };

  // ==================== APP STATE ====================
  // When hosted on GitHub Pages, connect directly to the dedicated Hong Kong WSS backend!
  const REMOTE_WSS_URL = 'wss://farkle.8.218.176.129.sslip.io';
  const USE_P2P =
    location.protocol === 'file:' ||
    new URLSearchParams(location.search).get('p2p') === '1';

  let scene3d = null;
  let mode = null; // 'online' | 'ai'
  let ws = null;
  let wsPingTimer = null;
  let p2p = null;
  let yourIndex = 0;
  let roomState = null;
  let selectedTarget = 4000;
  let rematchTarget = 4000;

  let isRollingAnim = false;
  let isHolding = false;
  let holdTimer = null;
  let maxHoldTimer = null;
  let holdStartTime = 0;
  let lastPointer = null;
  let lastRattleSoundTime = 0;
  let lastRemoteSendTime = 0;
  let remoteSettleTimer = null;
  let stampTimer = null;
  let aiTimers = [];
  let toastTimer = null;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function ensureScene3D() {
    if (!scene3d && typeof TavernScene3D === 'function') {
      scene3d = new TavernScene3D(els.canvasHost, {
        onDieClick: (idx) => handleDieTap(idx),
        onCupPointerDown: (e) => startHoldShake(e),
      });
    }
    if (scene3d && scene3d.resize) {
      requestAnimationFrame(() => scene3d.resize());
    }
    return scene3d;
  }

  function showView(name) {
    Object.keys(views).forEach((k) => {
      views[k].classList.toggle('active', k === name);
    });
    if (name === 'game') {
      ensureScene3D();
    }
  }

  function showToast(msg, duration = 2200) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), duration);
  }

  function showDramaticStamp(text, isHotDice = false, duration = 1800, subtitle = '') {
    els.dramaticStamp.innerHTML = subtitle
      ? `${text}<span class="stamp-sub">${subtitle}</span>`
      : text;
    els.dramaticStamp.className = 'dramatic-stamp' + (isHotDice ? ' hotdice-stamp' : '');
    if (stampTimer) clearTimeout(stampTimer);
    stampTimer = setTimeout(() => {
      els.dramaticStamp.classList.add('hidden');
    }, duration);
  }

  function triggerHotDiceCelebration() {
    showDramaticStamp('HOT DICE!', true, 2100, '🔥 鸿运当头 · 6颗全中再摇一轮！');
    SoundFX.playHotDice();
    if (navigator.vibrate) {
      navigator.vibrate([30, 40, 65]);
    }
    if (els.stageContainer) {
      els.stageContainer.classList.remove('hotdice-glow');
      void els.stageContainer.offsetWidth;
      els.stageContainer.classList.add('hotdice-glow');

      // Spawn celebratory golden sparks drifting up from the board
      for (let i = 0; i < 20; i++) {
        const spark = document.createElement('span');
        spark.className = 'gold-ember';
        spark.style.left = `${15 + Math.random() * 70}%`;
        spark.style.top = `${42 + Math.random() * 28}%`;
        spark.style.setProperty('--dx', `${(Math.random() * 110 - 55).toFixed(0)}px`);
        spark.style.setProperty('--dy', `${-(90 + Math.random() * 130).toFixed(0)}px`);
        spark.style.setProperty('--dur', `${(0.95 + Math.random() * 0.65).toFixed(2)}s`);
        spark.style.animationDelay = `${(Math.random() * 0.25).toFixed(2)}s`;
        els.stageContainer.appendChild(spark);
        setTimeout(() => spark.remove(), 1900);
      }
    }
  }

  function hideDramaticStamp() {
    if (stampTimer) clearTimeout(stampTimer);
    els.dramaticStamp.classList.add('hidden');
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

  // ==================== 3D CUP MOTION & AUDIO ====================
  function driveCupMotion(ax, ay, intensity, playAudio = true) {
    const s = ensureScene3D();
    if (s) s.applyCupMotion(ax, ay, intensity);

    if (playAudio) {
      const now = Date.now();
      const minGap = Math.round(145 - intensity * 85);
      if (now - lastRattleSoundTime >= minGap) {
        lastRattleSoundTime = now;
        SoundFX.playMotionClick(intensity);
      }
    }
  }

  function pulseRemoteCupMotion(ax, ay, intensity = 0.65) {
    const s = ensureScene3D();
    if (s) s.clearRolledDice();
    els.statusBanner.textContent = '对手摇骰中...';
    const useAx = ax || (Math.random() > 0.5 ? 1 : -1) * (6 + intensity * 10);
    const useAy = ay || (Math.random() * 8 - 4);
    driveCupMotion(useAx, useAy, intensity, true);

    if (remoteSettleTimer) clearTimeout(remoteSettleTimer);
    remoteSettleTimer = setTimeout(() => {
      if (scene3d) scene3d.relaxCup();
    }, 340);
  }

  function lockAndPrepareCup() {
    if (!roomState || isRollingAnim) return;
    const g = roomState.game;
    if (g.currentTurn !== yourIndex || g.phase !== 'selecting' || !g.selectionValid) return;
    SoundFX.unlock();
    hideDramaticStamp();

    if (mode === 'online') {
      sendWS({ type: 'lock_for_roll' });
    } else {
      const lock = localLockSelection();
      if (!lock.ok) return;
      g.phase = 'ready';
      g.lastEvent = lock.hotDice
        ? { type: 'hot_dice', by: 0, message: '热骰！6 颗骰子已入盅，请亲自摇骰！' }
        : { type: 'lock', by: 0, message: `已收好计分骰，请摇晃手机或骰盅（剩 ${g.remainingCount} 颗）` };
      if (lock.hotDice) {
        triggerHotDiceCelebration();
      } else {
        SoundFX.playSelect(true);
      }
      renderGame();
    }
  }

  // ==================== HOLD / DRAG-TO-SHAKE ====================
  function clearHoldTimers() {
    if (holdTimer) {
      clearInterval(holdTimer);
      holdTimer = null;
    }
    if (maxHoldTimer) {
      clearTimeout(maxHoldTimer);
      maxHoldTimer = null;
    }
  }

  function startHoldShake(e) {
    if (isHolding || !canLocalPlayerRoll()) return;
    if (e && e.cancelable) e.preventDefault();
    SoundFX.unlock();
    if (ShakeController.permissionState === 'prompt') {
      requestShakePermissionSilent();
    }

    isHolding = true;
    holdStartTime = Date.now();
    lastPointer = e ? { x: e.clientX, y: e.clientY } : null;
    hideDramaticStamp();
    if (scene3d) scene3d.clearRolledDice();
    els.statusBanner.textContent = '晃动骰盅 · 松手开盒';

    driveCupMotion(-9, 5, 0.65, true);
    sendShakePulse(-9, 5, 0.65);

    clearHoldTimers();
    let side = 1;
    holdTimer = setInterval(() => {
      if (!isHolding) {
        clearHoldTimers();
        return;
      }
      side = -side;
      const ax = side * (7 + Math.random() * 5);
      const ay = Math.random() * 6 - 3;
      const intensity = 0.55 + Math.random() * 0.25;
      driveCupMotion(ax, ay, intensity, true);
      sendShakePulse(ax, ay, intensity);
      if (navigator.vibrate) navigator.vibrate(12);
    }, 185);

    // Safety cap: even if a mobile browser swallows pointerup/touchend, never shake forever
    maxHoldTimer = setTimeout(() => {
      if (isHolding) endHoldShake();
    }, 2600);
  }

  function moveHoldShake(e) {
    if (!isHolding || !lastPointer) return;
    const dx = e.clientX - lastPointer.x;
    const dy = e.clientY - lastPointer.y;
    lastPointer = { x: e.clientX, y: e.clientY };

    const speed = Math.sqrt(dx * dx + dy * dy);
    if (speed < 2.5) return;

    const intensity = clamp(speed / 26, 0.25, 1.0);
    const ax = clamp(dx * 0.9, -22, 22);
    const ay = clamp(dy * 0.8, -18, 18);
    driveCupMotion(ax, ay, intensity, true);
    sendShakePulseThrottled(ax, ay, intensity);
  }

  function endHoldShake() {
    if (!isHolding) return;
    isHolding = false;
    lastPointer = null;
    clearHoldTimers();

    const heldMs = Date.now() - holdStartTime;
    if (heldMs < 260) {
      isRollingAnim = true;
      setTimeout(() => { driveCupMotion(12, -5, 0.8, true); sendShakePulse(12, -5, 0.8); }, 130);
      setTimeout(() => { driveCupMotion(-10, 5, 0.72, true); sendShakePulse(-10, 5, 0.72); }, 290);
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
      const s = ensureScene3D();
      isRollingAnim = true;
      hideDramaticStamp();
      if (s && msg.rolled) {
        s.slamAndRoll(msg.rolled, () => {
          isRollingAnim = false;
          renderGame();
          if (msg.farkle) {
            showDramaticStamp('FARKLE!', false, 2000);
            SoundFX.playFarkle();
          } else if (msg.hotDice) {
            triggerHotDiceCelebration();
          }
        });
      } else {
        isRollingAnim = false;
        renderGame();
      }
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
        if (roomState.game.lastEvent && roomState.game.lastEvent.type === 'hot_dice' && prevEvent !== 'hot_dice' && !isRollingAnim) {
          triggerHotDiceCelebration();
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
    if (wsPingTimer) {
      clearInterval(wsPingTimer);
      wsPingTimer = null;
    }

    const wsUrl = location.hostname.endsWith('github.io')
      ? REMOTE_WSS_URL
      : `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`;
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      // Keep-alive heartbeat every 25s so mobile networks/proxies don't drop idle sockets
      wsPingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25000);
      onOpen();
    };
    ws.onerror = () => showToast('连接服务器失败，请稍后重试');
    ws.onclose = () => {
      if (wsPingTimer) {
        clearInterval(wsPingTimer);
        wsPingTimer = null;
      }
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
    isHolding = false;
    clearHoldTimers();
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
    hideDramaticStamp();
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
        lastEvent: { type: 'start', message: '牌局开始！请摇晃手机或骰盅' },
      },
    };
    showView('game');
    if (scene3d) scene3d.clearAllDice();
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
    const s = ensureScene3D();
    isRollingAnim = true;
    if (s) s.syncKeptDice(g.keptDice);

    if (!canScore) {
      g.phase = 'farkle';
      g.lastEvent = {
        type: 'farkle',
        by: g.currentTurn,
        message: `${roomState.players[g.currentTurn].name} 爆掉了！本回合归零`,
      };
      s.slamAndRoll(rolled, () => {
        isRollingAnim = false;
        renderGame();
        showDramaticStamp('FARKLE!', false, 2000);
        SoundFX.playFarkle();
        setAiTimeout(() => {
          localNextTurn(`${roomState.players[g.currentTurn === 0 ? 1 : 0].name} 的回合`);
        }, 2350);
      });
    } else {
      g.phase = 'selecting';
      g.lastEvent = hot
        ? { type: 'hot_dice', by: g.currentTurn, message: '热骰！6 颗骰子全部重掷！' }
        : { type: 'roll', by: g.currentTurn, message: `${roomState.players[g.currentTurn].name} 掷出了 ${rolled.length} 颗骰子` };
      s.slamAndRoll(rolled, () => {
        isRollingAnim = false;
        renderGame();
        if (hot) {
          triggerHotDiceCelebration();
        }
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
    hideDramaticStamp();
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
      }, 1100);
    }, 950);
  }

  // ==================== DIE PICKUP & RENDERING ====================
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
    const s = ensureScene3D();

    // Header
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
        ? '点击骰子拿至木架计分 · 选好后摇一摇或结算'
        : `${roomState.players[g.currentTurn].name} 正在挑选骰子...`;
    } else if (g.phase === 'gameover') {
      els.statusBanner.textContent = g.lastEvent ? g.lastEvent.message : '牌局结束';
    }

    // Sync 3D Scene (Cup + Ledge Kept Dice + Rolled Tray Dice)
    if (s && !isRollingAnim) {
      s.syncKeptDice(g.keptDice);
      if (g.phase === 'ready') {
        s.clearRolledDice();
        s.showCupIdle();
      } else if (g.phase === 'selecting' || g.phase === 'farkle') {
        s.hideCup();
        s.setRolledDiceStatic(g.rolledDice, g.selectedIndices, g.phase === 'farkle');
      }
    }

    // Selection Feedback Strip
    els.selectionBar.className = 'selection-bar';
    if (g.phase === 'farkle') {
      els.selectionBar.classList.add('invalid');
      els.selectionText.textContent = '无任何可计分点数，本轮暂存分作废';
    } else if (g.phase === 'selecting') {
      if (g.selectedIndices.length === 0) {
        els.selectionText.textContent = isMyTurn ? '轻触木盘中的骰子将其拿到上方计分架' : '对手思考中...';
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

    const displayTurnScore = g.turnScore + (g.selectionValid ? g.selectionScore : 0);
    els.turnScoreValue.textContent = displayTurnScore;

    // Permanent Dual Action Buttons (never jump or hide)
    if (g.phase === 'gameover') {
      els.btnKeepRoll.disabled = true;
      els.btnBank.disabled = true;
      showGameOverModal();
      return;
    } else {
      els.gameoverModal.classList.add('hidden');
    }

    const totalBank = g.turnScore + (g.selectionValid ? g.selectionScore : 0);
    const canKeepRoll = isMyTurn && g.phase === 'selecting' && g.selectionValid;
    const canBank =
      isMyTurn &&
      ((g.phase === 'selecting' && g.selectionValid) || (g.phase === 'ready' && g.turnScore > 0));

    els.btnKeepRoll.disabled = !canKeepRoll;
    els.btnKeepRoll.classList.remove('btn-hotdice-ready');
    if (canKeepRoll) {
      const leftAfter = g.rolledDice.length - g.selectedIndices.length;
      if (leftAfter === 0) {
        els.btnKeepRoll.textContent = '🔥 鸿运热骰！6颗全重掷';
        els.btnKeepRoll.classList.add('btn-hotdice-ready');
      } else {
        els.btnKeepRoll.textContent = `继续摇 (剩${leftAfter}颗)`;
      }
    } else {
      els.btnKeepRoll.textContent = isMyTurn && g.phase === 'ready'
        ? `请摇骰 (${g.remainingCount}颗)`
        : '继续摇';
    }

    els.btnBank.disabled = !canBank;
    els.btnBank.textContent = canBank ? `见好就收 (+${totalBank})` : '见好就收';
  }

  function showGameOverModal() {
    const g = roomState.game;
    const isWin = g.winner === yourIndex;
    els.gameoverBanner.textContent = isWin ? 'VICTORY' : 'DEFEAT';
    els.gameoverBanner.className = 'gameover-banner' + (isWin ? '' : ' defeat');
    els.gameoverDesc.textContent = isWin
      ? `你率先达成 ${g.targetScore} 分，赢得本场酒馆骰局！`
      : `${roomState.players[g.winner].name} 率先达成 ${g.targetScore} 分`;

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
    hideDramaticStamp();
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
    if (scene3d) scene3d.clearAllDice();
    roomState = null;
    mode = null;
    els.gameoverModal.classList.add('hidden');
    showView('lobby');
  }

  // ==================== SHAKE SENSOR ====================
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
    hideDramaticStamp();
    if (scene3d) scene3d.clearRolledDice();
    els.statusBanner.textContent = '手摇中 · 停手即落盅开盒';
  };
  ShakeController.onShakeMotion = ({ ax, ay, intensity }) => {
    SoundFX.unlock();
    driveCupMotion(ax, ay, intensity, true);
    sendShakePulseThrottled(ax, ay, intensity);
  };
  ShakeController.onShakeCommit = () => {
    if (!canLocalPlayerRoll()) return;
    commitRollAction();
  };
  ShakeController.onShakeCancel = () => {
    if (scene3d) scene3d.relaxCup();
    if (roomState && roomState.game.phase === 'ready') {
      els.statusBanner.textContent = '你的回合 · 摇晃手机或按住骰盅';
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
      showToast('正在创建联机牌桌...');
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
      showToast('正在连接牌桌...');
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
      showToast('邀请链接已复制，发给好友即可入座！');
    } catch {
      showToast(`房间号：${roomState.code}（可手动复制网址）`);
    }
  });

  els.btnCancelRoom.addEventListener('click', exitToLobby);
  els.btnExitGame.addEventListener('click', exitToLobby);

  window.addEventListener('pointermove', moveHoldShake);
  window.addEventListener('pointerup', endHoldShake);
  window.addEventListener('pointercancel', endHoldShake);
  window.addEventListener('touchend', endHoldShake, { passive: true });
  window.addEventListener('touchcancel', endHoldShake, { passive: true });
  window.addEventListener('blur', endHoldShake);

  els.btnKeepRoll.addEventListener('click', () => {
    lockAndPrepareCup();
  });

  els.btnBank.addEventListener('click', () => {
    if (!roomState || isRollingAnim) return;
    const g = roomState.game;
    const ok =
      g.currentTurn === yourIndex &&
      ((g.phase === 'selecting' && g.selectionValid) || (g.phase === 'ready' && g.turnScore > 0));
    if (!ok) return;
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
      showToast('未获得陀螺仪权限，可按住晃动骰盅');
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
    hideDramaticStamp();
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
    showToast(`已填入邀请房间 ${clean}，点击「入座对战」即可开战`, 3200);
  }
}());
