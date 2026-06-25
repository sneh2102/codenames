/* ===================== INIT ===================== */
const params     = new URLSearchParams(window.location.search);
const mode       = params.get('mode');
const roomParam  = params.get('room');
const playerName = sessionStorage.getItem('playerName') || 'Anonymous';

if (!mode && !roomParam) window.location.href = '/';

const socket = io();
let state     = null;
let myId      = null;
let timerRAF  = null;  // requestAnimationFrame handle for timer countdown

/* ===================== CONNECTION ===================== */
socket.on('connect', () => {
  myId = socket.id;
  if (mode === 'create') {
    socket.emit('create-room', { playerName });
  } else {
    const code = (roomParam || '').toUpperCase();
    if (!code) { window.location.href = '/'; return; }
    socket.emit('join-room', { roomCode: code, playerName });
  }
});

socket.on('room-created', ({ roomCode }) => {
  history.replaceState({}, '', `/game.html?room=${roomCode}`);
  setText('lobbyRoomCode', roomCode);
  setText('gameRoomCode', roomCode);
  showSection('lobbySection');
});

socket.on('room-joined', ({ roomCode }) => {
  setText('lobbyRoomCode', roomCode);
  setText('gameRoomCode', roomCode);
  showSection('lobbySection');
});

socket.on('game-state', (s) => {
  state = s;
  myId  = socket.id;
  render(s);
});

socket.on('error', ({ message }) => showToast(message, true));

/* ===================== RENDER ROUTER ===================== */
function render(s) {
  setText('gameRoomCode', s.roomCode);
  setText('lobbyRoomCode', s.roomCode);

  if (s.phase === 'lobby') {
    stopTimer();
    showSection('lobbySection');
    renderLobby(s);
  } else {
    showSection('gameSection');
    renderHeader(s);
    renderSideScores(s);
    renderBoard(s);
    renderClueBar(s);
    renderActionBar(s);
    renderGameSidebar(s);
    renderTimer(s);
    syncVideoButtons();
  }

  if (s.phase === 'gameover') renderGameOver(s);
  else hide('gameOverOverlay');
}

/* ===================== LOBBY ===================== */
function renderLobby(s) {
  // Build roster maps
  const groups = {
    'red-spymaster': [], 'red-operative': [],
    'blue-spymaster': [], 'blue-operative': [],
  };
  s.players.forEach(p => {
    const key = `${p.team}-${p.role}`;
    if (groups[key]) groups[key].push(p);
  });

  const myInfo = s.players.find(p => p.id === myId);

  // Update each role button
  document.querySelectorAll('.role-btn').forEach(btn => {
    const { team, role } = btn.dataset;
    const key = `${team}-${role}`;
    const members = groups[key] || [];
    const imHere  = members.some(p => p.id === myId);
    const full    = role === 'spymaster' ? members.length >= 1 : members.length >= 4;
    const blocked = !imHere && full;

    btn.className = 'role-btn';
    if (imHere) btn.classList.add(team === 'red' ? 'active-red' : 'active-blue');
    btn.disabled = blocked;
  });

  // Render rosters
  Object.keys(groups).forEach(key => {
    const el = document.getElementById(`roster-${key}`);
    if (!el) return;
    el.innerHTML = '';
    groups[key].forEach(p => {
      const chip = document.createElement('span');
      chip.className = 'roster-chip' + (p.id === myId ? ' me' : '');
      chip.textContent = p.name + (p.id === myId ? ' (you)' : '');
      el.appendChild(chip);
    });
  });

  // Player list
  const pEl = document.getElementById('lobbyPlayers');
  pEl.innerHTML = '';
  s.players.forEach(p => pEl.appendChild(makePlayerRow(p, p.id === myId)));
}

document.querySelectorAll('.role-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.disabled) return;
    socket.emit('choose-role', { team: btn.dataset.team, role: btn.dataset.role });
  });
});

document.getElementById('startBtn').addEventListener('click', () => {
  const timers = {
    spymaster: parseInt(document.getElementById('spyTimer').value, 10) || 0,
    operative: parseInt(document.getElementById('opTimer').value,  10) || 0,
  };
  socket.emit('start-game', { timers });
});

