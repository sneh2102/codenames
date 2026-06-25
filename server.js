const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const WORDS = [
  'AFRICA','AGENT','AIR','ALIEN','ALPS','AMAZON','AMBULANCE','AMERICA','ANGEL','ANTARCTICA',
  'APPLE','ARM','ATLAS','BACK','BALL','BAND','BANK','BAR','BARK','BAT',
  'BATTERY','BEACH','BEAR','BED','BELL','BERLIN','BILL','BLIND','BLOCK','BOARD',
  'BOAT','BOMB','BOND','BOOK','BOOM','BOX','BRAIN','BRUSH','BUCK','BUG',
  'BUS','BUTTON','CANADA','CAP','CAR','CARD','CAST','CAT','CELL','CHAIR',
  'CHANGE','CHARGE','CHEST','CHICKEN','CHINA','CHIP','CHOCOLATE','CLIFF','CLOCK','CLOUD',
  'CLUB','CODE','COLD','COLUMN','CONCERT','CONTRACT','COOK','COPPER','CRASH','CROSS',
  'CROWN','CURRENT','DAM','DANCE','DATE','DEER','DIAMOND','DICE','DOG','DRAFT',
  'DRAGON','DRILL','DROP','DRUM','DUCK','EAGLE','EAR','EARTH','EGG','EGYPT',
  'EMBASSY','ENGINE','EUROPE','EYE','FACE','FALL','FAN','FIELD','FILM','FIRE',
  'FISH','FLAG','FLIGHT','FLOOR','FOREST','FORK','FRANCE','FREEZE','FROG','FRONT',
  'GERMANY','GIANT','GLASS','GOLD','GRASS','HAND','HEAD','HEART','HELICOPTER','HOLE',
  'HONEY','HOOK','HORN','HORSE','HOSPITAL','HOTEL','HOUSE','ICE','INDIA','IRON',
  'ISLAND','ITALY','JACK','JAM','JAPAN','JET','KEY','KICK','KING','KNIFE',
  'KNIGHT','LAB','LASER','LAWYER','LEAD','LEAF','LEMON','LETTER','LIGHT','LIME',
  'LINK','LION','LOCK','LOG','LONDON','LUCK','MAIL','MAP','MARBLE','MARCH',
  'MARS','MATCH','MERCURY','MINE','MINT','MIRROR','MISSILE','MOON','MOUSE','NAIL',
  'NET','NIGHT','NURSE','OIL','OLIVE','OPERA','ORANGE','ORBIT','ORGAN','PACK',
  'PALM','PAN','PAPER','PARK','PASS','PEACE','PHONE','PIANO','PILOT','PIN',
  'PIPE','PITCH','PLANE','PLANT','PLATE','POINT','POLICE','POOL','PORT','POST',
  'PRESS','PRINCE','PUMP','PYRAMID','QUEEN','RADIO','RAIL','RING','ROCK','ROCKET',
  'ROME','ROOT','ROSE','ROUND','RULER','RUSSIA','SAIL','SCALE','SCREEN','SEA',
  'SECRET','SHADOW','SHARK','SHIP','SHOE','SHOT','SILK','SKI','SKULL','SKY',
  'SNOW','SOLDIER','SOUL','SPACE','SPIDER','SPRING','SPY','SQUARE','STAR','STATUE',
  'STEM','STOCK','STRAW','STRIKE','SUN','TABLE','TICK','TIME','TOKYO','TOOTH',
  'TORCH','TOWER','TRACK','TRAIN','TRAP','TREE','TRUCK','TRUNK','TUBE','TURKEY',
  'UNICORN','VACUUM','VAN','VAULT','WALL','WATCH','WATER','WAVE','WEB','WELL',
  'WHALE','WIND','WING','WITCH','WOLF','WORM','YARD','PHOENIX','SATURN','VENUS',
  'JUPITER','NEPTUNE','METEOR','GALAXY','NORTH','SOUTH','EAST','WEST','POLE',
  'CANYON','VALLEY','VOLCANO','GLACIER','TUNNEL','HARBOR','CANAL','REEF','LAGOON','DELTA',
  'PANDA','COBRA','PARROT','RHINO','FALCON','PANTHER','JAGUAR','CHEETAH','GORILLA','LEMUR',
  'VIOLIN','TRUMPET','GUITAR','FLUTE','CELLO','BANJO','HARP','TUBA','CYMBAL','BUGLE',
  'RUBY','EMERALD','SAPPHIRE','OPAL','PEARL','TOPAZ','ONYX','CRYSTAL','AMBER','JADE',
  'PASTA','PIZZA','SUSHI','TACO','CURRY','BREAD','CHEESE','BUTTER','SUGAR','PEPPER',
  'COTTON','WOOL','LINEN','VELVET','DENIM','SATIN','CANVAS','CASTLE','TEMPLE','PALACE',
  'FORTRESS','DUNGEON','MOAT','ARCH','GENERAL','ADMIRAL','SERGEANT','COLONEL','WARDEN','SHERIFF',
  'FLOOD','DESERT','OCEAN','RIVER','JUNGLE','ARCTIC','SAVANNA','TUNDRA','SWAMP','COMET',
  'ANCHOR','COMPASS','LANTERN','TELESCOPE','SEXTANT','CANNON','SWORD','SHIELD','ARROW','SPEAR',
  'CHERRY','MANGO','PEACH','GRAPE','MELON','PLUM','BERRY','PEAR','LEMON','LIME',
  'CAMERA','RADAR','SONAR','BEACON','SIGNAL','ANTENNA','SCANNER','PROJECTOR','SPEAKER','MICROPHONE',
  'DOME','SPIRE','ARCHWAY','GATE','FENCE','CHIMNEY','FIREPLACE','HEATER','FURNACE','OVEN',
  'MOTORCYCLE','SCOOTER','AIRPLANE','SATELLITE','SPACESHIP','DRONE','BALLOON','PARACHUTE','GLIDER','KITE',
  'SUBMARINE','JETPACK','ZEBRA','GIRAFFE','ELEPHANT','TIGER','LEOPARD','FOX','EAGLE','HAWK',
  'MOUNTAIN','HILL','PLAIN','RIDGE','PEAK','SUMMIT','PLATEAU','CLIFF','RAINBOW','SUNSET',
  'SUNRISE','STORM','FOG','MIST','HURRICANE','TORNADO','EARTHQUAKE','PAINTING','SCULPTURE','MOSAIC',
  'KEYBOARD','MONITOR','PRINTER','WEBCAM','HEADPHONES','CABINET','WARDROBE','DRESSER','DESK','SOFA',
];

