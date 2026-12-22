const $ = (selector) => document.querySelector(selector);

const ICONS = {
  live: '<svg class="ico" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01"/></svg>',
  eq: '<svg class="ico" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  fotos: '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>',
  pal: '<svg class="ico" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  som: '<svg class="ico" viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  trash: '<svg class="ico" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>'
};

const TABS = {
  live: 'Ao vivo',
  eq: 'Equipas',
  fotos: 'Fotos',
  pal: 'Palavras',
  som: 'Música e som'
};

const VIEW_LABELS = {
  home: 'Início',
  teams: 'Equipas',
  scores: 'Classificação',
  blank: 'Feliz Natal'
};

const NO_PHOTOS_HTML = '<p class="mut">Sem fotos carregadas. Adiciona-as no separador Fotos.</p>';

let state = null;
let clockOffset = 0;
let activeTab = 'live';
let pendingRender = false;
let uploadMessage = null;

function setStatus(cls, text) {
  const el = $('#st');
  el.className = 'status ' + cls;
  el.innerHTML = `<span class="status-dot"></span><span>${text}</span>`;
}

function showMusicError(msg) {
  const el = $('#merr');
  if (!msg) {
    el.className = '';
    return;
  }
  $('#merr-txt').textContent =
    `Áudio na TV: não foi possível tocar "${msg}". Confirma se o ficheiro existe na pasta musica/ e se o formato é suportado.`;
  el.className = 'on';
}

function sendCommand(payload) {
  if (payload.c === 'music') showMusicError('');
  return fetch('/api/cmd', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
    .then((res) => {
      if (!res.ok) setStatus('err', 'erro no comando');
    })
    .catch(() => setStatus('err', 'sem ligação'));
}

function resizePhoto(file) {
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      try {
        const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(objectUrl);
        resolve({ ok: true, data: canvas.toDataURL('image/jpeg', 0.82) });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        resolve({ ok: false, err: 'erro ao processar imagem' });
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ ok: false, err: 'formato não suportado pelo browser (ex.: HEIC — converte para JPG/PNG)' });
    };

    img.src = objectUrl;
  });
}

function renderAwardButtons(points) {
  const buttons = state.teams
    .map(
      (team, i) =>
        `<button type="button" class="big" style="--c:${COL[i]}" data-c="aw" data-t="${i}" data-p="${points}">+${points} ${esc(team.n)}</button>`
    )
    .join('');
  return `<div class="row">${buttons}</div>`;
}

function getQuizOpenLabel(quiz) {
  if (quiz.r) return 'Repetir esta foto';
  if (quiz.open == 1) return 'Reiniciar respostas';
  if (quiz.open == 2) return 'Reabrir (reinicia)';
  return 'Abrir para telemóveis';
}

function renderZoomPicker(photo) {
  const zx = photo.zx ?? 50;
  const zy = photo.zy ?? 50;
  return `
    <div class="zpick-wrap">
      <div class="zpick" data-zpick="${photo.id}" title="Clica para escolher o ponto de zoom">
        <img src="/photos/${photo.file}" alt="Foto">
        <span class="zdot" style="left:${zx}%;top:${zy}%"></span>
      </div>
      <div class="zcoords">Zoom: ${zx}%, ${zy}%</div>
    </div>
  `;
}