document.getElementById('copyBtn').addEventListener('click', () => {
  const code = document.getElementById('lobbyRoomCode').textContent.trim();
  navigator.clipboard.writeText(code).then(() => showToast('Room code copied!'));
});

/* ===================== HEADER ===================== */
function renderHeader(s) {
  const pill = document.getElementById('turnPill');
  if (s.phase === 'gameover') {
    pill.textContent = `${s.winner.toUpperCase()} WINS!`;
    pill.className = 'turn-pill gameover';
  } else {
    const phase = s.phase === 'clue' ? 'SPYMASTER' : 'OPERATIVES';
    pill.textContent = `${s.currentTeam.toUpperCase()}'S ${phase}`;
    pill.className = `turn-pill ${s.currentTeam}`;
  }

  const tag = document.getElementById('myRoleTag');
  if (s.myInfo?.team && s.myInfo?.role) {
    tag.textContent = `${s.myInfo.name} · ${s.myInfo.team} ${s.myInfo.role}`;
    tag.className = `my-role-tag ${s.myInfo.team}`;
  } else {
    tag.textContent = '';
    tag.className = 'my-role-tag';
  }
}

/* ===================== SIDE SCORES ===================== */
function renderSideScores(s) {
  const redLeft  = Math.max(0, s.scores.redTotal  - s.scores.red);
  const blueLeft = Math.max(0, s.scores.blueTotal - s.scores.blue);
  setText('redRemaining',  redLeft);
  setText('blueRemaining', blueLeft);
  setText('mScoreRed',  redLeft);
  setText('mScoreBlue', blueLeft);

  const isRed  = s.currentTeam === 'red'  && s.phase !== 'gameover';
  const isBlue = s.currentTeam === 'blue' && s.phase !== 'gameover';
  document.getElementById('redSide').className  = 'side-score red-side'  + (isRed  ? ' active' : '');
  document.getElementById('blueSide').className = 'side-score blue-side' + (isBlue ? ' active' : '');
}

/* ===================== TIMER ===================== */
function renderTimer(s) {
  const wrap  = document.getElementById('timerBarWrap');
  const fill  = document.getElementById('timerBarFill');
  const count = document.getElementById('timerCountdown');

  stopTimer();

  if (!s.timerEnds || s.phase === 'gameover') {
    wrap.classList.add('hidden');
    return;
  }

  const totalDur = s.phase === 'clue'
    ? (s.timers?.spymaster || 60)
    : (s.timers?.operative || 90);

  wrap.classList.remove('hidden');

  function tick() {
    const remaining = Math.max(0, (s.timerEnds - Date.now()) / 1000);
    const pct = (remaining / totalDur) * 100;

    count.textContent = Math.ceil(remaining);
    fill.style.width  = `${pct}%`;
    fill.className    = 'timer-bar-fill' + (pct < 25 ? ' warning' : '');

    if (remaining > 0) timerRAF = requestAnimationFrame(tick);
  }

  tick();
}

function stopTimer() {
  if (timerRAF) { cancelAnimationFrame(timerRAF); timerRAF = null; }
}

