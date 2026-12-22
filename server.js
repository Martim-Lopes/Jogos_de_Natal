// Servidor dos Jogos de Natal. Sem dependências: node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { DC } = require('./public/shared.js');

/* ---------- Configuração e constantes ---------- */
const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT_DIR, 'data');
const PHOTOS_DIR = path.join(DATA_DIR, 'photos');
const MUSIC_DIR = process.env.MUSIC_DIR || path.join(ROOT_DIR, 'musica');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

[PHOTOS_DIR, MUSIC_DIR].forEach((dir) => fs.mkdirSync(dir, { recursive: true }));

const DEFAULT_WORDS = [
  'presépio', 'bacalhau', 'rabanada', 'bolo-rei', 'peru', 'árvore de Natal',
  'Pai Natal', 'rena', 'trenó', 'meia', 'prenda', 'estrela', 'sino', 'azevinho',
  'neve', 'boneco de neve', 'lareira', 'chaminé', 'duende', 'anjo', 'consoada',
  'filhós', 'sonhos', 'aletria', 'polvo', 'couves', 'missa do galo',
  'cartão de Natal', 'laço', 'guirlanda', 'pinheiro', 'pisca-pisca',
  'chocolate quente', 'castanhas', 'nozes', 'gengibre', 'canela', 'Menino Jesus',
  'pastor', 'rei mago', 'ouro', 'incenso', 'mirra', 'Grinch', 'Rudolfo', 'gorro',
  'cachecol', 'luvas', 'patinagem', 'fogueira', 'família', 'abraço', 'sapatinho',
  'vinho do Porto', 'mexidos', 'embrulho', 'luzes', 'meia-noite', 'boas festas'
];

const DEFAULT_TEAMS = ['Renas', 'Elfos', 'Grinches', 'Duendes', 'Flocos de Neve'];
const QUIZ_FALLBACK_ANSWERS = ['Pai Natal', 'Tio Zé', 'Avó Maria', 'Primo João', 'Vizinho'];
const AUDIO_FILE_RE = /\.(mp3|ogg|m4a|wav|opus)$/i;

const MIME_TYPES = {
  '.html': 'text/html;charset=utf-8',
  '.js': 'text/javascript;charset=utf-8',
  '.css': 'text/css',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.opus': 'audio/ogg'
};

const STATIC_FILES = [
  '/shared.js',
  '/style.css',
  '/qr.js',
  '/admin.css',
  '/admin.js',
  '/tv.css',
  '/tv.js',
  '/jogar.css',
  '/jogar.js'
];

/* ---------- Utilitários ---------- */
function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickRandom(list) {
  return list[(Math.random() * list.length) | 0];
}

function normalizeUrl(raw) {
  let value = String(raw || '').trim();
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = 'http://' + value;
  value = value.replace(/\/+$/, '').replace(/\/jogar$/i, '');
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname);
  } catch (err) {
    return '';
  }
}

function safeDecodeUri(value) {
  try {
    return decodeURIComponent(value);
  } catch (err) {
    return null;
  }
}

function readRequestBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject();
        req.destroy();
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString()));
    req.on('error', reject);
  });
}

function clampQuizDuration(value) {
  return Math.max(5, Math.min(120, +value || 20));
}

/* ---------- Estado e persistência ---------- */
function createDefaultState() {
  return {
    teams: DEFAULT_TEAMS.map((n) => ({ n, s: 0, m: [] })),
    pts: 10,
    words: [...DEFAULT_WORDS],
    used: [],
    photos: [],
    turn: 0,
    view: 'home',
    info: '',
    joinUrl: normalizeUrl(process.env.PUBLIC_URL || ''),
    q: {
      o: [],
      i: 0,
      r: 0,
      open: 0,
      phase: 'lobby',
      t0: 0,
      dur: 20,
      zk: 0,
      ch: [],
      ok: -1,
      ac: 0,
      res: [],
      vc: [0, 0, 0, 0],
      my: {},
      prev: []
    },
    z: { o: [], i: 0, st: 0, ox: 50, oy: 50 },
    v: { w: '', r: 0 },
    d: { x: '' },
    timer: { run: 0, left: 0, end: 0, done: 0 },
    music: { on: false, vol: 0.5, track: 'synth' },
    mf: [],
    now: 0
  };
}

