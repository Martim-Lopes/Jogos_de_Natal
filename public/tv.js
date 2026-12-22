const $ = (selector) => document.querySelector(selector);

const ICONS = {
  quiz: '<svg class="ico" viewBox="0 0 24 24"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>',
  voz: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/></svg>',
  des: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1" fill="currentColor"/></svg>',
  crown: '<svg class="ico" viewBox="0 0 24 24"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7z"/><path d="M5 20h14"/></svg>',
  star: '<svg class="ico" viewBox="0 0 24 24"><polygon points="12 2 14.9 8.6 22 9.3 16.6 14 18.2 21 12 17.3 5.8 21 7.4 14 2 9.3 9.1 8.6 12 2"/></svg>'
};

// Melodia de "Jingle Bells" (domínio público): [semitom a partir de Dó, duração em tempos]
const JINGLE_BELLS_MELODY = [
  [4, 1], [4, 1], [4, 2], [4, 1], [4, 1], [4, 2], [4, 1], [7, 1], [0, 1.5], [2, 0.5], [4, 4],
  [5, 1], [5, 1], [5, 1.5], [5, 0.5], [5, 1], [4, 1], [4, 1], [4, 0.5], [4, 0.5], [4, 1], [2, 1], [2, 1], [4, 1], [2, 2], [7, 2],
  [4, 1], [4, 1], [4, 2], [4, 1], [4, 1], [4, 2], [4, 1], [7, 1], [0, 1.5], [2, 0.5], [4, 4],
  [5, 1], [5, 1], [5, 1.5], [5, 0.5], [5, 1], [4, 1], [4, 1], [4, 0.5], [4, 0.5], [7, 1], [7, 1], [5, 1], [2, 1], [0, 4]
];

let state = null;
let clockOffset = 0;
let lastPageHtml = '';
let lastStripHtml = '';
let lastView = '';
let isSpinning = false;
let spinTimer = 0;
let bannerTimer = 0;
let lastTickSecond = 0;

let audioCtx = null;
let fxGain = null;
let musicGain = null;

const musicState = {
  track: '',
  timerId: 0,
  gainNode: null,
  audioEl: null,
  failed: '',
  lastWant: ''
};

const serverNow = () => Date.now() + clockOffset;

function getJoinUrl() {
  if (state?.joinUrl) {
    return { url: state.joinUrl + '/jogar', isLocal: false };
  }
  const hostname = location.hostname;
  return {
    url: location.origin + '/jogar',
    isLocal: hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
  };
}

/* ---------- Ligação em tempo real (SSE) ---------- */
const eventSource = new EventSource('/events?role=tv');
eventSource.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.t === 'state') {
    clockOffset = msg.s.now - Date.now();
    state = msg.s;
    if (isSpinning && state.view !== 'des') {
      clearInterval(spinTimer);
      isSpinning = false;
      lastPageHtml = '';
    }
    draw();
    applyMusic();
  } else {
    handleEvent(msg);
  }
};

/* ---------- Faixa de pontuações e estado ao vivo do quiz ---------- */
function renderScoreStrip() {
  const view = state.view;
  const html =
    view === 'scores' || view === 'blank'
      ? ''
      : state.teams
          .map(
            (team, i) =>
              `<div class="chip" style="--c:${COL[i]}"><b>${esc(team.n)}</b><span class="sc">${team.s}</span></div>`
          )
          .join('');

  if (html !== lastStripHtml) {
    lastStripHtml = html;
    $('#tvs').innerHTML = html;
  }
}

function updateQuizLiveUI() {
  if (!state || state.view !== 'quiz') return;
  const quiz = state.q;
  const statusEl = $('#qs');
  if (statusEl) {
    if (quiz.r) statusEl.textContent = `${quiz.ac || 0} respostas · revelado`;
    else if (quiz.open == 1) statusEl.textContent = `${quiz.ac || 0} respostas`;
    else if (quiz.open == 2) statusEl.textContent = `${quiz.ac || 0} respostas · fechado`;
    else statusEl.textContent = 'A aguardar início';
  }

  const barWrap = $('#qb');
  if (barWrap && quiz.open == 1) {
    const duration = Math.max(1, quiz.dur || 20);
    const left = Math.max(0, duration - (serverNow() - quiz.t0) / 1000);
    barWrap.className = 'qbar ' + (left <= 5 ? 'hot' : '');
    const barFill = barWrap.querySelector('i');
    if (barFill) {
      barFill.style.transform = `scaleX(${Math.max(0, Math.min(1, left / duration))})`;
    }
  }
}