/* ===================== BOARD ===================== */
function renderBoard(s) {
  const board = document.getElementById('board');
  const isSpy = s.myInfo?.role === 'spymaster';
  const myTeam = s.myInfo?.team;

  // Can I guess? Only operatives on the current team during guess phase
  const canGuessNow = s.myInfo?.role === 'operative' &&
    myTeam === s.currentTeam && s.phase === 'guess';

  // Am I thinking about a card?
  const myThinking = s.thinkingCards?.find(t => {
    // find the entry that belongs to me by cross-referencing name
    return t.playerName === s.myInfo?.name && t.team === myTeam;
  });
  const myThinkingIndex = myThinking?.index ?? -1;

  board.innerHTML = '';
  board.className = 'board' + (isSpy ? ' spymaster-view' : '');

  s.board.forEach((card, i) => {
    const div = document.createElement('div');
    div.className = 'card';

    if (card.revealed) {
      div.classList.add('revealed', card.color);
    } else if (isSpy) {
      div.classList.add(`spy-${card.color}`);
    }

    // Word label
    const word = document.createElement('span');
    word.className = 'card-word';
    word.textContent = card.word;
    div.appendChild(word);

    if (!card.revealed) {
      // Thinking badges from all players thinking about this card
      const thinkers = (s.thinkingCards || []).filter(t => t.index === i);
      if (thinkers.length > 0) {
        const badges = document.createElement('div');
        badges.className = 'thinking-badges';
        thinkers.forEach(t => {
          const b = document.createElement('span');
          b.className = `thinking-badge ${t.team || ''}`;
          b.textContent = t.playerName?.split(' ')[0] || '?';
          b.title = t.playerName;
          badges.appendChild(b);
        });
        div.appendChild(badges);
      }

      // Operative interaction
      if (canGuessNow) {
        div.classList.add('thinking-mode');
        if (i === myThinkingIndex) div.classList.add('my-thinking');

        // Click card body = toggle thinking
        div.addEventListener('click', () => socket.emit('thinking-card', { index: i }));

        // Small ✓ button = actual guess (stops propagation so card click doesn't fire)
        const gBtn = document.createElement('button');
        gBtn.className = 'guess-btn';
        gBtn.innerHTML = '✓';
        gBtn.title = 'Guess this card';
        gBtn.addEventListener('click', e => {
          e.stopPropagation();
          socket.emit('guess-card', { index: i });
        });
        div.appendChild(gBtn);
      }
    }

    board.appendChild(div);
  });
}

/* ===================== CLUE BAR ===================== */
function renderClueBar(s) {
  const bar = document.getElementById('clueBar');
  const isMySpy = s.myInfo?.role === 'spymaster' &&
    s.myInfo?.team === s.currentTeam && s.phase === 'clue';

  if (isMySpy) {
    bar.innerHTML = `
      <div class="clue-input-wrap">
        <label>Your clue:</label>
        <input type="text" id="clueWord" placeholder="One word…" maxlength="30" autocomplete="off" spellcheck="false">
        <label>for</label>
        <input type="number" id="clueNum" placeholder="0–9" min="0" max="9">
        <button class="clue-submit ${s.currentTeam}" id="submitClueBtn">Give Clue</button>
        <span class="clue-hint">0 = unlimited</span>
      </div>`;
    document.getElementById('submitClueBtn').addEventListener('click', submitClue);
    document.getElementById('clueWord').addEventListener('keydown', e => { if (e.key === 'Enter') submitClue(); });
    setTimeout(() => document.getElementById('clueWord')?.focus(), 50);
    return;
  }

  if (s.clue) {
    const gl = s.guessesLeft === null ? '∞' : s.guessesLeft;
    bar.innerHTML = `
      <div class="clue-display">
        <span class="clue-team-tag ${s.currentTeam}">${s.currentTeam.toUpperCase()}</span>
        <span class="clue-word-big">${s.clue.word}</span>
        <span class="clue-for">for</span>
        <span class="clue-num-badge ${s.currentTeam}">${s.clue.number === 0 ? '∞' : s.clue.number}</span>
        <span class="guesses-left">Guesses left: <strong>${gl}</strong></span>
      </div>`;
    return;
  }

  bar.innerHTML = `<span class="clue-waiting">Waiting for ${s.currentTeam.toUpperCase()} spymaster to give a clue…</span>`;
}

function submitClue() {
  const word = (document.getElementById('clueWord')?.value || '').trim();
  const num  = parseInt(document.getElementById('clueNum')?.value ?? '', 10);
  if (!word)      { showToast('Enter a clue word.', true); return; }
  if (isNaN(num)) { showToast('Enter a number 0–9.', true); return; }
  socket.emit('give-clue', { word, number: num });
}

/* ===================== ACTION BAR ===================== */
function renderActionBar(s) {
  const bar = document.getElementById('actionBar');
  bar.innerHTML = '';
  if (!s.myInfo) return;

  const canEnd = s.myInfo.role === 'operative' &&
    s.myInfo.team === s.currentTeam && s.phase === 'guess';

  if (canEnd) {
    const btn = document.createElement('button');
    btn.className = 'end-turn-btn';
    btn.textContent = 'End Turn';
    btn.addEventListener('click', () => socket.emit('end-turn'));
    bar.appendChild(btn);
  }
}