function renderQuizControl() {
  const quiz = state.q;
  const photo = state.photos[quiz.o[quiz.i]];
  const correctText = ((photo?.ans || '').trim() || 'Sem resposta').toLowerCase();
  const statusText =
    quiz.phase === 'inter'
      ? 'A mostrar classificação…'
      : ['À espera (QR na TV)', 'A receber respostas…', 'Fechado', 'Revelado'][quiz.r ? 3 : quiz.open];

  const joinHint = state.joinUrl
    ? state.joinUrl + '/jogar'
    : 'automático (endereço aberto na TV + /jogar)';

  const joinUrlField = `
    <label for="jurl-in">Link dos telemóveis para o QR (opcional)</label>
    <input id="jurl-in" placeholder="Ex.: http://192.168.1.50:3000" value="${esc(state.joinUrl || '')}" data-i="jurl">
    <div class="jhint">QR aponta para: ${esc(joinHint)}</div>
  `;

  if (!photo) {
    return `
      <div class="panel">
        <h3>Quiz de Fotos (${quiz.o.length ? quiz.i + 1 : 0}/${quiz.o.length}) · ${statusText}</h3>
        ${NO_PHOTOS_HTML}
        ${joinUrlField}
        <div class="row">
          <a href="/jogar" target="_blank" rel="noopener"><button type="button">Abrir /jogar</button></a>
          <button type="button" class="pri" data-c="qend">Encerrar quiz</button>
        </div>
      </div>
    `;
  }

  const optionsHtml =
    quiz.ch && quiz.ch.length
      ? `<div class="qopts">${quiz.ch
          .map((choice, i) => {
            const isCorrect = quiz.ok >= 0 ? i === quiz.ok : choice.toLowerCase() === correctText;
            return `<div class="qopt ${isCorrect ? 'is-ok' : ''}" style="--qc:${QCOL[i]}"><span class="dot"></span><span>${esc(choice)}</span></div>`;
          })
          .join('')}</div>`
      : '';

  const durationButtons = [10, 15, 20, 30]
    .map(
      (sec) =>
        `<button type="button" class="${(quiz.dur || 20) == sec ? 'on' : ''}" data-c="qdur" data-dur="${sec}">${sec} s</button>`
    )
    .join('');

  return `
    <div class="panel">
      <h3>Quiz de Fotos (${quiz.o.length ? quiz.i + 1 : 0}/${quiz.o.length}) · ${statusText}</h3>
      <div class="pv">
        ${renderZoomPicker(photo)}
        <div>
          <span class="mut">Resposta certa (só tu vês)</span>
          <div class="ans">${esc(photo.ans) || '—'}</div>
          <div class="mut">${esc(photo.info)} · ${quiz.ac || 0} respostas dos telemóveis</div>
        </div>
      </div>
      ${optionsHtml}
      <div class="row">
        ${durationButtons}
        <a href="/jogar" target="_blank" rel="noopener"><button type="button">Abrir /jogar</button></a>
      </div>
      <div class="row">
        <button type="button" class="gold" data-c="qopen">${getQuizOpenLabel(quiz)}</button>
        ${quiz.open == 1 ? '<button type="button" class="pri" data-c="qclose">Fechar respostas</button>' : ''}
        <button type="button" class="on" data-c="qrev" ${quiz.r ? 'disabled' : ''}>Revelar e pontuar</button>
        <button type="button" data-c="qnext" ${quiz.phase === 'inter' ? 'disabled' : ''}>Próxima foto</button>
        <button type="button" class="pri" data-c="qend">Encerrar quiz</button>
      </div>
      ${joinUrlField}
      <span class="sub-label">Atribuir pontos manualmente</span>
      ${renderAwardButtons(state.pts)}
    </div>
  `;
}

function renderVozControl() {
  const count = state.teams.length;
  const recorderIndex = state.turn % count;
  const guesserIndex = (state.turn + 1) % count;
  const remaining = state.words.filter((word) => !state.used.includes(word)).length;

  return `
    <div class="panel">
      <h3>Vozes ao Contrário</h3>
      <p>
        Grava: <b style="color:${COL[recorderIndex]}">${esc(state.teams[recorderIndex].n)}</b>
        &nbsp;→&nbsp;
        Adivinha: <b style="color:${COL[guesserIndex]}">${esc(state.teams[guesserIndex].n)}</b>
      </p>
      <span class="mut">Palavra (só tu vês)</span>
      <div class="word">${esc(state.v.w) || '—'}</div>
      <div class="row">
        <button type="button" class="gold" data-c="wnext">Sortear palavra</button>
        <button type="button" data-c="wrev" ${!state.v.w || state.v.r ? 'disabled' : ''}>Revelar na TV</button>
      </div>
      <span class="sub-label">Atribuir pontos</span>
      ${renderAwardButtons(state.pts)}
      <p class="mut">Palavras por usar: ${remaining} de ${state.words.length}</p>
    </div>
  `;
}