/* ---------- Vistas da TV ---------- */
function renderHome() {
  const liveCards = GM.filter((game) => game.live)
    .map(
      (game) => `
        <div class="lv">
          <div class="lv-ico">${ICONS[game.id] || ''}</div>
          <h3>${game.n}</h3>
          <p>${game.d}</p>
        </div>
      `
    )
    .join('');

  const extraGames = GM.filter((game) => !game.live)
    .map((game) => game.n)
    .join(' · ');

  return `
    <div class="hero">
      <h1 class="tvh">Feliz Natal</h1>
      <div class="ornament">${ICONS.star}</div>
      <p class="hero-sub">Jogos em família</p>
    </div>
    <div class="live">${liveCards}</div>
    <p class="more"><b>E ainda:</b> ${extraGames}</p>
  `;
}

function renderBlank() {
  return `
    <div class="mid">
      <h1 class="tvh" style="font-size:clamp(3rem,6vw,6rem)">Feliz Natal</h1>
      <div class="ornament">${ICONS.star}</div>
      <p class="hero-sub">Em família é que sabe bem</p>
    </div>
  `;
}

function renderTeams() {
  const cards = state.teams
    .map(
      (team, i) => `
        <div class="team" style="--c:${COL[i]}">
          <h3>${esc(team.n)}</h3>
          <ul>${team.m.map((member) => `<li>${esc(member)}</li>`).join('')}</ul>
        </div>
      `
    )
    .join('');

  return `
    <h1 class="tvh">As Equipas</h1>
    <div class="ornament">${ICONS.star}</div>
    <div class="teams">${cards}</div>
  `;
}

function renderScores() {
  const count = state.teams.length;
  const ranked = state.teams
    .map((team, i) => ({ ...team, i }))
    .sort((a, b) => b.s - a.s);
  const maxScore = Math.max(1, ...ranked.map((team) => team.s));
  const barH = Math.min(5.4, 46 / Math.max(1, count));
  const topH = Math.min(7, barH * 1.22);
  const gap = Math.min(1.6, 10 / Math.max(1, count));

  const rows = ranked
    .map(
      (team, rank) => `
        <div class="rk${rank ? '' : ' top'}" style="--c:${COL[team.i]}">
          <b>${rank ? '' : ICONS.crown}${esc(team.n)}</b>
          <div class="track">
            <div class="bar" style="width:${Math.max(4, (team.s / maxScore) * 82)}%"></div>
            <span>${team.s}</span>
          </div>
        </div>
      `
    )
    .join('');

  return `
    <h1 class="tvh">Classificação</h1>
    <div class="ornament">${ICONS.star}</div>
    <div class="scores" style="--barh:${barH.toFixed(2)}vh;--toph:${topH.toFixed(2)}vh;--rgap:${gap.toFixed(2)}vh;font-size:${count > 6 ? '.92em' : '1em'}">
      ${rows}
    </div>
  `;
}

