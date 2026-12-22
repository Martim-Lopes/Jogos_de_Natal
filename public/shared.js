const COL = ['#e63946', '#2a9d8f', '#f4a261', '#8ecae6', '#c77dff', '#ffd166', '#90be6d', '#ff8fab'];
const QCOL = ['#c93b4b', '#1f7a6e', '#d99b26', '#3b6ea5'];
const QSH = [
  '<svg class="ico" viewBox="0 0 24 24"><polygon points="12 4 21 19 3 19" fill="currentColor" stroke="none"/></svg>',
  '<svg class="ico" viewBox="0 0 24 24"><polygon points="12 3 21 12 12 21 3 12" fill="currentColor" stroke="none"/></svg>',
  '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="currentColor" stroke="none"/></svg>',
  '<svg class="ico" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/></svg>'
];

const DUR = 40000;

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);

const fm = (s) => {
  s = Math.max(0, Math.floor(+s || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};

const DC = [
  'Imita um familiar presente até adivinharem',
  'Canta o refrão de uma música de Natal sem dizer a letra',
  'Dança 20 segundos como um boneco de neve',
  'Faz uma massagem de 30 segundos a quem está à tua esquerda',
  'Conta uma piada de Natal (tem de fazer alguém rir)',
  'Fala 30 segundos como o Pai Natal com rouquidão',
  'Faz o som de 3 animais do presépio',
  'Troca de lugar com alguém e fala como essa pessoa',
  'Faz uma pose de estátua de presépio por 15 segundos',
  'Descreve o teu pior presente de sempre',
  'Faz um discurso de 20 segundos a agradecer à cozinheira'
];

const GM = [
  { id: 'quiz', n: 'Quiz de Fotos Antigas', d: 'A foto começa ampliada e afasta-se devagar. Quanto mais cedo acertares, mais pontos!', live: 1 },
  { id: 'voz', n: 'Vozes ao Contrário', d: 'Uma equipa grava, a outra adivinha o áudio invertido.', live: 1 },
  { id: 'des', n: 'Roleta de Desafios', d: 'Um desafio sorteado para toda a gente ver.', live: 1 },
  {
    id: 'pre',
    n: 'Roubo de Prendas',
    p: 'Todos · 30 min',
    r: [
      'Cada pessoa leva uma prenda embrulhada.',
      'À vez, escolhe uma prenda nova ou rouba a de outra pessoa.',
      'Cada prenda só pode ser roubada 2 vezes.',
      'O último a jogar pode trocar com quem quiser.'
    ]
  },
  {
    id: 'mim',
    n: 'Mímica em Cadeia',
    p: 'Equipas · 15 min',
    r: [
      'O 1.º de cada equipa vê a palavra e faz mímica ao 2.º.',
      'O 2.º faz ao 3.º, e assim sucessivamente.',
      'O último diz o que percebeu. Ponto se acertar!'
    ]
  },
  {
    id: 'emb',
    n: 'Corrida de Embrulhos',
    p: 'Equipas · 10 min',
    r: [
      'Cada equipa recebe um objeto esquisito, papel, fita e laços.',
      'Têm 3 minutos para o embrulhar.',
      'As crianças votam no embrulho mais bonito.'
    ]
  },
  {
    id: 'dan',
    n: 'Dança Congelada',
    p: 'Todos · 10 min',
    r: [
      'Toca a música e toda a gente dança.',
      'Quando a música pára, todos congelam.',
      'Quem se mexer paga um desafio.'
    ]
  },
  {
    id: 'ver',
    n: 'Duas Verdades e Uma Mentira',
    p: 'Equipas · 15 min',
    r: [
      'Cada pessoa diz três coisas sobre si: duas verdadeiras e uma falsa.',
      'A outra equipa discute e vota na mentira.',
      'Ponto para quem descobrir.'
    ]
  },
  {
    id: 'dob',
    n: 'Dobragens Malucas',
    p: 'Equipas · 20 min',
    r: [
      'Passa-se uma cena de filme de Natal sem som.',
      'Cada equipa dobra ao vivo com as vozes que inventar.',
      'O aplauso da sala decide o vencedor.'
    ]
  }
];

/* zoom do quiz: k = progresso 0..1, scale 10..1 ao longo de q.dur */
function qzoom(q, now) {
  if (!q) return { k: 0, scale: 1 };
  if (q.r == 1) return { k: 1, scale: 1 };
  if (q.open == 1) {
    const durMs = Math.max(1, q.dur || 20) * 1000;
    const k = Math.max(0, Math.min(1, (now - q.t0) / durMs));
    return { k, scale: 1 + 9 * (1 - k) };
  }
  if (q.open == 2) {
    const k = q.zk ?? 1;
    return { k, scale: 1 + 9 * (1 - k) };
  }
  return { k: 0, scale: 10 };
}

if (typeof module !== 'undefined') module.exports = { qzoom, DC };