function renderDesafioControl() {
  return `
    <div class="panel">
      <h3>Roleta de Desafios</h3>
      <div class="row">
        <button type="button" class="gold" data-c="spin">Rodar desafio</button>
      </div>
      <p>${esc(state.d.x) || 'Prime o botão para sortear um desafio na TV.'}</p>
      <span class="sub-label">Atribuir pontos</span>
      ${renderAwardButtons(Math.max(1, (state.pts / 2) | 0))}
    </div>
  `;
}

function renderInfoControl() {
  const game = GM.find((item) => item.id == state.info);
  if (!game) return '';

  return `
    <div class="panel">
      <h3>${game.n}</h3>
      <p class="mut">${game.p}</p>
      <ol>${game.r.map((rule) => `<li>${esc(rule)}</li>`).join('')}</ol>
      <span class="sub-label">Pontos para a equipa vencedora</span>
      ${renderAwardButtons(state.pts)}
    </div>
  `;
}

function renderCurrentGame() {
  switch (state.view) {
    case 'quiz':
      return renderQuizControl();
    case 'voz':
      return renderVozControl();
    case 'des':
      return renderDesafioControl();
    case 'info':
      return renderInfoControl();
    default:
      return '<div class="panel mut">Escolhe um jogo acima para o mostrar na TV.</div>';
  }
}

function renderLiveTab() {
  const view = state.view;
  const timer = state.timer;

  const screenButtons = Object.entries(VIEW_LABELS)
    .map(
      ([id, label]) =>
        `<button type="button" class="${view == id ? 'on' : ''}" data-c="view" data-v="${id}">${label}</button>`
    )
    .join('');

  const gameButtons = GM.map((game) => {
    const isActive = view == game.id || (view == 'info' && state.info == game.id);
    const attrs = game.live
      ? `data-c="view" data-v="${game.id}"`
      : `data-c="view" data-v="info" data-id="${game.id}"`;
    return `<button type="button" class="${isActive ? 'on' : ''}" ${attrs}>${game.n}</button>`;
  }).join('');

  const presetButtons = [30, 60, 120, 300]
    .map(
      (sec) =>
        `<button type="button" data-c="tset" data-s="${sec}">${sec >= 60 ? sec / 60 + ' min' : sec + ' s'}</button>`
    )
    .join('');

  const scoreRows = state.teams
    .map((team, i) => {
      const adjustButtons = [
        [-1, '−1'],
        [1, '+1'],
        [5, '+5']
      ]
        .map(
          ([delta, label]) =>
            `<button type="button" data-c="sc" data-t="${i}" data-d="${delta}">${label}</button>`
        )
        .join('');

      return `
        <div class="score-row">
          <span class="chip" style="--c:${COL[i]}"><b>${esc(team.n)}</b><span class="sc">${team.s}</span></span>
          ${adjustButtons}
        </div>
      `;
    })
    .join('');

  return `
    <div class="panel">
      <h3>Ecrã da TV</h3>
      <div class="row">${screenButtons}</div>
      <span class="sub-label">Jogos</span>
      <div class="row">${gameButtons}</div>
    </div>
    <div class="two">
      <div>${renderCurrentGame()}</div>
      <div>
        <div class="panel">
          <h3>Temporizador</h3>
          <div class="row">
            <span id="tr">${fm(timer.left)}</span>
            ${presetButtons}
            <input type="number" min="1" placeholder="segundos" class="field-sm" data-i="tcustom" aria-label="Segundos personalizados">
          </div>
          <div class="row">
            <button type="button" class="gold" data-c="tgo">${timer.run ? 'Pausar' : 'Iniciar'}</button>
            <button type="button" data-c="tset" data-s="0">Limpar</button>
          </div>
        </div>
        <div class="panel">
          <h3>Pontuação</h3>
          ${scoreRows}
        </div>
      </div>
    </div>
  `;
}