function loadState() {
  const defaults = createDefaultState();
  try {
    const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    const loaded = Object.assign(defaults, saved);

    if (!Array.isArray(loaded.teams) || loaded.teams.length < 2) {
      loaded.teams = createDefaultState().teams;
    }
    loaded.words = Array.isArray(loaded.words) ? loaded.words : [...DEFAULT_WORDS];
    loaded.used = Array.isArray(loaded.used) ? loaded.used : [];
    loaded.photos = Array.isArray(loaded.photos) ? loaded.photos : [];
    loaded.music = Object.assign(createDefaultState().music, loaded.music || {});
    loaded.joinUrl = normalizeUrl(loaded.joinUrl || process.env.PUBLIC_URL || '');
    loaded.turn = Math.max(0, +loaded.turn || 0);
    loaded.view = 'home';
    loaded.timer = { run: 0, left: 0, end: 0, done: 0 };
    loaded.q = {
      o: [],
      i: 0,
      r: 0,
      open: 0,
      phase: 'lobby',
      t0: 0,
      dur: clampQuizDuration(saved.q?.dur),
      zk: 0,
      ch: [],
      ok: -1,
      ac: 0,
      res: [],
      vc: [0, 0, 0, 0],
      my: {},
      prev: loaded.teams.map((team) => team.s)
    };
    return loaded;
  } catch (err) {
    return defaults;
  }
}

let state = loadState();
let saveTimer = null;
let countdownTimer = null;
let quizCloseTimer = null;
let quizIntermissionTimer = null;
let quizAnswers = {};
let quizCorrectIndex = -1;

const clients = new Map();

function saveState() {
  const tmpFile = STATE_FILE + '.tmp';
  fs.writeFile(tmpFile, JSON.stringify(state), (err) => {
    if (!err) fs.rename(tmpFile, STATE_FILE, () => {});
  });
}

/* ---------- SSE e difusão ---------- */
function safeWrite(res, data) {
  try {
    res.write(data);
  } catch (err) {
    clients.delete(res);
  }
}

function sendSse(res, payload) {
  safeWrite(res, 'data: ' + JSON.stringify(payload) + '\n\n');
}

setInterval(() => {
  clients.forEach((_, res) => safeWrite(res, ': ping\n\n'));
}, 20000);

function publicStateFor(role, pid) {
  if (role === 'admin') {
    return {
      ...state,
      q: {
        ...state.q,
        ok: state.q.ch && state.q.ch.length ? quizCorrectIndex : -1,
        my: {}
      }
    };
  }

  if (role === 'player') {
    const mine =
      state.q.r == 1 && pid && state.q.my && state.q.my[pid]
        ? { [pid]: state.q.my[pid] }
        : {};
    return {
      teams: state.teams,
      pts: state.pts,
      words: [],
      used: [],
      photos: [],
      turn: state.turn,
      view: state.view,
      info: state.info,
      joinUrl: state.joinUrl,
      q: { ...state.q, ok: state.q.r == 1 ? state.q.ok : -1, my: mine },
      z: { o: [], i: 0, st: 0, ox: 50, oy: 50 },
      v: { r: 0, has: false, w: '' },
      d: { x: '' },
      timer: state.timer,
      music: { on: false, vol: 0, track: 'synth' },
      mf: [],
      now: state.now
    };
  }

  const photos = state.photos.map((photo, index) => {
    const revealInQuiz = state.view === 'quiz' && state.q.r == 1 && state.q.o[state.q.i] === index;
    const base = {
      id: photo.id,
      file: photo.file,
      zx: photo.zx ?? 50,
      zy: photo.zy ?? 50
    };
    if (revealInQuiz) {
      return { ...base, ans: photo.ans, info: photo.info };
    }
    return base;
  });

  return {
    ...state,
    photos,
    words: [],
    used: [],
    v: { r: state.v.r, has: !!state.v.w, w: state.v.r ? state.v.w : '' },
    q: { ...state.q, ok: state.q.r == 1 ? state.q.ok : -1, my: {} }
  };
}