function renderQuizIntermission() {
  const quiz = state.q;
  const count = state.teams.length;
  const step = Math.min(9.6, 56 / Math.max(1, count));
  const barH = Math.min(5.4, step * 0.62);
  const prevScores =
    quiz.prev && quiz.prev.length === count ? quiz.prev : state.teams.map((team) => team.s);

  const oldOrder = state.teams.map((team, i) => ({ i, s: prevScores[i] })).sort((a, b) => b.s - a.s);
  const newOrder = state.teams.map((team, i) => ({ i, s: team.s })).sort((a, b) => b.s - a.s);
  const oldPos = {};
  const newPos = {};
  oldOrder.forEach((entry, rank) => {
    oldPos[entry.i] = rank;
  });
  newOrder.forEach((entry, rank) => {
    newPos[entry.i] = rank;
  });

  const maxOldScore = Math.max(1, ...oldOrder.map((entry) => entry.s));

  const rows = state.teams
    .map((team, i) => {
      const delta = oldPos[i] - newPos[i];
      const width = Math.max(4, (prevScores[i] / maxOldScore) * 78);
      const deltaHtml =
        delta > 0
          ? `<em class="qdelta up">▲ +${delta}</em>`
          : delta < 0
            ? `<em class="qdelta dn">▼ ${delta}</em>`
            : '';

      return `
        <div class="qrk" data-i="${i}" style="--c:${COL[i]};transform:translateY(${(oldPos[i] * step).toFixed(2)}vh)">
          <b>${esc(team.n)}</b>
          <div class="track">
            <div class="bar" style="width:${width}%"></div>
            <span class="scv">${team.s}</span>
            ${deltaHtml}
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <h1 class="tvh">Classificação</h1>
    <div class="ornament">${ICONS.star}</div>
    <p class="sub" style="margin-bottom:1.2vh">A preparar a próxima foto…</p>
    <div class="qinter" id="qi" data-step="${step.toFixed(2)}" style="height:${(count * step).toFixed(2)}vh;--step:${step.toFixed(2)}vh;--barh:${barH.toFixed(2)}vh;font-size:${count > 6 ? '.9em' : '1em'}">
      ${rows}
    </div>
  `;
}

function renderQuizLobby(joinInfo) {
  const quiz = state.q;
  let qrSvg = '';
  try {
    const qr = qrcode(0, 'M');
    qr.addData(joinInfo.url);
    qr.make();
    qrSvg = qr.createSvgTag({ scalable: true, margin: 2 });
  } catch (err) {}

  const localWarn = joinInfo.isLocal
    ? '<div class="qr-warn">Atenção: abriste a TV em localhost. Abre pelo IP do servidor ou define o link dos telemóveis no painel /admin.</div>'
    : '';

  const readyText = quiz.o.length
    ? `${quiz.o.length} fotos prontas · a aguardar início`
    : 'Sem fotos carregadas ainda';

  return `
    <h1 class="tvh">Quiz de Fotos Antigas</h1>
    <div class="ornament">${ICONS.star}</div>
    <div class="qlobby">
      <div class="qr-box">${qrSvg}</div>
      <div class="ql-info">
        <h2>Aponta a câmara</h2>
        <p>Entra com o teu telemóvel para responder às fotos e ganhar pontos para a tua equipa.</p>
        <div class="ql-url">${esc(joinInfo.url)}</div>
        ${localWarn}
        <p style="margin-top:.9em;font-size:.82em">${readyText}</p>
      </div>
    </div>
  `;
}

function renderQuizRound(joinInfo) {
  const quiz = state.q;
  const photo = state.photos[quiz.o[quiz.i]];
  if (!photo) {
    return '<div class="mid big">Sem fotos carregadas para o quiz</div>';
  }

  const topWinners = (quiz.res || [])
    .slice(0, 3)
    .map((winner) => `${esc(winner.name)} (+${winner.pts})`)
    .join(' · ');

  const gridHtml =
    quiz.ch && quiz.ch.length
      ? `<div class="qgrid">${quiz.ch
          .map((choice, i) => {
            const stateClass = quiz.r ? (i === quiz.ok ? 'right' : 'dim') : '';
            const countBadge = quiz.r && quiz.vc ? `<b class="vc">${quiz.vc[i] || 0}</b>` : '';
            return `<div class="qt ${stateClass}" style="--qc:${QCOL[i]}">${QSH[i]}<span>${esc(choice)}</span>${countBadge}</div>`;
          })
          .join('')}</div>`
      : '';

  const footerText = topWinners
    ? `Mais rápidos: ${topWinners}`
    : photo.info
      ? esc(photo.info)
      : 'Ninguém acertou desta vez';

  const zx = photo.zx ?? 50;
  const zy = photo.zy ?? 50;
  const initialScale = qzoom(quiz, serverNow()).scale;

  return `
    <div class="quiz-wrap">
      <div class="qhead">
        <h2 class="sub" style="margin:0">Quem é? Quando foi? (${quiz.i + 1}/${quiz.o.length})</h2>
        <span class="qurl">Telemóvel: ${esc(joinInfo.url)}</span>
        <span class="qstat" id="qs"></span>
      </div>
      <div class="pic">
        <div class="pic-frame">
          <div class="pic-inner">
            <img id="qimg" class="${quiz.r ? 'rv' : ''}" src="/photos/${photo.file}" alt="Fotografia do quiz" style="transform-origin:${zx}% ${zy}%;transform:scale(${initialScale})">
          </div>
        </div>
      </div>
      ${quiz.open == 1 ? '<div class="qbar" id="qb"><i></i></div>' : ''}
      ${gridHtml}
      ${quiz.r ? `<div class="qwin">${footerText}</div>` : ''}
    </div>
  `;
}

function renderQuiz() {
  const quiz = state.q;
  const joinInfo = getJoinUrl();

  if (quiz.phase === 'inter') return renderQuizIntermission();
  if (quiz.phase === 'lobby' || (quiz.open == 0 && !quiz.r && !quiz.phase)) {
    return renderQuizLobby(joinInfo);
  }
  return renderQuizRound(joinInfo);
}

function renderVoz() {
  const count = state.teams.length;
  const recorderIndex = state.turn % count;
  const guesserIndex = (state.turn + 1) % count;
  const displayWord = !state.v.has
    ? 'Prontos para gravar'
    : state.v.r
      ? esc(state.v.w)
      : 'Palavra secreta';

  return `
    <h1 class="tvh">Vozes ao Contrário</h1>
    <div class="ornament">${ICONS.star}</div>
    <div class="big">
      Grava: <span style="color:${COL[recorderIndex]}">${esc(state.teams[recorderIndex].n)}</span>
      &nbsp;·&nbsp;
      Adivinha: <span style="color:${COL[guesserIndex]}">${esc(state.teams[guesserIndex].n)}</span>
    </div>
    <div class="mid">
      <div class="word">${displayWord}</div>
    </div>
  `;
}

function renderDesafio() {
  return `
    <h1 class="tvh">Desafio</h1>
    <div class="ornament">${ICONS.star}</div>
    <div class="mid">
      <div class="challenge-card big" id="dc">${esc(state.d.x) || 'A rodar…'}</div>
    </div>
  `;
}

function renderInfo() {
  const game = GM.find((item) => item.id == state.info);
  if (!game) return '';

  return `
    <h1 class="tvh">${game.n}</h1>
    <div class="ornament">${ICONS.star}</div>
    <div class="sub">${game.p}</div>
    <ol class="rules">${game.r.map((rule) => `<li>${esc(rule)}</li>`).join('')}</ol>
  `;
}

function renderPage() {
  switch (state.view) {
    case 'home':
      return renderHome();
    case 'blank':
      return renderBlank();
    case 'teams':
      return renderTeams();
    case 'scores':
      return renderScores();
    case 'quiz':
      return renderQuiz();
    case 'voz':
      return renderVoz();
    case 'des':
      return renderDesafio();
    case 'info':
      return renderInfo();
    default:
      return '';
  }
}

function animateQuizIntermission() {
  const box = $('#qi');
  if (!box) return;

  const step = +box.dataset.step || 8.4;
  const newOrder = state.teams.map((team, i) => ({ i, s: team.s })).sort((a, b) => b.s - a.s);
  const positions = {};
  const maxScore = Math.max(1, ...newOrder.map((entry) => entry.s));
  newOrder.forEach((entry, rank) => {
    positions[entry.i] = rank;
  });

  setTimeout(() => {
    box.classList.add('go');
    box.querySelectorAll('.qrk').forEach((row) => {
      const teamIndex = +row.dataset.i;
      row.style.transform = `translateY(${(positions[teamIndex] * step).toFixed(2)}vh)`;
      const bar = row.querySelector('.bar');
      if (bar) {
        bar.style.width = `${Math.max(4, (state.teams[teamIndex].s / maxScore) * 78)}%`;
      }
    });
  }, 180);
}

function draw() {
  renderScoreStrip();
  updateTimerUI();
  if (isSpinning) return;

  const html = renderPage();
  if (html !== lastPageHtml) {
    lastPageHtml = html;
    const viewChanged = state.view !== lastView;
    lastView = state.view;
    const mainEl = $('#tvm');
    mainEl.className = viewChanged ? 'in' : '';
    mainEl.innerHTML = html;

    if (state.view === 'quiz' && state.q.phase === 'inter') {
      animateQuizIntermission();
    }
  }

  updateQuizLiveUI();
}

/* ---------- Zoom do quiz sincronizado pelo relógio do servidor ---------- */
(function updateZoomLoop() {
  if (state && state.view === 'quiz' && state.q.phase === 'play') {
    const imgEl = $('#qimg');
    if (imgEl) {
      const info = qzoom(state.q, serverNow());
      imgEl.style.transform = `scale(${info.scale})`;
    }
  }
  requestAnimationFrame(updateZoomLoop);
})();

/* ---------- Temporizador ---------- */
function updateTimerUI() {
  const timer = state.timer;
  const el = $('#tvt');

  if (timer.run || timer.left > 0 || timer.done) {
    const left = timer.run ? Math.max(0, Math.ceil((timer.end - serverNow()) / 1000)) : timer.left;
    el.className = timer.done ? 'end' : timer.run && left <= 10 ? 'hot' : '';
    el.textContent = timer.done ? 'Tempo!' : fm(left);
    el.style.display = 'block';
  } else {
    el.style.display = 'none';
  }
}

setInterval(() => {
  if (!state) return;
  updateTimerUI();

  const timer = state.timer;
  if (timer.run) {
    const left = Math.ceil((timer.end - serverNow()) / 1000);
    if (left <= 10 && left > 0 && left !== lastTickSecond) {
      lastTickSecond = left;
      soundFx.tick(left <= 3);
    }
  } else {
    lastTickSecond = 0;
  }

  updateQuizLiveUI();
}, 200);

/* ---------- Eventos em tempo real ---------- */
function handleEvent(msg) {
  if (msg.k === 'fx' && soundFx[msg.n]) {
    soundFx[msg.n]();
    return;
  }

  if (msg.k === 'aw') {
    soundFx.ding();
    const banner = $('#ban');
    banner.textContent = `+${msg.p} ${msg.team}`;
    banner.style.setProperty('--c', COL[msg.i]);
    banner.classList.add('on');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => banner.classList.remove('on'), 2400);
    return;
  }

  if (msg.k === 'spin') {
    clearInterval(spinTimer);
    isSpinning = true;
    let steps = 0;
    spinTimer = setInterval(() => {
      const card = $('#dc');
      if (!state || state.view !== 'des') {
        clearInterval(spinTimer);
        isSpinning = false;
        lastPageHtml = '';
        draw();
        return;
      }
      if (card) card.textContent = DC[(Math.random() * DC.length) | 0];
      if (++steps > 16) {
        clearInterval(spinTimer);
        isSpinning = false;
        if (card) card.textContent = msg.x;
        soundFx.fanfare();
        lastPageHtml = '';
      }
    }, 100);
  }
}

/* ---------- Áudio (efeitos sonoros e música de fundo) ---------- */
function unlockAudio() {
  if (audioCtx) return;
  audioCtx = new AudioContext();
  audioCtx.resume();
  fxGain = audioCtx.createGain();
  fxGain.gain.value = 0.6;
  fxGain.connect(audioCtx.destination);
  musicGain = audioCtx.createGain();
  musicGain.connect(audioCtx.destination);
  $('#un').remove();
  musicState.failed = '';
  musicState.lastWant = '';
  if (state) applyMusic();
}

$('#un').onclick = unlockAudio;
addEventListener('keydown', unlockAudio);

function playTone(freq, offsetSec, durationSec, type = 'sine', gain = 0.3, destination) {
  const startTime = audioCtx.currentTime + offsetSec;
  const osc = audioCtx.createOscillator();
  const env = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.exponentialRampToValueAtTime(gain, startTime + 0.015);
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);
  osc.connect(env);
  env.connect(destination || fxGain);
  osc.start(startTime);
  osc.stop(startTime + durationSec + 0.05);
}