const WORD_POOL = [...new Set(WORDS)];
const MAX_OPERATIVES = 4;
const games = {};

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return games[code] ? generateRoomCode() : code;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function createBoard(firstTeam) {
  const words = shuffle(WORD_POOL).slice(0, 25);
  const second = firstTeam === 'red' ? 'blue' : 'red';
  const colors = shuffle([
    ...Array(9).fill(firstTeam),
    ...Array(8).fill(second),
    'assassin',
    ...Array(7).fill('neutral'),
  ]);
  return words.map((word, i) => ({ word, color: colors[i], revealed: false }));
}

function createGame(roomCode, timers = { spymaster: 0, operative: 0 }) {
  const firstTeam = Math.random() < 0.5 ? 'red' : 'blue';
  return {
    roomCode,
    board: createBoard(firstTeam),
    players: {},
    currentTeam: firstTeam,
    phase: 'lobby',
    clue: null,
    guessesLeft: null,
    winner: null,
    scores: {
      red: 0, blue: 0,
      redTotal: firstTeam === 'red' ? 9 : 8,
      blueTotal: firstTeam === 'blue' ? 9 : 8,
    },
    log: [],
    thinkingCards: {},   // socketId -> cardIndex | null
    timers,              // { spymaster: seconds, operative: seconds }
    timerEnds: null,     // absolute ms timestamp
    _timer: null,        // internal setTimeout handle
  };
}