function emitEvent(payload) {
  clients.forEach((meta, res) => {
    if (payload.k === 'merr') {
      if (meta.role === 'admin') sendSse(res, { t: 'ev', ...payload });
      return;
    }
    if (payload.k === 'qrev') {
      if (meta.role === 'admin') {
        sendSse(res, { t: 'ev', ...payload });
      } else if (meta.role === 'player') {
        const own =
          meta.pid && payload.a && payload.a[meta.pid]
            ? { [meta.pid]: payload.a[meta.pid] }
            : {};
        sendSse(res, { t: 'ev', k: 'qrev', ok: payload.ok, a: own });
      } else {
        sendSse(res, { t: 'ev', k: 'qrev', ok: payload.ok });
      }
      return;
    }
    sendSse(res, { t: 'ev', ...payload });
  });
}

function broadcastState() {
  state.now = Date.now();
  try {
    state.mf = fs
      .readdirSync(MUSIC_DIR)
      .filter((file) => AUDIO_FILE_RE.test(file))
      .sort();
  } catch (err) {}

  clients.forEach((meta, res) => {
    sendSse(res, { t: 'state', s: publicStateFor(meta.role, meta.pid) });
  });

  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveState, 500);
}

/* ---------- Lógica do Quiz e Zoom ---------- */
function buildQuizChoices(photo) {
  if (!photo) return { ch: [], ok: -1 };

  const correct = (photo.ans || '').trim() || 'Sem resposta';
  const correctLower = correct.toLowerCase();

  let wrong = (photo.wrong || '')
    .split(';')
    .map((item) => item.trim())
    .filter((item) => item && item.toLowerCase() !== correctLower);

  if (wrong.length < 3) {
    const pool = shuffle(
      state.photos
        .map((item) => (item.ans || '').trim())
        .filter(
          (answer) =>
            answer &&
            answer.toLowerCase() !== correctLower &&
            !wrong.some((existing) => existing.toLowerCase() === answer.toLowerCase())
        )
    );
    for (const candidate of pool) {
      if (wrong.length >= 3) break;
      wrong.push(candidate);
    }
  }

  const fallbacks = QUIZ_FALLBACK_ANSWERS.filter(
    (item) =>
      item.toLowerCase() !== correctLower &&
      !wrong.some((existing) => existing.toLowerCase() === item.toLowerCase())
  );
  while (wrong.length < 3) {
    wrong.push(fallbacks.shift() || 'Outra');
  }

  const choices = shuffle([correct, ...wrong.slice(0, 3)]);
  return { ch: choices, ok: choices.indexOf(correct) };
}

function resetQuiz(order, index, phase = 'lobby') {
  clearTimeout(quizCloseTimer);
  clearTimeout(quizIntermissionTimer);
  quizAnswers = {};
  quizCorrectIndex = -1;

  const photo = state.photos[order[index]];
  state.q = {
    o: order,
    i: index,
    r: 0,
    open: 0,
    phase,
    t0: 0,
    dur: clampQuizDuration(state.q?.dur),
    zk: 0,
    ch: [],
    ok: -1,
    ac: 0,
    res: [],
    vc: [0, 0, 0, 0],
    my: {},
    prev: state.teams.map((team) => team.s)
  };

  if (photo) {
    const built = buildQuizChoices(photo);
    quizCorrectIndex = built.ok;
    state.q.ch = built.ch;
  }
}