const withAudio = (fn) => (...args) => audioCtx && fn(...args);

const soundFx = {
  ding: withAudio(() => {
    playTone(880, 0, 0.3);
    playTone(1320, 0.12, 0.5);
  }),
  fanfare: withAudio(() => {
    [523, 659, 784, 1047, 784, 1047].forEach((freq, i) =>
      playTone(freq, i * 0.13, 0.35, 'triangle', 0.3)
    );
  }),
  buzz: withAudio(() => playTone(110, 0, 0.6, 'sawtooth', 0.35)),
  go: withAudio(() => {
    [440, 660, 880].forEach((freq, i) => playTone(freq, i * 0.1, 0.2, 'square', 0.15));
  }),
  tick: withAudio((urgent) => playTone(urgent ? 1500 : 1000, 0, 0.08, 'square', 0.12)),
  alarm: withAudio(() => {
    for (let i = 0; i < 6; i++) {
      playTone(i % 2 ? 740 : 988, i * 0.25, 0.22, 'square', 0.25);
    }
  }),
  applause: withAudio(() => {
    const length = audioCtx.sampleRate * 2;
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.002 ? 1 : 0.35);
    }
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2200;
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.6, audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 2);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(fxGain);
    source.start();
  })
};

function showMusicError(msg) {
  const el = $('#merr');
  if (!el) return;
  if (!msg) {
    el.style.display = 'none';
    el.textContent = '';
    return;
  }
  el.textContent = msg;
  el.style.display = 'block';
}