/* ---- Timer helpers ---- */
function startPhaseTimer(game) {
  clearPhaseTimer(game);
  const dur = game.phase === 'clue' ? game.timers.spymaster : game.timers.operative;
  if (!dur) return;
  game.timerEnds = Date.now() + dur * 1000;
  game._timer = setTimeout(() => {
    if (!games[game.roomCode]) return;
    if (game.phase === 'clue') {
      game.log.unshift(`⏰ Time's up — ${game.currentTeam.toUpperCase()} spymaster's turn skipped.`);
      switchTurn(game);
    } else if (game.phase === 'guess') {
      game.log.unshift(`⏰ Time's up — ${game.currentTeam.toUpperCase()}'s turn ended.`);
      switchTurn(game);
    }
    broadcastState(game);
  }, dur * 1000);
}

function clearPhaseTimer(game) {
  if (game._timer) { clearTimeout(game._timer); game._timer = null; }
  game.timerEnds = null;
}

/* ---- Turn helpers ---- */
function switchTurn(game) {
  game.currentTeam = game.currentTeam === 'red' ? 'blue' : 'red';
  game.phase = 'clue';
  game.clue = null;
  game.guessesLeft = null;
  game.thinkingCards = {};
  startPhaseTimer(game);
}

function canSeeFullBoard(player) {
  return player && player.role === 'spymaster';
}

function getBoardForPlayer(game, playerId) {
  const player = game.players[playerId];
  const spy = canSeeFullBoard(player);
  return game.board.map(card => ({
    word: card.word,
    color: spy || card.revealed ? card.color : 'unknown',
    revealed: card.revealed,
  }));
}

function getStateFor(game, playerId) {
  // Build thinking list: [{ playerName, team, index }]
  const thinkingCards = Object.entries(game.thinkingCards)
    .filter(([, idx]) => idx !== null && idx !== undefined)
    .map(([id, idx]) => ({
      playerName: game.players[id]?.name,
      team: game.players[id]?.team,
      index: idx,
    }))
    .filter(t => t.playerName);

  return {
    roomCode: game.roomCode,
    board: getBoardForPlayer(game, playerId),
    players: Object.values(game.players),
    currentTeam: game.currentTeam,
    phase: game.phase,
    clue: game.clue,
    guessesLeft: game.guessesLeft,
    winner: game.winner,
    scores: game.scores,
    log: game.log.slice(0, 40),
    myInfo: game.players[playerId] || null,
    thinkingCards,
    timers: game.timers,
    timerEnds: game.timerEnds,
  };
}

function broadcastState(game) {
  Object.keys(game.players).forEach(id => {
    io.to(id).emit('game-state', getStateFor(game, id));
  });
}

function checkWin(game) {
  const rf = game.board.filter(c => c.color === 'red'  && c.revealed).length;
  const bf = game.board.filter(c => c.color === 'blue' && c.revealed).length;
  if (rf >= game.scores.redTotal)  { game.winner = 'red';  game.phase = 'gameover'; clearPhaseTimer(game); return true; }
  if (bf >= game.scores.blueTotal) { game.winner = 'blue'; game.phase = 'gameover'; clearPhaseTimer(game); return true; }
  return false;
}