function openQuizRound() {
  const photo = state.photos[state.q.o[state.q.i]];
  if (!photo) return;

  const built = buildQuizChoices(photo);
  quizAnswers = {};
  quizCorrectIndex = built.ok;

  state.q.ch = built.ch;
  state.q.ok = -1;
  state.q.r = 0;
  state.q.res = [];
  state.q.vc = [0, 0, 0, 0];
  state.q.my = {};
  state.q.ac = 0;
  state.q.phase = 'play';
  state.q.open = 1;
  state.q.t0 = Date.now();
  state.q.dur = clampQuizDuration(state.q.dur);
  state.q.zk = 0;
  state.q.prev = state.teams.map((team) => team.s);

  clearTimeout(quizCloseTimer);
  quizCloseTimer = setTimeout(() => {
    closeQuizRound();
    broadcastState();
  }, state.q.dur * 1000);

  emitEvent({ k: 'fx', n: 'go' });
}

function closeQuizRound() {
  clearTimeout(quizCloseTimer);
  if (state.q.open == 1) {
    const durMs = clampQuizDuration(state.q.dur) * 1000;
    state.q.zk = Math.max(0, Math.min(1, (Date.now() - state.q.t0) / durMs));
    state.q.open = 2;
    emitEvent({ k: 'fx', n: 'ding' });
  }
}

function revealQuizRound() {
  clearTimeout(quizCloseTimer);
  clearTimeout(quizIntermissionTimer);
  if (!state.q.o.length || state.q.r) return;

  state.q.prev = state.teams.map((team) => team.s);
  state.q.phase = 'play';
  state.q.open = 2;
  state.q.r = 1;
  state.q.zk = 1;
  state.q.ok = quizCorrectIndex;

  const voteCounts = [0, 0, 0, 0];
  const winners = [];
  const playerResults = {};
  const durationMs = (state.q.dur || 20) * 1000;

  for (const pid of Object.keys(quizAnswers)) {
    const answer = quizAnswers[pid];
    if (answer.idx >= 0 && answer.idx < 4) voteCounts[answer.idx]++;

    if (answer.idx === quizCorrectIndex) {
      const speedRatio = Math.max(0, Math.min(1, 1 - answer.ms / durationMs));
      answer.pts = Math.max(1, Math.round(state.pts * (0.5 + 0.5 * speedRatio)));
      answer.ok = 1;
      const team = state.teams[answer.team];
      if (team) team.s += answer.pts;
      winners.push({
        pid,
        name: answer.name,
        team: answer.team,
        tname: team ? team.n : '',
        pts: answer.pts,
        ms: answer.ms
      });
    } else {
      answer.ok = 0;
      answer.pts = 0;
    }

    playerResults[pid] = { ok: answer.ok, pts: answer.pts, idx: answer.idx };
  }

  winners.sort((a, b) => a.ms - b.ms);
  state.q.res = winners;
  state.q.vc = voteCounts;
  state.q.my = playerResults;

  emitEvent({ k: 'fx', n: 'fanfare' });
  emitEvent({ k: 'qrev', a: quizAnswers, ok: quizCorrectIndex });
}

function shuffledPhotoIndices() {
  return shuffle(state.photos.map((_, index) => index));
}

function remapPhotoOrder(order, currentIndex, deletedIndex) {
  const pos = order.indexOf(deletedIndex);
  const newOrder = order
    .filter((index) => index !== deletedIndex)
    .map((index) => (index > deletedIndex ? index - 1 : index));

  let newIndex = currentIndex;
  if (!newOrder.length) newIndex = 0;
  else if (pos !== -1 && pos < currentIndex) newIndex = currentIndex - 1;
  if (newIndex >= newOrder.length) newIndex = 0;

  return { newO: newOrder, newI: newIndex, hitCur: pos === currentIndex };
}