function renderTeamsTab() {
  const teamOptions = [2, 3, 4, 5, 6, 7, 8]
    .map((count) => `<option ${count == state.teams.length ? 'selected' : ''}>${count}</option>`)
    .join('');

  const teamCards = state.teams
    .map(
      (team, i) => `
        <div class="panel" style="--c:${COL[i]}">
          <div class="team-head">
            <span class="team-dot"></span>
            <span>${esc(team.n)}</span>
          </div>
          <label>Nome</label>
          <input value="${esc(team.n)}" data-i="tname" data-t="${i}">
          <label>Membros (um por linha)</label>
          <textarea rows="7" data-i="tmem" data-t="${i}">${esc(team.m.join('\n'))}</textarea>
        </div>
      `
    )
    .join('');

  return `
    <div class="panel">
      <h3>Configuração das equipas</h3>
      <div class="inline-opts">
        <div>
          <label for="tcount-sel">Número de equipas</label>
          <select id="tcount-sel" data-i="tcount">${teamOptions}</select>
        </div>
        <div>
          <label for="pts-in">Pontos por resposta certa</label>
          <input id="pts-in" type="number" min="1" value="${state.pts}" data-i="pts">
        </div>
      </div>
    </div>
    <div class="grid">${teamCards}</div>
    <div class="row">
      <button type="button" class="pri" data-c="rs">Zerar pontuações</button>
      <button type="button" data-c="view" data-v="teams">Mostrar equipas na TV</button>
    </div>
  `;
}

function renderPhotosTab() {
  const statusHtml = uploadMessage
    ? `<div class="upst ${uploadMessage.cls}" id="upst">${esc(uploadMessage.txt)}</div>`
    : '';

  const photoRows = state.photos
    .map(
      (photo) => `
        <div class="ar">
          ${renderZoomPicker(photo)}
          <input value="${esc(photo.ans)}" placeholder="Resposta certa (ex.: Tio Zé, 1992)" data-i="pedit" data-id="${photo.id}" data-f="ans">
          <input value="${esc(photo.info)}" placeholder="Pormenor extra (opcional)" data-i="pedit" data-id="${photo.id}" data-f="info">
          <input value="${esc(photo.wrong || '')}" placeholder="3 erradas (opcional, separadas por ;)" data-i="pedit" data-id="${photo.id}" data-f="wrong">
          <button type="button" data-c="pdel" data-id="${photo.id}" aria-label="Remover foto">${ICONS.trash}</button>
        </div>
      `
    )
    .join('');

  return `
    <div class="panel">
      <h3>Fotos do quiz</h3>
      <p class="mut">As fotos ficam guardadas no servidor (pasta data/photos). Aceita JPEG, PNG e WebP. Clica numa foto para escolher onde começa o zoom. Se deixares as opções erradas vazias, o servidor usa automaticamente respostas de outras fotos.</p>
      <input type="file" accept="image/*" multiple data-i="files" aria-label="Carregar fotografias">
      ${statusHtml}
      ${photoRows || '<p class="mut">Sem fotos carregadas.</p>'}
    </div>
  `;
}

function renderWordsTab() {
  const wordChips = state.words
    .map((word, i) => {
      const style = state.used.includes(word) ? 'style="opacity:.45"' : '';
      return `<span ${style}>${esc(word)}<button type="button" data-c="wdel" data-i="${i}" aria-label="Remover ${esc(word)}">×</button></span>`;
    })
    .join('');

  return `
    <div class="panel">
      <h3>Palavras de Natal (${state.words.length}, ${state.used.length} usadas)</h3>
      <textarea rows="3" id="nw" placeholder="Novas palavras, separadas por vírgula ou por linha"></textarea>
      <div class="row">
        <button type="button" class="gold" data-action="add-words">Adicionar palavras</button>
        <button type="button" data-c="wclear">Marcar todas como não usadas</button>
        <button type="button" data-c="wreset">Repor lista de Natal</button>
      </div>
      <div class="chips">${wordChips}</div>
    </div>
  `;
}