function reportMusicError(track) {
  fetch('/api/cmd', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ c: 'merr', msg: track })
  }).catch(() => {});
}

function stopMusic() {
  clearTimeout(musicState.timerId);
  if (musicState.gainNode) {
    try {
      musicState.gainNode.disconnect();
    } catch (err) {}
    musicState.gainNode = null;
  }
  if (musicState.audioEl) {
    musicState.audioEl.onerror = null;
    musicState.audioEl.pause();
    musicState.audioEl = null;
  }
  musicState.track = '';
}

function startSynthMusic() {
  if (musicState.track !== 'synth') return;
  musicState.gainNode = audioCtx.createGain();
  musicState.gainNode.connect(musicGain);

  let offset = 0;
  const beat = 0.34;
  for (const [note, beats] of JINGLE_BELLS_MELODY) {
    const freq = 262 * 2 ** (note / 12);
    playTone(freq, offset + 0.1, beats * beat * 2, 'sine', 0.2, musicState.gainNode);
    playTone(freq * 2, offset + 0.1, beats * beat * 1.2, 'sine', 0.06, musicState.gainNode);
    playTone(freq / 2, offset + 0.1, beats * beat * 2.2, 'triangle', 0.05, musicState.gainNode);
    offset += beats * beat;
  }

  musicState.timerId = setTimeout(() => {
    if (musicState.gainNode) {
      try {
        musicState.gainNode.disconnect();
      } catch (err) {}
    }
    startSynthMusic();
  }, (offset + 1.5) * 1000);
}