/* ---------- Comandos (/api/cmd) ---------- */
function handleCommand(command) {
  const teamIndex = +command.t;
  const team = Number.isInteger(teamIndex) ? state.teams[teamIndex] : undefined;

  switch (command.c) {
    case 'view':
      clearTimeout(quizCloseTimer);
      clearTimeout(quizIntermissionTimer);
      if (command.v !== 'quiz') {
        if (state.q.open === 1) state.q.open = 2;
        if (state.q.phase === 'inter') state.q.phase = 'play';
      }
      state.view = command.v;
      if (command.v === 'quiz') resetQuiz(shuffledPhotoIndices(), 0);
      if (command.v === 'voz') state.v = { w: '', r: 0 };
      if (command.v === 'des') state.d = { x: '' };
      if (command.v === 'info') state.info = command.id;
      break;

    case 'sc':
      if (team && Number.isFinite(+command.d)) {
        team.s = Math.max(0, team.s + +command.d);
      }
      break;

    case 'aw':
      if (team && Number.isFinite(+command.p) && +command.p > 0) {
        team.s += +command.p;
        emitEvent({ k: 'aw', i: teamIndex, team: team.n, p: +command.p });
      }
      break;

    case 'rs':
      state.teams.forEach((item) => {
        item.s = 0;
      });
      state.q.prev = state.teams.map((item) => item.s);
      break;

    case 'pts':
      state.pts = Math.max(1, +command.p || 10);
      break;

    case 'tname':
      if (team) team.n = String(command.n || 'Equipa').slice(0, 30);
      break;

    case 'tmem':
      if (team) {
        team.m = (Array.isArray(command.m) ? command.m : [])
          .map((item) => String(item).trim())
          .filter(Boolean)
          .slice(0, 60);
      }
      break;

    case 'tcount': {
      const count = Math.min(8, Math.max(2, +command.n || 5));
      while (state.teams.length < count) {
        state.teams.push({ n: 'Equipa ' + (state.teams.length + 1), s: 0, m: [] });
      }
      state.teams.length = count;
      state.turn = 0;
      state.q.prev = state.teams.map((item) => item.s);
      break;
    }

    case 'jurl':
      state.joinUrl = normalizeUrl(command.u);
      break;

    case 'qnext': {
      if (!state.q.o.length || state.q.phase === 'inter') break;
      clearTimeout(quizCloseTimer);
      clearTimeout(quizIntermissionTimer);
      const nextIndex = (state.q.i + 1) % state.q.o.length;
      if (!(state.q.r == 1 && state.q.prev && state.q.prev.length === state.teams.length)) {
        state.q.prev = state.teams.map((item) => item.s);
      }
      state.q.phase = 'inter';
      state.q.open = 2;
      state.q.r = 0;
      state.q.my = {};
      quizAnswers = {};
      quizIntermissionTimer = setTimeout(() => {
        resetQuiz(state.q.o, nextIndex, 'play');
        openQuizRound();
        broadcastState();
      }, 3400);
      break;
    }

    case 'qopen':
      if (!state.q.o.length) break;
      clearTimeout(quizIntermissionTimer);
      if (command.dur) state.q.dur = clampQuizDuration(command.dur);
      openQuizRound();
      break;

    case 'qclose':
      closeQuizRound();
      break;

    case 'qrev':
      revealQuizRound();
      break;

    case 'qdur':
      state.q.dur = clampQuizDuration(command.dur);
      break;

    case 'qend':
      clearTimeout(quizCloseTimer);
      clearTimeout(quizIntermissionTimer);
      quizAnswers = {};
      quizCorrectIndex = -1;
      state.q.phase = 'lobby';
      state.q.open = 0;
      state.q.r = 0;
      state.q.ac = 0;
      state.q.res = [];
      state.q.vc = [0, 0, 0, 0];
      state.q.my = {};
      state.q.ok = -1;
      state.q.zk = 0;
      state.view = 'scores';
      emitEvent({ k: 'fx', n: 'fanfare' });
      break;

    case 'wnext': {
      let available = state.words.filter((word) => !state.used.includes(word));
      if (!available.length) {
        state.used = [];
        available = state.words;
      }
      if (!available.length) break;
      if (state.v.w) state.turn++;
      state.v = { w: pickRandom(available), r: 0 };
      state.used.push(state.v.w);
      break;
    }

    case 'wrev':
      if (state.v.w && !state.v.r) {
        state.v.r = 1;
        emitEvent({ k: 'fx', n: 'fanfare' });
      }
      break;

    case 'spin': {
      if (!DC.length) break;
      const challenge = pickRandom(DC);
      state.d.x = challenge;
      emitEvent({ k: 'spin', x: challenge });
      break;
    }

    case 'tset':
      state.timer = { run: 0, left: Math.max(0, +command.s || 0), end: 0, done: 0 };
      clearTimeout(countdownTimer);
      break;

    case 'tgo': {
      const timer = state.timer;
      clearTimeout(countdownTimer);
      if (timer.run) {
        timer.left = Math.max(0, Math.ceil((timer.end - Date.now()) / 1000));
        timer.run = 0;
      } else if (timer.left > 0) {
        timer.done = 0;
        timer.end = Date.now() + timer.left * 1000;
        timer.run = 1;
        emitEvent({ k: 'fx', n: 'go' });
        countdownTimer = setTimeout(() => {
          state.timer = { run: 0, left: 0, end: 0, done: 1 };
          emitEvent({ k: 'fx', n: 'alarm' });
          broadcastState();
        }, timer.left * 1000);
      }
      break;
    }

    case 'music':
      for (const key of ['on', 'vol', 'track']) {
        if (!(key in command)) continue;
        if (key === 'on') state.music.on = command.on === true || command.on === 'true';
        else if (key === 'vol') state.music.vol = Math.max(0, Math.min(1, +command.vol || 0));
        else state.music.track = String(command.track);
      }
      break;

    case 'merr':
      emitEvent({ k: 'merr', msg: String(command.msg || '').slice(0, 120) });
      return;

    case 'fx':
      emitEvent({ k: 'fx', n: String(command.n) });
      break;

    case 'wadd':
      (Array.isArray(command.l) ? command.l : [])
        .map((item) => String(item).trim())
        .filter((word) => word && !state.words.includes(word))
        .forEach((word) => state.words.push(word));
      break;

    case 'wdel': {
      const wordIndex = +command.i;
      if (Number.isInteger(wordIndex) && wordIndex >= 0 && wordIndex < state.words.length) {
        const [removed] = state.words.splice(wordIndex, 1);
        state.used = state.used.filter((word) => word !== removed);
      }
      break;
    }

    case 'wreset':
      state.words = [...DEFAULT_WORDS];
      state.used = [];
      break;

    case 'wclear':
      state.used = [];
      break;

    case 'pedit': {
      const photoIndex = state.photos.findIndex((item) => item.id == command.id);
      if (photoIndex >= 0 && ['ans', 'info', 'wrong'].includes(command.f)) {
        state.photos[photoIndex][command.f] = String(command.v).slice(0, 300);
        if (state.q.o[state.q.i] === photoIndex && state.q.open === 0 && !state.q.r) {
          const built = buildQuizChoices(state.photos[photoIndex]);
          quizCorrectIndex = built.ok;
          state.q.ch = built.ch;
        }
      }
      break;
    }

    case 'pzoom': {
      const photoIndex = state.photos.findIndex((item) => item.id == command.id);
      if (photoIndex >= 0) {
        const x = Math.max(0, Math.min(100, Math.round(+command.x)));
        const y = Math.max(0, Math.min(100, Math.round(+command.y)));
        if (Number.isFinite(x) && Number.isFinite(y)) {
          state.photos[photoIndex].zx = x;
          state.photos[photoIndex].zy = y;
        }
      }
      break;
    }

    case 'pdel': {
      const delIndex = state.photos.findIndex((item) => item.id == command.id);
      if (delIndex >= 0) {
        const photo = state.photos[delIndex];
        fs.unlink(path.join(PHOTOS_DIR, photo.file), () => {});
        state.photos.splice(delIndex, 1);

        const remappedQuiz = remapPhotoOrder(state.q.o, state.q.i, delIndex);
        if (!remappedQuiz.newO.length || remappedQuiz.hitCur || state.q.phase === 'inter') {
          resetQuiz(remappedQuiz.newO, remappedQuiz.newI, 'lobby');
        } else {
          state.q.o = remappedQuiz.newO;
          state.q.i = remappedQuiz.newI;
        }
      }
      break;
    }
  }

  broadcastState();
}

