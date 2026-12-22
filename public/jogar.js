const $ = (selector) => document.querySelector(selector);

function loadOrCreatePlayerId() {
  const existing = localStorage.getItem('natal_pid');
  if (existing) return existing;
  const created = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  localStorage.setItem('natal_pid', created);
  return created;
}

function loadSavedPlayer() {
  try {
    return JSON.parse(localStorage.getItem('natal_me') || 'null');
  } catch (err) {
    return null;
  }
}

const PLAYER_ID = loadOrCreatePlayerId();
let player = loadSavedPlayer();
let state = null;
let clockOffset = 0;
let draftName = player?.name || '';
let draftTeam = player?.team ?? 0;
let sentFor = +(localStorage.getItem('natal_sentFor') || 0);
let sentIdx = +(localStorage.getItem('natal_sentIdx') ?? -1);
let lastResult = null;
let isEditing = false;

const serverNow = () => Date.now() + clockOffset;

function saveSent(roundStart, answerIndex) {
  sentFor = roundStart;
  sentIdx = answerIndex;
  localStorage.setItem('natal_sentFor', String(roundStart));
  localStorage.setItem('natal_sentIdx', String(answerIndex));
}

function joinGame() {
  const name = ($('#pname')?.value || draftName).trim();
  if (!name) {
    $('#pname')?.focus();
    return;
  }
  player = { name: name.slice(0, 24), team: draftTeam };
  localStorage.setItem('natal_me', JSON.stringify(player));
  isEditing = false;
  render();
}

function submitAnswer(answerIndex) {
  if (!player || !state || state.view !== 'quiz' || state.q.open != 1 || sentFor === state.q.t0) {
    return;
  }
  saveSent(state.q.t0, answerIndex);
  fetch('/api/answer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pid: PLAYER_ID,
      name: player.name,
      team: player.team,
      idx: answerIndex
    })
  })
    .then((res) => {
      if (!res.ok) {
        saveSent(0, -1);
        render();
      }
    })
    .catch(() => {
      saveSent(0, -1);
      render();
    });
  render();
}

function renderJoinForm(appEl, topMeEl, footEl) {
  topMeEl.innerHTML = '';
  footEl.innerHTML = '';

  const teamButtons = state.teams
    .map(
      (team, i) => `
        <button type="button" class="tp ${draftTeam == i ? 'sel' : ''}" style="--c:${COL[i]}" data-pick="${i}">
          <span class="dot"></span>
          <span>${esc(team.n)}</span>
        </button>
      `
    )
    .join('');

  appEl.innerHTML = `
    <div class="card">
      <h2>Entrar no quiz</h2>
      <p class="mut" style="margin:0">Escolhe o teu nome e a tua equipa para responder às fotos antigas na TV.</p>
      <label for="pname">O teu nome</label>
      <input id="pname" maxlength="24" placeholder="Ex.: Maria" value="${esc(draftName)}" autocomplete="given-name">
      <label>Equipa</label>
      <div class="teams-pick">${teamButtons}</div>
      <button type="button" class="gold btn-full" id="goBtn">Entrar no jogo</button>
    </div>
  `;

  $('#pname').oninput = (event) => {
    draftName = event.target.value;
  };
  $('#pname').onkeydown = (event) => {
    if (event.key === 'Enter') joinGame();
  };
  $('#goBtn').onclick = joinGame;
  appEl.querySelectorAll('[data-pick]').forEach((btn) => {
    btn.onclick = () => {
      draftTeam = +btn.dataset.pick;
      draftName = $('#pname').value;
      render();
    };
  });
}

function renderWaiting(appEl, title, messageHtml) {
  appEl.innerHTML = `<div class="card wait"><h2>${title}</h2><p>${messageHtml}</p></div>`;
}

function renderQuizResult(appEl, quiz, team) {
  const mine = lastResult || quiz.my?.[PLAYER_ID] || (quiz.res || []).find((w) => w.pid === PLAYER_ID) || null;
  const correctAnswer = quiz.ch[quiz.ok] || '';
  const heading = mine?.ok ? 'Acertaste!' : mine ? 'Não foi desta' : 'Tempo esgotado';
  const detail = mine?.ok
    ? `+${mine.pts} pontos para ${esc(team.n)}`
    : `Resposta certa: ${esc(correctAnswer)}`;

  const optionsHtml = quiz.ch
    .map(
      (choice, i) => `
        <div class="opt ${i === quiz.ok ? 'right' : 'dim'}" style="--qc:${QCOL[i]};pointer-events:none">
          ${QSH[i]}<span>${esc(choice)}</span>
        </div>
      `
    )
    .join('');

  appEl.innerHTML = `
    <div class="res-box ${mine?.ok ? 'ok' : 'no'}">
      <h2>${heading}</h2>
      <p>${detail}</p>
    </div>
    <div class="opts">${optionsHtml}</div>
  `;
}