/* ===================== SIDEBAR ===================== */
function renderGameSidebar(s) {
  const pEl = document.getElementById('gamePlayers');
  pEl.innerHTML = '';
  s.players.forEach(p => pEl.appendChild(makePlayerRow(p, p.id === myId)));

  const log = document.getElementById('gameLog');
  log.innerHTML = '';
  s.log.forEach(entry => {
    const div = document.createElement('div');
    div.className = 'log-entry';
    const lo = entry.toLowerCase();
    if (lo.includes('red')  && !lo.includes('blue')) div.classList.add('log-red');
    else if (lo.includes('blue') && !lo.includes('red')) div.classList.add('log-blue');
    if (lo.includes('win') || lo.includes('assassin') || lo.includes('time')) div.classList.add('log-win');
    div.textContent = entry;
    log.appendChild(div);
  });
}

/* ===================== GAME OVER ===================== */
function renderGameOver(s) {
  stopTimer();
  document.getElementById('winnerBadge').textContent = s.winner === 'red' ? '🔴' : '🔵';
  document.getElementById('winnerTitle').textContent = `${s.winner.toUpperCase()} TEAM WINS!`;
  const isAssassin = s.log.some(l => /assassin/i.test(l));
  document.getElementById('winnerSub').textContent =
    isAssassin ? 'The Assassin was revealed — instant defeat!' : 'All agents found!';
  document.getElementById('gameOverOverlay').classList.remove('hidden');
}

document.getElementById('newGameBtn').addEventListener('click', () => socket.emit('new-game'));
document.getElementById('headerNewGameBtn').addEventListener('click', () => {
  if (confirm('Start a new game? The current board will be reset.')) socket.emit('new-game');
});

/* ===================== HELPERS ===================== */
function makePlayerRow(p, isMe) {
  const row = document.createElement('div');
  row.className = 'player-row' + (p.team ? ` team-${p.team}` : ' team-none');

  const dot = document.createElement('span');
  dot.className = `player-dot ${p.team || 'none'}`;
  row.appendChild(dot);

  const name = document.createElement('span');
  name.className = 'player-name';
  name.textContent = p.name;
  row.appendChild(name);

  if (isMe) {
    const me = document.createElement('span');
    me.className = 'player-me';
    me.textContent = '(you)';
    row.appendChild(me);
  }

  const role = document.createElement('span');
  role.className = 'player-role';
  role.textContent = p.team && p.role ? `${p.team} ${p.role}` : 'choosing…';
  row.appendChild(role);

  return row;
}

function showSection(id) {
  ['lobbySection', 'gameSection'].forEach(s => document.getElementById(s).classList.add('hidden'));
  document.getElementById(id).classList.remove('hidden');
}

function hide(id) { document.getElementById(id).classList.add('hidden'); }

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

let toastTimer;
function showToast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.className = 'toast hidden', 3200);
}

/* ===================== WEBRTC VIDEO ===================== */
const STUN_CFG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const peers     = {};      // socketId → RTCPeerConnection
const peerMeta  = {};      // socketId → { playerName, team, role }
const iceQueues = {};      // socketId → [RTCIceCandidate, ...]
let localStream  = null;
let videoActive  = false;
let myMicMuted   = false;
let myCamOff     = false;

/* ---- Local stream ---- */
async function startLocalVideo() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast('Video requires HTTPS or localhost — open via http://localhost:3000', true);
    return;
  }
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  } catch (e) {
    const name = e.name || '';
    let msg;
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      msg = 'Permission denied — click the camera icon in your browser address bar and allow access.';
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      msg = 'No camera or microphone found on this device.';
    } else if (name === 'NotReadableError' || name === 'TrackStartError') {
      msg = 'Camera is in use by another app (Zoom, Teams, etc.) — close it and try again.';
    } else if (name === 'SecurityError') {
      msg = 'Video requires a secure connection — use http://localhost:3000 or deploy with HTTPS.';
    } else if (name === 'OverconstrainedError') {
      msg = 'Camera does not meet requirements — try a different browser.';
    } else {
      msg = `Could not start video: ${e.message || name || 'unknown error'}`;
    }
    showToast(msg, true);
    return;
  }
  videoActive = true;
  const myTeam = state?.myInfo?.team || 'red';
  addVideoTile('local', localStream, {
    playerName: (state?.myInfo?.name || playerName) + ' (You)',
    team: myTeam, role: state?.myInfo?.role,
  }, true);
  socket.emit('video-join');
  syncVideoButtons();
}