/* ---------- Ficheiros estáticos e HTTP Range (206) ---------- */
function serveFile(req, res, baseDir, relPath) {
  const root = path.resolve(baseDir);
  const filePath = path.resolve(root, relPath);
  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    res.statusCode = 403;
    return res.end('403');
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.statusCode = 404;
      return res.end('404');
    }

    const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const rangeHeader = req.headers.range;

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
      if (!match || (match[1] === '' && match[2] === '') || stats.size === 0) {
        res.writeHead(416, {
          'Content-Range': 'bytes */' + stats.size,
          'Accept-Ranges': 'bytes'
        });
        return res.end();
      }

      let start;
      let end;
      if (match[1] === '') {
        const suffixLength = parseInt(match[2], 10);
        start = Math.max(0, stats.size - suffixLength);
        end = stats.size - 1;
      } else {
        start = parseInt(match[1], 10);
        end = match[2] === '' ? stats.size - 1 : parseInt(match[2], 10);
      }

      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= stats.size || end < start) {
        res.writeHead(416, {
          'Content-Range': 'bytes */' + stats.size,
          'Accept-Ranges': 'bytes'
        });
        return res.end();
      }

      end = Math.min(end, stats.size - 1);
      res.writeHead(206, {
        'Content-Type': contentType,
        'Content-Range': `bytes ${start}-${end}/${stats.size}`,
        'Content-Length': end - start + 1,
        'Accept-Ranges': 'bytes'
      });
      if (req.method === 'HEAD') return res.end();

      const stream = fs.createReadStream(filePath, { start, end });
      req.on('close', () => stream.destroy());
      stream.on('error', () => res.destroy());
      return stream.pipe(res);
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Accept-Ranges': 'bytes'
    });
    if (req.method === 'HEAD') return res.end();

    const stream = fs.createReadStream(filePath);
    req.on('close', () => stream.destroy());
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });
}