function renderSoundTab() {
  const trackOptions = state.mf
    .map((file) => `<option ${state.music.track == file ? 'selected' : ''}>${esc(file)}</option>`)
    .join('');

  const fxButtons = [
    ['ding', 'Ding'],
    ['fanfare', 'Fanfarra'],
    ['buzz', 'Erro'],
    ['applause', 'Aplausos'],
    ['alarm', 'Alarme'],
    ['go', 'Começar']
  ]
    .map(([name, label]) => `<button type="button" data-c="fx" data-n="${name}">${label}</button>`)
    .join('');

  return `
    <div class="panel">
      <h3>Música de fundo (toca na TV)</h3>
      <div class="row">
        <button type="button" class="${state.music.on ? 'on' : ''}" data-c="music" data-on="${!state.music.on}">
          ${state.music.on ? 'Pausar música' : 'Ligar música'}
        </button>
      </div>
      <label for="track-sel">Faixa</label>
      <select id="track-sel" data-i="track">
        <option value="synth" ${state.music.track == 'synth' ? 'selected' : ''}>Jingle Bells (sintetizada)</option>
        ${trackOptions}
      </select>
      <p class="mut">Para usar as tuas músicas, põe ficheiros .mp3, .ogg, .m4a, .wav ou .opus na pasta <b>musica</b> do servidor.</p>
      <label for="vol-in">Volume</label>
      <input id="vol-in" type="range" min="0" max="1" step=".05" value="${state.music.vol}" data-i="vol">
    </div>
    <div class="panel">
      <h3>Efeitos sonoros (tocam na TV)</h3>
      <div class="row">${fxButtons}</div>
      <p class="mut">O temporizador faz tic-tac nos últimos 10 segundos e toca o alarme no fim.</p>
    </div>
  `;
}

const TAB_RENDERERS = {
  live: renderLiveTab,
  eq: renderTeamsTab,
  fotos: renderPhotosTab,
  pal: renderWordsTab,
  som: renderSoundTab
};

function render() {
  if (!state) return;

  const view = state.view;
  const currentName =
    view == 'info'
      ? GM.find((game) => game.id == state.info)?.n
      : GM.find((game) => game.id == view)?.n || VIEW_LABELS[view];

  $('#now').innerHTML = 'Na TV: <b>' + esc(currentName || view) + '</b>';
  $('#tabs').innerHTML = Object.entries(TABS)
    .map(
      ([key, label]) =>
        `<button type="button" class="${activeTab == key ? 'on' : ''}" data-tab="${key}">${ICONS[key] || ''}${label}</button>`
    )
    .join('');

  const activeEl = document.activeElement;
  if (
    activeEl &&
    /^(INPUT|TEXTAREA|SELECT)$/.test(activeEl.tagName) &&
    activeEl.type !== 'button' &&
    activeEl.type !== 'file'
  ) {
    pendingRender = true;
    return;
  }

  pendingRender = false;
  $('#main').innerHTML = TAB_RENDERERS[activeTab]();
}

function addWordsFromInput() {
  const input = $('#nw');
  if (!input || !input.value.trim()) return;
  const list = input.value.split(/[\n,]/);
  input.value = '';
  sendCommand({ c: 'wadd', l: list });
}

async function handlePhotoUpload(input) {
  const files = [...input.files];
  input.value = '';
  if (!files.length) return;

  let okCount = 0;
  const errors = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    uploadMessage = { cls: 'run', txt: `A enviar ${i + 1}/${files.length}: ${file.name}…` };
    render();

    const resized = await resizePhoto(file);
    if (!resized.ok) {
      errors.push(`${file.name} (${resized.err})`);
      continue;
    }

    try {
      const res = await fetch('/api/photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: resized.data })
      });
      if (res.ok) okCount++;
      else errors.push(`${file.name} (erro do servidor HTTP ${res.status})`);
    } catch (err) {
      errors.push(`${file.name} (sem ligação ao servidor)`);
    }
  }

  if (errors.length) {
    uploadMessage = {
      cls: 'err',
      txt: `${okCount} foto(s) adicionada(s). Falharam ${errors.length}: ${errors.join('; ')}`
    };
  } else {
    uploadMessage = { cls: 'ok', txt: `${okCount} foto(s) adicionada(s) com sucesso.` };
  }

  render();
}

/* ---------- Ligação em tempo real (SSE) ---------- */
$('#merr-x').onclick = () => showMusicError('');

const eventSource = new EventSource('/events?role=admin');
eventSource.onopen = () => setStatus('ok', 'ligado');
eventSource.onerror = () => setStatus('err', 'sem ligação');
eventSource.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.t === 'state') {
    clockOffset = msg.s.now - Date.now();
    state = msg.s;
    render();
  } else if (msg.k === 'merr') {
    showMusicError(msg.msg);
  }
};