function stopLocalVideo() {
  localStream?.getTracks().forEach(t => t.stop());
  localStream = null;
  videoActive = false;
  myMicMuted = false;
  myCamOff   = false;
  Object.keys(peers).forEach(closePeer);
  removeVideoTile('local');
  socket.emit('video-leave');
  syncVideoButtons();
}

/* ---- Peer connections ---- */
function closePeer(id) {
  peers[id]?.close();
  delete peers[id];
  delete peerMeta[id];
  delete iceQueues[id];
  removeVideoTile(id);
}

function makePeerConnection(remoteId) {
  const pc = new RTCPeerConnection(STUN_CFG);
  peers[remoteId] = pc;

  localStream?.getTracks().forEach(t => pc.addTrack(t, localStream));

  pc.ontrack = ({ streams }) => {
    const info = peerMeta[remoteId] || { playerName: '?', team: null, role: null };
    addVideoTile(remoteId, streams[0], info, false);
  };

  pc.onicecandidate = ({ candidate }) => {
    if (candidate) {
      socket.emit('video-signal', { to: remoteId, signal: { type: 'ice', candidate } });
    }
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
      closePeer(remoteId);
    }
  };

  return pc;
}

async function callPeer(remoteId, info) {
  if (peers[remoteId]) return;
  peerMeta[remoteId] = info;
  const pc = makePeerConnection(remoteId);
  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('video-signal', { to: remoteId, signal: { type: 'offer', sdp: pc.localDescription } });
  } catch (e) { closePeer(remoteId); }
}

async function answerPeer(remoteId, info, offerSdp) {
  if (peers[remoteId]) return;
  peerMeta[remoteId] = info;
  const pc = makePeerConnection(remoteId);
  try {
    await pc.setRemoteDescription(new RTCSessionDescription(offerSdp));
    await drainIceQueue(remoteId, pc);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('video-signal', { to: remoteId, signal: { type: 'answer', sdp: pc.localDescription } });
  } catch (e) { closePeer(remoteId); }
}

async function drainIceQueue(id, pc) {
  if (!iceQueues[id]) return;
  for (const c of iceQueues[id]) {
    try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch (_) {}
  }
  delete iceQueues[id];
}

/* ---- Socket events ---- */
socket.on('video-peer-joined', ({ socketId, playerName: pName, team, role }) => {
  peerMeta[socketId] = { playerName: pName, team, role };
  if (videoActive) callPeer(socketId, peerMeta[socketId]);
});

socket.on('video-peer-left', ({ socketId }) => {
  closePeer(socketId);
});

socket.on('video-signal', async ({ from, signal }) => {
  if (!videoActive) return;

  if (signal.type === 'offer') {
    const info = peerMeta[from] || getPeerInfoFromState(from);
    await answerPeer(from, info, signal.sdp);

  } else if (signal.type === 'answer') {
    const pc = peers[from];
    if (pc) {
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        await drainIceQueue(from, pc);
      } catch (_) {}
    }

  } else if (signal.type === 'ice') {
    const pc = peers[from];
    if (!pc) return;
    if (pc.remoteDescription) {
      try { await pc.addIceCandidate(new RTCIceCandidate(signal.candidate)); } catch (_) {}
    } else {
      if (!iceQueues[from]) iceQueues[from] = [];
      iceQueues[from].push(signal.candidate);
    }
  }
});

function getPeerInfoFromState(socketId) {
  const p = state?.players?.find(pl => pl.id === socketId);
  return p ? { playerName: p.name, team: p.team, role: p.role } : { playerName: '?', team: null, role: null };
}