/* ---------- Rotas da API ---------- */
function handleApiRequest(req, res, pathname) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    return res.end();
  }

  readRequestBody(req, 30e6)
    .then((rawBody) => {
      const payload = JSON.parse(rawBody);
      if (!payload || typeof payload !== 'object') throw new Error('invalid payload');

      if (pathname === '/api/cmd') {
        if (typeof payload.c !== 'string') throw new Error('invalid cmd');
        handleCommand(payload);
        return res.end('ok');
      }

      if (pathname === '/api/answer') {
        const pid = String(payload.pid || '').slice(0, 40);
        const rawIdx = String(payload.idx ?? '');
        const rawTeam = String(payload.team ?? '');
        if (!pid || !/^[0-3]$/.test(rawIdx) || !/^\d+$/.test(rawTeam)) {
          throw new Error('invalid answer');
        }

        const answerIndex = +rawIdx;
        const teamIndex = +rawTeam;
        if (!state.teams[teamIndex]) throw new Error('invalid team');

        if (state.view !== 'quiz' || state.q.open != 1) {
          res.statusCode = 409;
          res.setHeader('Content-Type', 'application/json');
          return res.end(JSON.stringify({ error: 'ronda fechada' }));
        }

        if (!quizAnswers[pid]) {
          quizAnswers[pid] = {
            name: String(payload.name || 'Jogador').trim().slice(0, 24) || 'Jogador',
            team: teamIndex,
            idx: answerIndex,
            ms: Math.max(0, Date.now() - state.q.t0),
            ok: 0,
            pts: 0
          };
          state.q.ac = Object.keys(quizAnswers).length;
          broadcastState();
        }
        return res.end('ok');
      }

      if (pathname === '/api/photo') {
        const match = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(payload.data || ''));
        if (!match) throw new Error('invalid photo');

        const ext = match[1] === 'png' ? 'png' : match[1] === 'webp' ? 'webp' : 'jpg';
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        const file = id + '.' + ext;

        fs.writeFileSync(path.join(PHOTOS_DIR, file), Buffer.from(match[2], 'base64'));
        state.photos.push({ id, file, ans: '', info: '', wrong: '', zx: 50, zy: 50 });

        const newIndex = state.photos.length - 1;
        if (state.view === 'quiz' && state.q.phase === 'lobby' && state.q.open === 0 && !state.q.r) {
          if (!state.q.o.length) resetQuiz([newIndex], 0, 'lobby');
          else state.q.o.push(newIndex);
        }

        broadcastState();
        return res.end('ok');
      }

      res.statusCode = 404;
      res.end('404');
    })
    .catch(() => {
      res.statusCode = 400;
      res.end('erro');
    });
}