function renderQuizQuestion(appEl, quiz) {
  const duration = Math.max(1, quiz.dur || 20);
  const left = Math.max(0, duration - (serverNow() - quiz.t0) / 1000);
  const ratio = Math.max(0, Math.min(1, left / duration));

  const optionsHtml = quiz.ch
    .map(
      (choice, i) =>
        `<button type="button" class="opt" style="--qc:${QCOL[i]}" data-a="${i}">${QSH[i]}<span>${esc(choice)}</span></button>`
    )
    .join('');

  appEl.innerHTML = `
    <div class="qmeta"><span>Foto ${quiz.i + 1}/${quiz.o.length}</span><b id="ql">${Math.ceil(left)} s</b></div>
    <div class="qbar ${left <= 5 ? 'hot' : ''}" id="qb"><i style="transform:scaleX(${ratio})"></i></div>
    <div class="opts">${optionsHtml}</div>
  `;

  appEl.querySelectorAll('[data-a]').forEach((btn) => {
    btn.onclick = () => submitAnswer(+btn.dataset.a);
  });
}

function render() {
  if (!state) return;

  const topMeEl = $('#me');
  const appEl = $('#app');
  const footEl = $('#foot');

  if (!player || isEditing) {
    renderJoinForm(appEl, topMeEl, footEl);
    return;
  }

  const team = state.teams[player.team] || { n: 'Equipa', s: 0 };
  topMeEl.innerHTML = `<span class="me" style="--c:${COL[player.team]}"><span class="dot"></span>${esc(player.name)} · ${esc(team.n)}</span>`;
  footEl.innerHTML = '<div class="switch"><button type="button" id="chgBtn">Trocar nome ou equipa</button></div>';
  $('#chgBtn').onclick = () => {
    draftName = player.name;
    draftTeam = player.team;
    isEditing = true;
    render();
  };

  if (state.view !== 'quiz' || !state.q.o.length) {
    renderWaiting(
      appEl,
      `Pronto, ${esc(player.name)}`,
      'Assim que o administrador abrir uma foto do quiz na TV, as 4 opções aparecem aqui.'
    );
    return;
  }

  const quiz = state.q;
  if (quiz.phase === 'inter') {
    renderWaiting(appEl, 'Classificação na TV', 'A preparar a próxima foto…');
    return;
  }
  if (quiz.r == 1) {
    renderQuizResult(appEl, quiz, team);
    return;
  }
  if (quiz.open == 0) {
    renderWaiting(
      appEl,
      `Foto ${quiz.i + 1} de ${quiz.o.length}`,
      'Olha para a TV. O jogo vai começar em breve.'
    );
    return;
  }
  if (sentFor === quiz.t0) {
    renderWaiting(
      appEl,
      'Resposta enviada',
      `Escolheste <b>${esc(quiz.ch[sentIdx] || '')}</b>. Olha para a TV para veres o resultado`
    );
    return;
  }
  if (quiz.open == 2) {
    renderWaiting(appEl, 'Respostas fechadas', 'A aguardar a revelação na TV…');
    return;
  }

  renderQuizQuestion(appEl, quiz);
}

/* ---------- Ligação em tempo real (SSE) ---------- */
const eventSource = new EventSource('/events?role=player&pid=' + encodeURIComponent(PLAYER_ID));
eventSource.onopen = () => {
  $('#cw').className = 'conn-warn';
};
eventSource.onerror = () => {
  $('#cw').className = 'conn-warn on';
};
eventSource.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.t === 'state') {
    clockOffset = msg.s.now - Date.now();
    const prevT0 = state?.q?.t0;
    state = msg.s;

    const newRoundOpened = state.q.t0 !== prevT0 && state.q.open == 1 && sentFor !== state.q.t0;
    const roundReset = state.q.open == 0 && !state.q.r;
    if (newRoundOpened || roundReset) {
      saveSent(0, -1);
      lastResult = null;
    }

    if (player && player.team >= state.teams.length) {
      player.team = 0;
      localStorage.setItem('natal_me', JSON.stringify(player));
    }

    if ((!player || isEditing) && document.activeElement?.id === 'pname') return;
    render();
  } else if (msg.k === 'qrev') {
    lastResult = msg.a?.[PLAYER_ID] || null;
    render();
  }
};

/* ---------- Atualização da barra de tempo ---------- */
setInterval(() => {
  if (!state || state.view !== 'quiz' || state.q.open != 1 || sentFor === state.q.t0) return;

  const duration = Math.max(1, state.q.dur || 20);
  const left = Math.max(0, duration - (serverNow() - state.q.t0) / 1000);
  const labelEl = $('#ql');
  const barWrap = $('#qb');

  if (labelEl) labelEl.textContent = Math.ceil(left) + ' s';
  if (barWrap) {
    barWrap.className = 'qbar ' + (left <= 5 ? 'hot' : '');
    const barFill = barWrap.querySelector('i');
    if (barFill) {
      barFill.style.transform = `scaleX(${Math.max(0, Math.min(1, left / duration))})`;
    }
  }
}, 200);