/* ---- Video tile DOM ---- */
function addVideoTile(id, stream, info, isLocal) {
  removeVideoTile(id);
  const colId = info.team === 'blue' ? 'blueVideoTiles' : 'redVideoTiles';
  const col   = document.getElementById(colId);
  if (!col) return;

  hidePlaceholder(info.team === 'blue' ? 'blue' : 'red');

  const tile = document.createElement('div');
  tile.className = 'video-tile' + (isLocal ? ' local' : ' remote');
  tile.dataset.peerId = id;

  const video = document.createElement('video');
  video.autoplay = true; video.playsInline = true;
  video.muted = isLocal;
  video.srcObject = stream;
  tile.appendChild(video);

  const label = document.createElement('div');
  label.className = 'video-tile-label';
  label.textContent = info.playerName + (info.role ? ` · ${info.role}` : '');
  tile.appendChild(label);

  // Controls
  const ctrls = document.createElement('div');
  ctrls.className = 'video-tile-controls';

  if (isLocal) {
    // Mic toggle
    const micBtn = document.createElement('button');
    micBtn.className = 'vctrl-btn'; micBtn.title = 'Toggle mic'; micBtn.textContent = '🎤';
    micBtn.id = 'localMicBtn';
    micBtn.addEventListener('click', () => {
      myMicMuted = !myMicMuted;
      localStream?.getAudioTracks().forEach(t => { t.enabled = !myMicMuted; });
      micBtn.textContent = myMicMuted ? '🔇' : '🎤';
      micBtn.classList.toggle('muted', myMicMuted);
    });
    ctrls.appendChild(micBtn);

    // Cam toggle
    const camBtn = document.createElement('button');
    camBtn.className = 'vctrl-btn'; camBtn.title = 'Toggle camera'; camBtn.textContent = '📷';
    camBtn.addEventListener('click', () => {
      myCamOff = !myCamOff;
      localStream?.getVideoTracks().forEach(t => { t.enabled = !myCamOff; });
      video.style.visibility = myCamOff ? 'hidden' : '';
      camBtn.textContent = myCamOff ? '🚫' : '📷';
      camBtn.classList.toggle('muted', myCamOff);
    });
    ctrls.appendChild(camBtn);
  } else {
    // Remote mute (audio only for that player)
    const muteBtn = document.createElement('button');
    muteBtn.className = 'vctrl-btn'; muteBtn.title = 'Mute audio'; muteBtn.textContent = '🔊';
    muteBtn.addEventListener('click', () => {
      video.muted = !video.muted;
      muteBtn.textContent = video.muted ? '🔇' : '🔊';
      muteBtn.classList.toggle('muted', video.muted);
    });
    ctrls.appendChild(muteBtn);
  }

  tile.appendChild(ctrls);
  col.appendChild(tile);
}

function removeVideoTile(id) {
  const tiles = document.querySelectorAll(`.video-tile[data-peer-id="${id}"]`);
  tiles.forEach(el => el.remove());
  // Show placeholder if column is now empty
  ['red', 'blue'].forEach(team => {
    const col = document.getElementById(`${team}VideoTiles`);
    if (col && col.querySelectorAll('.video-tile').length === 0) showPlaceholder(team);
  });
}

function hidePlaceholder(team) {
  const el = document.getElementById(`${team}VideoPlaceholder`);
  if (el) el.style.display = 'none';
}

function showPlaceholder(team) {
  const el = document.getElementById(`${team}VideoPlaceholder`);
  if (el) el.style.display = '';
}

/* ---- Join/Leave buttons ---- */
function syncVideoButtons() {
  ['red', 'blue'].forEach(team => {
    const btn = document.getElementById(`${team}VideoToggle`);
    if (!btn) return;
    if (videoActive && state?.myInfo?.team === team) {
      btn.textContent = '⏹ Leave';
      btn.classList.add('leaving');
    } else if (videoActive) {
      btn.textContent = '📷 Join';
      btn.classList.remove('leaving');
      btn.disabled = true;  // can't join from the other team's column while active
    } else {
      btn.textContent = '📷 Join';
      btn.classList.remove('leaving');
      btn.disabled = false;
    }
  });
}

['red', 'blue'].forEach(team => {
  const btn = document.getElementById(`${team}VideoToggle`);
  if (!btn) return;
  btn.addEventListener('click', () => {
    if (videoActive) stopLocalVideo();
    else startLocalVideo();
  });
});