/* ---------- Servidor HTTP e arranque ---------- */
http
  .createServer((req, res) => {
    let url;
    let pathname;
    try {
      url = new URL(req.url, 'http://x');
      pathname = url.pathname;
    } catch (err) {
      res.statusCode = 400;
      return res.end('400');
    }

    if (pathname === '/events') {
      const role = url.searchParams.get('role') || 'tv';
      const pid = String(url.searchParams.get('pid') || '').slice(0, 40);
      const meta = { role: ['admin', 'tv', 'player'].includes(role) ? role : 'tv', pid };

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      clients.set(res, meta);
      state.now = Date.now();
      sendSse(res, { t: 'state', s: publicStateFor(meta.role, meta.pid) });
      req.on('close', () => clients.delete(res));
      return;
    }

    if (pathname.startsWith('/api/')) {
      return handleApiRequest(req, res, pathname);
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      return res.end();
    }

    if (pathname === '/') {
      res.writeHead(302, { Location: '/tv' });
      return res.end();
    }
    if (pathname === '/tv') return serveFile(req, res, PUBLIC_DIR, 'tv.html');
    if (pathname === '/admin') return serveFile(req, res, PUBLIC_DIR, 'admin.html');
    if (pathname === '/jogar') return serveFile(req, res, PUBLIC_DIR, 'jogar.html');

    if (pathname.startsWith('/photos/')) {
      const rel = safeDecodeUri(pathname.slice(8));
      if (!rel) {
        res.statusCode = 400;
        return res.end('400');
      }
      return serveFile(req, res, PHOTOS_DIR, rel);
    }

    if (pathname.startsWith('/musica/')) {
      const rel = safeDecodeUri(pathname.slice(8));
      if (!rel) {
        res.statusCode = 400;
        return res.end('400');
      }
      return serveFile(req, res, MUSIC_DIR, rel);
    }

    if (STATIC_FILES.includes(pathname)) {
      return serveFile(req, res, PUBLIC_DIR, pathname.slice(1));
    }

    res.statusCode = 404;
    res.end('404');
  })
  .listen(PORT, HOST, () => {
    const ips = Object.values(os.networkInterfaces())
      .flat()
      .filter((iface) => iface.family === 'IPv4' && !iface.internal)
      .map((iface) => iface.address);

    console.log('\n🎄 Jogos de Natal a correr!\n');
    if (process.env.PUBLIC_URL) {
      const baseUrl = normalizeUrl(process.env.PUBLIC_URL);
      console.log('  PUBLIC_URL configurado:');
      console.log('    Ecrã da TV:       ' + baseUrl + '/tv');
      console.log('    Painel (admin):   ' + baseUrl + '/admin');
      console.log('    Telemóvel/Quiz:   ' + baseUrl + '/jogar\n');
    }
    (ips.length ? ips : ['IP-DO-SERVIDOR']).forEach((ip) => {
      console.log('  Ecrã da TV:       http://' + ip + ':' + PORT + '/tv');
      console.log('  Painel (admin):   http://' + ip + ':' + PORT + '/admin');
      console.log('  Telemóvel/Quiz:   http://' + ip + ':' + PORT + '/jogar');
    });
    console.log('\n  Para parar: Ctrl+C\n');
  });