function applyMusic() {
  if (!audioCtx) return;

  const music = state.music;
  musicGain.gain.value = music.vol;
  if (musicState.audioEl) musicState.audioEl.volume = music.vol;

  const want = music.on ? music.track : '';
  if (want !== musicState.lastWant) {
    musicState.lastWant = want;
    musicState.failed = '';
    showMusicError('');
  }
  if (want === musicState.track) return;
  if (want && want === musicState.failed) return;

  stopMusic();
  if (!want) return;

  musicState.track = want;
  if (want === 'synth') {
    startSynthMusic();
    return;
  }

  const audio = new Audio('/musica/' + encodeURIComponent(want));
  audio.loop = true;
  audio.volume = music.vol;
  const onFail = () => {
    if (musicState.audioEl !== audio) return;
    stopMusic();
    musicState.failed = want;
    showMusicError('Erro ao tocar: ' + want);
    reportMusicError(want);
  };
  audio.onerror = onFail;
  audio
    .play()
    .then(() => {
      if (musicState.audioEl === audio) showMusicError('');
    })
    .catch(onFail);
  musicState.audioEl = audio;
}

/* ---------- Neve e luzes decorativas ---------- */
(function initSnow() {
  const container = $('#snow');
  for (let i = 0; i < 32; i++) {
    const flake = document.createElement('i');
    const size = 3 + Math.random() * 6;
    flake.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-duration:${10 + Math.random() * 14}s;animation-delay:-${Math.random() * 15}s`;
    container.appendChild(flake);
  }
})();

(function initLights() {
  const container = $('#lights');
  for (let i = 0; i < 24; i++) {
    const bulb = document.createElement('i');
    bulb.style.cssText = `--c:${COL[i % COL.length]};animation-delay:-${(i * 0.37) % 3}s`;
    container.appendChild(bulb);
  }
})();