/* ===================== SOCKET HANDLERS ===================== */
io.on('connection', (socket) => {

  socket.on('create-room', ({ playerName }) => {
    const roomCode = generateRoomCode();
    games[roomCode] = createGame(roomCode);
    games[roomCode].players[socket.id] = { id: socket.id, name: playerName, team: null, role: null };
    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    socket.emit('room-created', { roomCode });
    broadcastState(games[roomCode]);
  });

  socket.on('join-room', ({ roomCode, playerName }) => {
    const game = games[roomCode];
    if (!game) { socket.emit('error', { message: 'Room not found. Check the code and try again.' }); return; }

    const existing = Object.entries(game.players).find(([, p]) => p.name === playerName);
    if (existing) {
      const [oldId, oldPlayer] = existing;
      if (oldId !== socket.id) {
        delete game.players[oldId];
        // also remove from thinkingCards
        delete game.thinkingCards[oldId];
        const oldSock = io.sockets.sockets.get(oldId);
        if (oldSock) oldSock.leave(roomCode);
      }
      game.players[socket.id] = { ...oldPlayer, id: socket.id };
    } else {
      game.players[socket.id] = { id: socket.id, name: playerName, team: null, role: null };
    }

    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    socket.emit('room-joined', { roomCode });
    broadcastState(game);
  });

  socket.on('choose-role', ({ team, role }) => {
    const game = games[socket.data.roomCode];
    if (!game || game.phase !== 'lobby') return;

    // Spymaster is unique per team
    if (role === 'spymaster') {
      const conflict = Object.values(game.players).find(
        p => p.team === team && p.role === 'spymaster' && p.id !== socket.id
      );
      if (conflict) { socket.emit('error', { message: `${team} Spymaster is already taken by ${conflict.name}.` }); return; }
    }

    // Operatives capped at MAX_OPERATIVES per team
    if (role === 'operative') {
      const count = Object.values(game.players).filter(
        p => p.team === team && p.role === 'operative' && p.id !== socket.id
      ).length;
      if (count >= MAX_OPERATIVES) { socket.emit('error', { message: `${team} team already has ${MAX_OPERATIVES} operatives.` }); return; }
    }

    game.players[socket.id].team = team;
    game.players[socket.id].role = role;
    broadcastState(game);
  });

  socket.on('start-game', ({ timers } = {}) => {
    const game = games[socket.data.roomCode];
    if (!game || game.phase !== 'lobby') return;

    const players = Object.values(game.players);
    const redSpy  = players.some(p => p.team === 'red'  && p.role === 'spymaster');
    const blueSpy = players.some(p => p.team === 'blue' && p.role === 'spymaster');
    const redOp   = players.some(p => p.team === 'red'  && p.role === 'operative');
    const blueOp  = players.some(p => p.team === 'blue' && p.role === 'operative');

    if (!redSpy  || !blueSpy) { socket.emit('error', { message: 'Each team needs a Spymaster to start.' }); return; }
    if (!redOp   || !blueOp)  { socket.emit('error', { message: 'Each team needs at least one Operative to start.' }); return; }

    if (timers) {
      game.timers = {
        spymaster: parseInt(timers.spymaster, 10) || 0,
        operative: parseInt(timers.operative, 10) || 0,
      };
    }

    game.phase = 'clue';
    game.log.unshift(`Game started! ${game.currentTeam.toUpperCase()} goes first (${game.scores.redTotal} red / ${game.scores.blueTotal} blue).`);
    startPhaseTimer(game);
    broadcastState(game);
  });

  socket.on('give-clue', ({ word, number }) => {
    const game = games[socket.data.roomCode];
    if (!game || game.phase !== 'clue') return;

    const player = game.players[socket.id];
    if (!player || player.role !== 'spymaster' || player.team !== game.currentTeam) {
      socket.emit('error', { message: "It's not your turn to give a clue." }); return;
    }

    const clueWord = word.trim();
    if (!clueWord || /\s/.test(clueWord)) { socket.emit('error', { message: 'Clue must be a single word.' }); return; }
    const num = parseInt(number, 10);
    if (isNaN(num) || num < 0 || num > 9) { socket.emit('error', { message: 'Number must be 0–9.' }); return; }

    const boardWords = game.board.map(c => c.word.toLowerCase());
    if (boardWords.includes(clueWord.toLowerCase())) {
      socket.emit('error', { message: 'Clue cannot be a word on the board.' }); return;
    }

    clearPhaseTimer(game);
    game.clue = { word: clueWord.toUpperCase(), number: num };
    game.guessesLeft = num === 0 ? null : num + 1;
    game.phase = 'guess';
    game.thinkingCards = {};
    game.log.unshift(`${player.name}: "${clueWord.toUpperCase()}" for ${num === 0 ? '∞' : num}`);
    startPhaseTimer(game);
    broadcastState(game);
  });

  socket.on('thinking-card', ({ index }) => {
    const game = games[socket.data.roomCode];
    if (!game || game.phase !== 'guess') return;
    const player = game.players[socket.id];
    if (!player || player.role !== 'operative' || player.team !== game.currentTeam) return;
    const card = game.board[index];
    if (!card || card.revealed) return;

    // Toggle: clicking same card again clears it
    game.thinkingCards[socket.id] = (game.thinkingCards[socket.id] === index) ? null : index;
    broadcastState(game);
  });

  socket.on('guess-card', ({ index }) => {
    const game = games[socket.data.roomCode];
    if (!game || game.phase !== 'guess') return;

    const player = game.players[socket.id];
    if (!player || player.team !== game.currentTeam) { socket.emit('error', { message: "It's not your turn." }); return; }
    if (player.role !== 'operative') { socket.emit('error', { message: 'Only operatives can guess.' }); return; }

    const card = game.board[index];
    if (!card || card.revealed) { socket.emit('error', { message: 'Invalid card.' }); return; }

    card.revealed = true;
    // Clear thinking pointers to this card
    Object.keys(game.thinkingCards).forEach(id => {
      if (game.thinkingCards[id] === index) game.thinkingCards[id] = null;
    });
    game.log.unshift(`${player.name} guessed "${card.word}" → ${card.color.toUpperCase()}`);

    if (card.color === 'assassin') {
      game.winner = game.currentTeam === 'red' ? 'blue' : 'red';
      game.phase = 'gameover';
      clearPhaseTimer(game);
      game.log.unshift(`ASSASSIN! ${game.winner.toUpperCase()} wins!`);
      broadcastState(game); return;
    }

    if (card.color === 'red')  game.scores.red++;
    if (card.color === 'blue') game.scores.blue++;

    if (checkWin(game)) {
      game.log.unshift(`${game.winner.toUpperCase()} found all their agents and wins!`);
      broadcastState(game); return;
    }

    if (card.color !== game.currentTeam) {
      game.log.unshift(`Wrong! — ${game.currentTeam === 'red' ? 'BLUE' : 'RED'}'s turn.`);
      switchTurn(game);
      broadcastState(game); return;
    }

    // Correct guess
    if (game.guessesLeft !== null) {
      game.guessesLeft--;
      if (game.guessesLeft <= 0) {
        game.log.unshift(`No guesses left — ${game.currentTeam === 'red' ? 'BLUE' : 'RED'}'s turn.`);
        switchTurn(game);
      }
    }
    broadcastState(game);
  });

  socket.on('end-turn', () => {
    const game = games[socket.data.roomCode];
    if (!game || game.phase !== 'guess') return;
    const player = game.players[socket.id];
    if (!player || player.team !== game.currentTeam || player.role !== 'operative') return;

    game.log.unshift(`${player.name} ended their turn.`);
    switchTurn(game);
    broadcastState(game);
  });

  /* ---- WebRTC signaling relay ---- */
  socket.on('video-join', () => {
    const game = games[socket.data.roomCode];
    if (!game || !game.players[socket.id]) return;
    const { name, team, role } = game.players[socket.id];
    socket.to(socket.data.roomCode).emit('video-peer-joined', {
      socketId: socket.id, playerName: name, team, role,
    });
  });

  socket.on('video-leave', () => {
    if (socket.data.roomCode) {
      socket.to(socket.data.roomCode).emit('video-peer-left', { socketId: socket.id });
    }
  });

  socket.on('video-signal', ({ to, signal }) => {
    io.to(to).emit('video-signal', { from: socket.id, signal });
  });

  socket.on('new-game', () => {
    const game = games[socket.data.roomCode];
    if (!game) return;
    const players = { ...game.players };
    const prevTimers = { ...game.timers };
    const newGame = createGame(socket.data.roomCode, prevTimers);
    newGame.players = players;
    games[socket.data.roomCode] = newGame;
    broadcastState(newGame);
  });

  socket.on('disconnect', () => {
    const roomCode = socket.data.roomCode;
    if (!roomCode || !games[roomCode]) return;
    const game = games[roomCode];
    const name = game.players[socket.id]?.name;
    delete game.players[socket.id];
    delete game.thinkingCards[socket.id];
    socket.to(roomCode).emit('video-peer-left', { socketId: socket.id });
    if (Object.keys(game.players).length === 0) {
      clearPhaseTimer(game);
      setTimeout(() => {
        if (games[roomCode] && Object.keys(games[roomCode].players).length === 0) delete games[roomCode];
      }, 300000);
    } else {
      game.log.unshift(`${name} disconnected.`);
      broadcastState(game);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Codenames running at http://localhost:${PORT}`));