/* ---------- Eventos da interface ---------- */
document.addEventListener('click', (event) => {
  const zpickEl = event.target.closest('[data-zpick]');
  if (zpickEl) {
    const img = zpickEl.querySelector('img');
    if (!img) return;
    const rect = img.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(100, Math.round(((event.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(0, Math.min(100, Math.round(((event.clientY - rect.top) / rect.height) * 100)));
    const id = zpickEl.dataset.zpick;

    const dot = zpickEl.querySelector('.zdot');
    if (dot) {
      dot.style.left = x + '%';
      dot.style.top = y + '%';
    }
    const coords = zpickEl.parentElement?.querySelector('.zcoords');
    if (coords) {
      coords.textContent = `Zoom: ${x}%, ${y}%`;
    }
    const photo = state?.photos?.find((item) => item.id == id);
    if (photo) {
      photo.zx = x;
      photo.zy = y;
    }
    sendCommand({ c: 'pzoom', id, x, y });
    return;
  }

  const addWordsBtn = event.target.closest('[data-action="add-words"]');
  if (addWordsBtn) {
    addWordsFromInput();
    return;
  }

  const cmdBtn = event.target.closest('[data-c]');
  if (cmdBtn) {
    const cmdName = cmdBtn.dataset.c;
    if (cmdName === 'rs' && !confirm('Zerar todas as pontuações?')) return;
    if (cmdName === 'qopen' && state && state.view === 'quiz') {
      if (
        state.q.r &&
        !confirm(
          'Esta foto já foi revelada. Repetir vai limpar as respostas desta ronda (os pontos já atribuídos NÃO são retirados). Continuar?'
        )
      ) {
        return;
      }
      if (
        !state.q.r &&
        (state.q.ac || 0) > 0 &&
        !confirm(
          `Já há ${state.q.ac} resposta(s). Reiniciar vai apagá-las e recomeçar o temporizador. Continuar?`
        )
      ) {
        return;
      }
    }
    sendCommand({ ...cmdBtn.dataset });
  }

  const tabBtn = event.target.closest('[data-tab]');
  if (tabBtn) {
    activeTab = tabBtn.dataset.tab;
    pendingRender = false;
    document.activeElement?.blur?.();
    render();
  }
});

document.addEventListener('focusout', () => {
  setTimeout(() => {
    if (pendingRender) render();
  }, 50);
});

document.addEventListener('input', (event) => {
  if (event.target.dataset.i === 'vol') {
    sendCommand({ c: 'music', vol: +event.target.value });
  }
});

document.addEventListener('change', (event) => {
  const target = event.target;
  const field = target.dataset.i;
  const data = target.dataset;
  if (!field) return;

  if (field === 'tname') sendCommand({ c: 'tname', t: data.t, n: target.value });
  else if (field === 'tmem') sendCommand({ c: 'tmem', t: data.t, m: target.value.split('\n') });
  else if (field === 'tcount') sendCommand({ c: 'tcount', n: target.value });
  else if (field === 'pts') sendCommand({ c: 'pts', p: target.value });
  else if (field === 'jurl') sendCommand({ c: 'jurl', u: target.value });
  else if (field === 'pedit') sendCommand({ c: 'pedit', id: data.id, f: data.f, v: target.value });
  else if (field === 'track') sendCommand({ c: 'music', track: target.value });
  else if (field === 'tcustom') {
    const seconds = target.value;
    target.value = '';
    if (seconds !== '' && +seconds >= 0) sendCommand({ c: 'tset', s: seconds });
  } else if (field === 'files') {
    handlePhotoUpload(target);
  }
});

/* ---------- Atualização do temporizador ---------- */
setInterval(() => {
  if (!state) return;

  const timer = state.timer;
  const timerEl = $('#tr');
  if (timerEl) {
    const left = timer.run
      ? Math.max(0, Math.ceil((timer.end - (Date.now() + clockOffset)) / 1000))
      : timer.left;
    timerEl.textContent = fm(left);
  }
}, 250);
