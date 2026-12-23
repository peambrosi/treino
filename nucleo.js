// Regras do app: leitura do programa, progressão e análises. Sem acesso à tela.

export const TIPOS = ['halter', 'maquina', 'polia', 'barra', 'corporal'];
export const INCREMENTO_PADRAO = { halter: 1, maquina: 2.5, polia: 2.5, barra: 2, corporal: 1 };
export const CARGA_MAX_PADRAO = { halter: 50, maquina: 150, polia: 100, barra: 150, corporal: 0 };
export const DIA = 86400000;

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const ID = /^[a-z0-9][a-z0-9._-]{0,59}$/i;

// ---------- Formatação ----------
export const kg = (v) => v == null ? '–' : (Math.round(v * 100) / 100).toLocaleString('pt-BR');
export const inteiro = (v) => Math.round(v).toLocaleString('pt-BR');
export const dec1 = (v) => (Math.round(v * 10) / 10).toLocaleString('pt-BR');
export const faixa = (f) => f[0] === f[1] ? String(f[0]) : `${f[0]}-${f[1]}`;
export const textoRir = (r) => r == null ? '–' : r >= 4 ? '4+' : String(r);
const d2 = (n) => String(n).padStart(2, '0');
export const dataBR = (t) => { const d = new Date(t); return `${d2(d.getDate())}/${d2(d.getMonth() + 1)}/${d.getFullYear()}`; };
export const dataCurta = (t) => { const d = new Date(t); return `${d2(d.getDate())}/${d2(d.getMonth() + 1)}`; };
export const chaveDia = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d2(d.getMonth() + 1)}-${d2(d.getDate())}`; };
export const inicioSemana = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.getTime(); };
export const somaDias = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
export const media = (l) => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
const soma = (l) => l.reduce((a, b) => a + b, 0);

// ---------- Leitura do JSON ----------
export function lerPrograma(texto) {
  const erros = [], avisos = [];
  const falha = (m) => ({ ok: false, erros: [m], avisos: [] });
  if (typeof texto !== 'string' || !texto.trim()) return falha('O arquivo está vazio.');
  if (texto.length > 700000) return falha('O arquivo é grande demais para ser um treino.');
  const a = texto.indexOf('{'), b = texto.lastIndexOf('}');
  if (a < 0 || b <= a) return falha('Isto não é um arquivo de treino: não há conteúdo JSON.');
  let j;
  try { j = JSON.parse(texto.slice(a, b + 1)); }
  catch (e) { return falha(`O arquivo está incompleto ou corrompido. Copie de novo o texto inteiro. Detalhe técnico: ${e.message}`); }
  if (j.versao !== 1) return falha(`Versão do formato não reconhecida: "versao" deve ser 1 e veio ${JSON.stringify(j.versao) ?? 'ausente'}.`);

  const texto1 = (v, onde, max = 200) => {
    if (typeof v !== 'string' || !v.trim()) { erros.push(`${onde}: falta o texto.`); return ''; }
    if (v.length > max) erros.push(`${onde}: texto com mais de ${max} caracteres.`);
    return v.trim();
  };
  const opcional = (v, max = 600) => typeof v === 'string' ? v.trim().slice(0, max) : '';
  const umId = (v, onde) => {
    if (typeof v !== 'string' || !ID.test(v)) { erros.push(`${onde}: "id" ausente ou inválido (use letras sem acento, números e hífen).`); return ''; }
    return v;
  };
  const intervalo = (v, onde, min, max) => {
    if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isInteger) || v[0] > v[1] || v[0] < min || v[1] > max) {
      erros.push(`${onde}: deve ser um par de números inteiros, como [${min + 1}, ${Math.min(max, min + 5)}], entre ${min} e ${max}.`); return [min, max];
    }
    return [...v];
  };
  const inteiroEm = (v, onde, min, max) => {
    if (!Number.isInteger(v) || v < min || v > max) { erros.push(`${onde}: deve ser um número inteiro de ${min} a ${max}.`); return min; }
    return v;
  };

  const p = j.programa;
  if (!p || typeof p !== 'object') return falha('Falta o bloco "programa".');
  const programa = {
    id: umId(p.id, 'Programa'),
    nome: texto1(p.nome, 'Programa, "nome"', 80),
    objetivo: opcional(p.objetivo), notas: opcional(p.notas, 1500),
    duracao_semanas: p.duracao_semanas == null ? 8 : inteiroEm(p.duracao_semanas, 'Programa, "duracao_semanas"', 1, 52),
    frequencia_semanal: null,
    rir_primeira_semana: p.rir_primeira_semana == null ? null : intervalo(p.rir_primeira_semana, 'Programa, "rir_primeira_semana"', 0, 4)
  };
  if (!Array.isArray(j.treinos) || !j.treinos.length) return { ok: false, erros: [...erros, 'Falta a lista "treinos".'], avisos };
  if (j.treinos.length > 14) erros.push('São aceitos no máximo 14 treinos.');
  programa.frequencia_semanal = p.frequencia_semanal == null ? Math.min(j.treinos.length, 7) : inteiroEm(p.frequencia_semanal, 'Programa, "frequencia_semanal"', 1, 7);

  // Campos próprios de um exercício, sejam principais ou substitutos.
  const dadosExercicio = (e, onde, pai) => {
    const x = { id: umId(e.id, onde), nome: texto1(e.nome, `${onde}, "nome"`, 80) };
    const q = `${onde} (${x.nome || x.id || 'sem nome'})`;
    x.musculo = e.musculo == null && pai ? pai.musculo : texto1(e.musculo, `${q}, "musculo"`, 40);
    const sec = e.secundarios == null ? (pai ? pai.secundarios : []) : e.secundarios;
    x.secundarios = Array.isArray(sec) ? sec.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim().slice(0, 40)) : [];
    if (!Array.isArray(sec)) erros.push(`${q}: "secundarios" deve ser uma lista de músculos.`);
    x.tipo_carga = e.tipo_carga;
    if (!TIPOS.includes(e.tipo_carga)) { erros.push(`${q}: "tipo_carga" deve ser ${TIPOS.join(', ')}.`); x.tipo_carga = 'maquina'; }
    x.incremento_kg = e.incremento_kg == null ? INCREMENTO_PADRAO[x.tipo_carga] : e.incremento_kg;
    if (!num(x.incremento_kg) || x.incremento_kg <= 0 || x.incremento_kg > 50) { erros.push(`${q}: "incremento_kg" deve ser maior que 0 e até 50.`); x.incremento_kg = 1; }
    x.carga_max_kg = e.carga_max_kg == null ? CARGA_MAX_PADRAO[x.tipo_carga] : e.carga_max_kg;
    if (!num(x.carga_max_kg) || x.carga_max_kg < 0 || x.carga_max_kg > 1000 || (x.tipo_carga !== 'corporal' && x.carga_max_kg < x.incremento_kg)) { erros.push(`${q}: "carga_max_kg" inválida.`); x.carga_max_kg = 100; }
    x.multiplicador_volume = e.multiplicador_volume == null ? (x.tipo_carga === 'halter' ? 2 : 1) : e.multiplicador_volume;
    if (![1, 2].includes(x.multiplicador_volume)) { erros.push(`${q}: "multiplicador_volume" deve ser 1 ou 2.`); x.multiplicador_volume = 1; }
    x.por_lado = e.por_lado === true;
    x.carga_inicial_kg = e.carga_inicial_kg == null ? null : e.carga_inicial_kg;
    if (x.carga_inicial_kg != null && (!num(x.carga_inicial_kg) || x.carga_inicial_kg < 0 || x.carga_inicial_kg > 1000)) { erros.push(`${q}: "carga_inicial_kg" inválida.`); x.carga_inicial_kg = null; }
    if (!Array.isArray(e.como_fazer) || e.como_fazer.length !== 3) { erros.push(`${q}: "como_fazer" deve ter exatamente 3 pontos.`); x.como_fazer = []; }
    else x.como_fazer = e.como_fazer.map((t, i) => texto1(t, `${q}, "como_fazer" ${i + 1}`, 300));
    x.erro_comum = texto1(e.erro_comum, `${q}, "erro_comum"`, 300);
    x.nota = opcional(e.nota, 300);
    return x;
  };

  const idsTreino = new Set();
  const treinos = j.treinos.slice(0, 14).map((t, ti) => {
    const o = `Treino ${ti + 1}`;
    if (!t || typeof t !== 'object') { erros.push(`${o}: conteúdo inválido.`); return { id: '', nome: '', exercicios: [] }; }
    const id = umId(t.id, o), nome = texto1(t.nome, `${o}, "nome"`, 60);
    if (id && idsTreino.has(id)) erros.push(`${o}: o id "${id}" já foi usado em outro treino.`);
    idsTreino.add(id);
    if (!Array.isArray(t.exercicios) || !t.exercicios.length) { erros.push(`${nome || o}: não tem exercícios.`); return { id, nome, exercicios: [] }; }
    if (t.exercicios.length > 20) erros.push(`${nome || o}: são aceitos no máximo 20 exercícios.`);
    const vistos = new Set();
    const exercicios = t.exercicios.slice(0, 20).map((e, ei) => {
      const onde = `${nome || o}, exercício ${ei + 1}`;
      if (!e || typeof e !== 'object') { erros.push(`${onde}: conteúdo inválido.`); return null; }
      const x = dadosExercicio(e, onde);
      const q = `${onde} (${x.nome || x.id})`;
      if (x.id && vistos.has(x.id)) erros.push(`${q}: exercício repetido no mesmo treino.`);
      vistos.add(x.id);
      x.series = inteiroEm(e.series, `${q}, "series"`, 1, 10);
      x.reps = intervalo(e.reps, `${q}, "reps"`, 1, 50);
      x.rir = intervalo(e.rir, `${q}, "rir"`, 0, 4);
      x.descanso_seg = e.descanso_seg == null ? 90 : inteiroEm(e.descanso_seg, `${q}, "descanso_seg"`, 0, 600);
      x.biset = e.biset == null ? null : String(e.biset).slice(0, 20);
      const subs = Array.isArray(e.substitutos) ? e.substitutos : [];
      if (subs.length !== 3) erros.push(`${q}: precisa de exatamente 3 substitutos e tem ${subs.length}.`);
      const ids = new Set([x.id]);
      x.substitutos = subs.slice(0, 3).map((s, si) => {
        const os = `${q}, substituto ${si + 1}`;
        if (!s || typeof s !== 'object') { erros.push(`${os}: conteúdo inválido.`); return null; }
        const y = dadosExercicio(s, os, x);
        if (y.id && ids.has(y.id)) erros.push(`${os}: repetido.`);
        ids.add(y.id);
        return y;
      }).filter(Boolean);
      return x;
    }).filter(Boolean);
    const grupos = {};
    exercicios.forEach((x, i) => { if (x.biset) (grupos[x.biset] ||= []).push(i); });
    for (const [g, l] of Object.entries(grupos)) {
      if (l.length !== 2 || l[1] !== l[0] + 1) erros.push(`${nome || o}: o bi-set "${g}" deve ter exatamente 2 exercícios seguidos.`);
    }
    return { id, nome, exercicios };
  });

  // O mesmo id precisa significar sempre o mesmo exercício, porque o histórico é guardado por id.
  const nomes = new Map();
  for (const t of treinos) for (const e of t.exercicios) for (const x of [e, ...e.substitutos]) {
    if (!x.id) continue;
    if (!nomes.has(x.id)) nomes.set(x.id, x.nome);
    else if (nomes.get(x.id) !== x.nome) erros.push(`O id "${x.id}" aparece com dois nomes: "${nomes.get(x.id)}" e "${x.nome}".`);
  }
  if (p.aquecimento) avisos.push('O campo "aquecimento" foi ignorado: o app registra apenas o treino de força.');
  return erros.length ? { ok: false, erros: [...new Set(erros)], avisos } : { ok: true, erros: [], avisos, dados: { versao: 1, programa, treinos } };
}

export const mapaExercicios = (dados) => {
  const m = new Map();
  if (dados) for (const t of dados.treinos) for (const e of t.exercicios) for (const x of [e, ...e.substitutos]) if (!m.has(x.id)) m.set(x.id, x);
  return m;
};

// ---------- Medidas de uma sessão ----------
export const feitas = (ex) => ex.sets.filter((s) => s.ok);
export const concluidas = (sessoes) => sessoes.filter((s) => s.status === 'concluido').sort((a, b) => a.inicio - b.inicio);
// Epley com as repetições em reserva somadas às feitas. É estimativa.
export const e1rm = (carga, reps, rir) => carga * (1 + (reps + Math.min(rir ?? 0, 4)) / 30);
export const usaCarga = (ex) => ex.tipo_carga !== 'corporal' || ex.sets.some((s) => s.ok && s.carga > 0);

export function medir(ex) {
  const l = feitas(ex);
  if (!l.length) return null;
  const comCarga = usaCarga(ex);
  const est = l.map((s) => e1rm(s.carga || 0, s.reps, s.rir));
  return {
    series: l.length, comCarga,
    cargaMax: Math.max(...l.map((s) => s.carga || 0)),
    repsTotal: soma(l.map((s) => s.reps)), repsMedia: media(l.map((s) => s.reps)), repsMax: Math.max(...l.map((s) => s.reps)),
    e1rm: Math.max(...est),
    // Valor usado para comparar sessões: força estimada média, ou repetições + reserva quando não há carga.
    indice: comCarga ? media(est) : media(l.map((s) => s.reps + Math.min(s.rir ?? 0, 4))),
    volume: soma(l.map((s) => (s.carga || 0) * s.reps * (ex.multiplicador_volume || 1))),
    rir: media(l.map((s) => s.rir).filter((r) => r != null))
  };
}
export const volumeSessao = (s) => soma(s.exercicios.map((e) => medir(e)?.volume || 0));
export const seriesSessao = (s) => soma(s.exercicios.map((e) => feitas(e).length));

export function duracaoMin(s) {
  if (s.duracaoMin != null) return s.duracaoMin;
  const ts = s.exercicios.flatMap((e) => feitas(e).map((x) => x.ts || 0));
  return Math.max(1, Math.round(((ts.length ? Math.max(...ts) : s.inicio) - s.inicio) / 60000));
}

// Todas as vezes em que um exercício foi feito, da mais antiga à mais recente.
export const historicoEx = (sessoes, id) => concluidas(sessoes).flatMap((s) => {
  const ex = s.exercicios.find((e) => e.id === id && feitas(e).length);
  return ex ? [{ sessao: s, ex, m: medir(ex) }] : [];
});

export function cargaTrabalho(ex) {
  const c = new Map();
  for (const s of feitas(ex)) c.set(s.carga || 0, (c.get(s.carga || 0) || 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
}

const TOLERANCIA_QUEDA = 0.025;
export function quedaDupla(hist) {
  if (hist.length < 3) return false;
  const [a, b, c] = hist.slice(-3).map((h) => h.m.indice);
  return b < a * (1 - TOLERANCIA_QUEDA) && c < b * (1 - TOLERANCIA_QUEDA);
}

// ---------- Progressão ----------
const naGrade = (v, inc) => Math.round((Math.round(v / inc) * inc) * 1000) / 1000;

export function sugerir(ex, sessoes, rirAlvo, programaId) {
  const hist = historicoEx(sessoes, ex.id);
  const inc = ex.incremento_kg, meio = Math.round((ex.reps[0] + ex.reps[1]) / 2);
  const ult = hist.at(-1);
  if (ex.carga_inicial_kg != null && !hist.some((h) => h.sessao.programaId === programaId)) {
    return { acao: 'inicial', carga: ex.carga_inicial_kg, reps: meio, motivo: 'Carga inicial definida pelo treinador.' };
  }
  if (!ult) {
    return { acao: 'sem-historico', carga: null, reps: meio, motivo: ex.tipo_carga === 'corporal' && !ex.carga_max_kg
      ? `Primeira vez: faça até restarem ${faixa(rirAlvo)} repetições na reserva.`
      : `Primeira vez: escolha uma carga que permita cerca de ${meio} repetições com RIR ${faixa(rirAlvo)}.` };
  }
  const l = feitas(ult.ex), base = cargaTrabalho(ult.ex), [min, max] = ex.reps;
  const corporal = !ult.m.comCarga;
  const alvoAnt = ult.ex.rirAlvo || ult.ex.rir || rirAlvo;
  const dor = ult.ex.dor?.nota || 0;
  const r = (acao, carga, reps, motivo) => ({ acao, carga, reps, motivo, ultima: ult });

  if (dor >= 4) return r('dor', base, min, `Dor ${dor}/10 na última vez: considere trocar o exercício. Não aumente a carga.`);
  const antes = ult.ex.reps || ex.reps;
  if (antes[0] !== min || antes[1] !== max) {
    if (corporal) return r('faixa', base, min, `Faixa mudou para ${faixa(ex.reps)} repetições.`);
    const alvo = Math.max(inc, naGrade(ult.m.indice / (1 + (meio + media(rirAlvo)) / 30), inc));
    return r('faixa', alvo, meio, `Faixa mudou de ${faixa(antes)} para ${faixa(ex.reps)}: carga estimada pelo último desempenho.`);
  }
  const noTopo = l.length >= ex.series && l.every((s) => s.reps >= max && (s.carga || 0) >= base);
  const rirOk = l.every((s) => s.rir == null || s.rir >= alvoAnt[0]);
  if (noTopo && rirOk && ult.ex.tecnica === true && !dor) {
    if (corporal) return r('subir', base, max + 1, `Topo da faixa em todas as séries: passe de ${max} repetições.`);
    return r('subir', naGrade(base + inc, inc), min, `Topo da faixa em todas as séries: suba ${kg(inc)} kg.`);
  }
  if (!corporal && base > 0 && (l[0].reps < min || l.filter((s) => s.reps < min).length * 2 >= l.length)) {
    return r('reduzir', Math.max(0, naGrade(base - inc, inc)), min, `Abaixo de ${min} repetições: reduza ${kg(inc)} kg.`);
  }
  let motivo = 'Mantenha a carga e busque mais repetições.';
  if (noTopo) motivo = dor ? `Dor ${dor}/10 na última vez: mantenha a carga.` : ult.ex.tecnica === false ? 'Técnica a corrigir: mantenha a carga.' : !rirOk ? `Topo atingido com menos reserva que o alvo: repita com RIR ${faixa(rirAlvo)}.` : 'Topo atingido, mas a técnica não foi confirmada: repita a carga.';
  if (corporal && !noTopo) motivo = 'Busque mais repetições que na última vez.';
  return r('manter', base, Math.min(max, l[0].reps + (noTopo ? 0 : 1)), motivo);
}

// ---------- Programa ----------
export function semanaDoPrograma(sessoes, programaId, agora = Date.now()) {
  const p = sessoes.filter((s) => s.programaId === programaId).sort((a, b) => a.inicio - b.inicio)[0];
  return p ? Math.floor((agora - p.inicio) / (7 * DIA)) + 1 : 1;
}
export const rirDaSemana = (dados, ex, semana) => semana <= 1 && dados.programa.rir_primeira_semana ? dados.programa.rir_primeira_semana : ex.rir;

export function proximoTreino(dados, id) {
  const i = dados.treinos.findIndex((t) => t.id === id);
  return dados.treinos[(i + 1) % dados.treinos.length].id;
}

// Séries diretas por músculo se cada treino do programa for feito na frequência prevista.
export function seriesPlanejadas(dados) {
  const m = {}, fator = dados.programa.frequencia_semanal / dados.treinos.length;
  for (const t of dados.treinos) for (const e of t.exercicios) m[e.musculo] = (m[e.musculo] || 0) + e.series * fator;
  return m;
}

// ---------- Análises ----------
export const noPeriodo = (sessoes, de, ate = Infinity) => concluidas(sessoes).filter((s) => s.inicio >= de && s.inicio < ate);

export function porSemana(sessoes, de, ate = Date.now()) {
  const l = [];
  for (let t = inicioSemana(de); t <= ate; t = somaDias(t, 7)) {
    const ss = noPeriodo(sessoes, t, somaDias(t, 7));
    const rir = ss.flatMap((s) => s.exercicios.flatMap((e) => feitas(e).map((x) => x.rir))).filter((r) => r != null);
    l.push({ inicio: t, sessoes: ss, treinos: ss.length, series: soma(ss.map(seriesSessao)), volume: soma(ss.map(volumeSessao)), minutos: soma(ss.map(duracaoMin)), rir: media(rir) });
  }
  return l;
}

export function porMusculo(sessoes) {
  const m = {};
  const de = (n) => (m[n] ||= { diretas: 0, indiretas: 0, volume: 0, sessoes: new Set() });
  for (const s of sessoes) for (const e of s.exercicios) {
    const n = feitas(e).length;
    if (!n) continue;
    const x = de(e.musculo); x.diretas += n; x.volume += medir(e).volume; x.sessoes.add(s.id);
    for (const q of e.secundarios || []) de(q).indiretas += n;
  }
  return m;
}

export function situacao(hist) {
  if (hist.length < 3) return { tipo: 'novo', texto: 'Poucos dados' };
  if (quedaDupla(hist)) return { tipo: 'queda', texto: 'Queda em 2 sessões' };
  const j = hist.slice(-4), v = j.at(-1).m.indice / j[0].m.indice - 1;
  if (v > 0.02) return { tipo: 'subindo', texto: 'Progredindo' };
  if (v < -0.02) return { tipo: 'baixo', texto: 'Abaixo das últimas sessões' };
  return hist.length >= 4 ? { tipo: 'parado', texto: 'Estável' } : { tipo: 'novo', texto: 'Poucos dados' };
}

// Recorde = superar uma marca anterior. A primeira sessão só cria a referência.
export function recordes(sessoes) {
  const marca = new Map(), eventos = [];
  for (const s of concluidas(sessoes)) for (const e of s.exercicios) {
    const m = medir(e);
    if (!m) continue;
    const a = marca.get(e.id);
    if (!a) { marca.set(e.id, { id: e.id, nome: e.nome, comCarga: m.comCarga, carga: m.cargaMax, cargaEm: s.inicio, e1rm: m.e1rm, e1rmEm: s.inicio, reps: m.repsMax, repsEm: s.inicio, volume: m.volume, volumeEm: s.inicio, n: 1 }); continue; }
    a.n++; a.comCarga ||= m.comCarga;
    const ev = (tipo, antes, depois) => eventos.push({ tipo, id: e.id, nome: e.nome, antes, depois, quando: s.inicio, sessao: s.id });
    if (m.comCarga) {
      if (m.cargaMax > a.carga) { ev('carga', a.carga, m.cargaMax); a.carga = m.cargaMax; a.cargaEm = s.inicio; }
      if (m.e1rm > a.e1rm * 1.0001) { ev('e1rm', a.e1rm, m.e1rm); a.e1rm = m.e1rm; a.e1rmEm = s.inicio; }
      if (m.volume > a.volume) { a.volume = m.volume; a.volumeEm = s.inicio; }
    }
    if (m.repsMax > a.reps) { if (!m.comCarga) ev('reps', a.reps, m.repsMax); a.reps = m.repsMax; a.repsEm = s.inicio; }
  }
  return { marcas: [...marca.values()], eventos: eventos.reverse() };
}

export function esforco(sessoes) {
  const dist = [0, 0, 0, 0, 0];
  let dentro = 0, acima = 0, abaixo = 0;
  const porOrdem = [], quedas = [];
  for (const s of sessoes) for (const e of s.exercicios) {
    const l = feitas(e), alvo = e.rirAlvo || e.rir;
    l.forEach((x, i) => {
      if (x.rir == null) return;
      dist[Math.min(4, x.rir)]++;
      if (x.rir < alvo[0]) abaixo++; else if (x.rir > alvo[1]) acima++; else dentro++;
      (porOrdem[i] ||= []).push(x.rir);
    });
    if (l.length >= 2 && l.every((x) => (x.carga || 0) === (l[0].carga || 0))) quedas.push({ nome: e.nome, id: e.id, q: 1 - l.at(-1).reps / l[0].reps });
  }
  return { dist, total: soma(dist), dentro, acima, abaixo, porOrdem: porOrdem.map(media), quedaReps: media(quedas.map((q) => q.q)), quedas };
}

export function dores(sessoes) {
  return concluidas(sessoes).flatMap((s) => s.exercicios.filter((e) => e.dor?.nota).map((e) => ({ ...e.dor, exercicio: e.nome, id: e.id, quando: s.inicio, sessao: s.id }))).reverse();
}

export function destaques({ sessoes, dados, de, agora = Date.now(), resolver }) {
  const l = [], sel = noPeriodo(sessoes, de);
  if (!sel.length) return l;
  const nomes = (a) => a.length > 3 ? `${a.slice(0, 3).join(', ')} e mais ${a.length - 3}` : a.join(', ');
  const semanas = Math.max(1, Math.min((agora - Math.max(de, sel[0].inicio)) / (7 * DIA), 520));
  const ids = [...new Set(sel.flatMap((s) => s.exercicios.filter((e) => feitas(e).length).map((e) => e.id)))];
  const hist = new Map(ids.map((i) => [i, historicoEx(sessoes, i)]));
  const nome = (i) => hist.get(i).at(-1).ex.nome;

  const caindo = ids.filter((i) => quedaDupla(hist.get(i))).map(nome);
  if (caindo.length) l.push({ nivel: 'atencao', titulo: 'Queda em 2 sessões seguidas', texto: `${nomes(caindo)}. Verifique sono, alimentação, dor e adesão antes de mudar o treino.` });
  const d = dores(sel), cont = {};
  d.forEach((x) => (cont[x.exercicio] = (cont[x.exercicio] || 0) + 1));
  const rep = Object.keys(cont).filter((k) => cont[k] >= 2);
  if (rep.length) l.push({ nivel: 'atencao', titulo: 'Dor repetida', texto: `${nomes(rep)}: dor em 2 ou mais treinos. Troque o exercício e informe o treinador.` });

  if (dados) {
    const prontos = dados.treinos.flatMap((t) => t.exercicios.map((e) => resolver(t.id, e))).filter((e, i, a) => a.findIndex((x) => x.id === e.id) === i && sugerir(e, sessoes, e.rir, dados.programa.id).acao === 'subir').map((e) => e.nome);
    if (prontos.length) l.push({ nivel: 'bom', titulo: 'Prontos para subir', texto: nomes(prontos) + '.' });
    if (semanas >= 2) {
      const plano = seriesPlanejadas(dados), feito = porMusculo(sel);
      const falta = Object.keys(plano).filter((m) => (feito[m]?.diretas || 0) / semanas < plano[m] * 0.75);
      if (falta.length) l.push({ nivel: 'info', titulo: 'Volume abaixo do planejado', texto: `${nomes(falta)}: menos de 75% das séries previstas por semana.` });
      const f = sel.length / semanas;
      if (f < dados.programa.frequencia_semanal * 0.75) l.push({ nivel: 'info', titulo: 'Frequência abaixo do previsto', texto: `${dec1(f)} treinos por semana, com ${dados.programa.frequencia_semanal} previstos.` });
    }
  }
  const parado = ids.filter((i) => situacao(hist.get(i)).tipo === 'parado').map(nome);
  if (parado.length) l.push({ nivel: 'info', titulo: 'Estáveis nas últimas 4 sessões', texto: `${nomes(parado)}.` });
  const e = esforco(sel);
  if (e.total >= 20 && e.acima / e.total > 0.4) l.push({ nivel: 'info', titulo: 'Séries mais leves que o alvo', texto: `${Math.round(e.acima / e.total * 100)}% das séries sobraram com mais RIR que o previsto.` });
  if (e.total >= 20 && e.abaixo / e.total > 0.4) l.push({ nivel: 'info', titulo: 'Séries mais pesadas que o alvo', texto: `${Math.round(e.abaixo / e.total * 100)}% das séries terminaram com menos RIR que o previsto.` });
  if (e.quedas.length >= 8 && e.quedaReps > 0.25) l.push({ nivel: 'info', titulo: 'Repetições caem muito entre as séries', texto: `Queda média de ${Math.round(e.quedaReps * 100)}% da primeira à última. Cumpra o descanso inteiro.` });
  const pul = {};
  sel.forEach((s) => s.exercicios.forEach((x) => { if (x.pulado) pul[x.nome] = (pul[x.nome] || 0) + 1; }));
  const mp = Object.keys(pul).filter((k) => pul[k] >= 2);
  if (mp.length) l.push({ nivel: 'info', titulo: 'Pulados com frequência', texto: `${nomes(mp)}.` });
  const rec = recordes(sessoes).eventos.filter((r) => r.quando >= de && r.tipo !== 'e1rm');
  if (rec.length) l.push({ nivel: 'bom', titulo: `${rec.length} ${rec.length === 1 ? 'recorde' : 'recordes'} no período`, texto: nomes([...new Set(rec.map((r) => r.nome))]) + '.' });
  return l;
}

// ---------- Textos para o treinador ----------
const TEXTO_DOR = { articular: 'articular', aguda: 'aguda/pontada', progressiva: 'progressiva', muscular: 'muscular' };
export const textoDor = (d) => `${d.nota}/10${d.local ? `, ${d.local}` : ''}${d.tipo ? `, ${TEXTO_DOR[d.tipo]}` : ''}`;

export function linhaSets(ex) {
  const l = feitas(ex);
  if (!l.length) return '';
  const cargas = l.map((s) => s.carga || 0), iguais = cargas.every((c) => c === cargas[0]);
  const c = !usaCarga(ex) ? 'peso do corpo' : iguais ? `${kg(cargas[0])} kg` : `${cargas.map(kg).join('/')} kg`;
  return `${c} | reps ${l.map((s) => s.reps).join('/')} | RIR ${l.map((s) => textoRir(s.rir)).join('/')}`;
}

export function resumoSessao(s, sugestoes = []) {
  const L = [`RESUMO DO TREINO - ${s.treinoNome}`, `Programa: ${s.programaNome} (${s.programaId}), semana ${s.semana}`, `Data: ${dataBR(s.inicio)} | Duração: ${duracaoMin(s)} min | Séries: ${seriesSessao(s)} | Volume: ${inteiro(volumeSessao(s))} kg`, ''];
  s.exercicios.forEach((e, i) => {
    const n = feitas(e).length;
    L.push(`${i + 1}. ${e.nome} [${e.id}]${e.biset ? ' (bi-set)' : ''}`);
    if (!n) { L.push(`   ${e.pulado ? 'PULADO' : 'NÃO FEITO'}`); return; }
    L.push(`   Alvo ${e.planejadas || e.series}x${faixa(e.reps)}, RIR ${faixa(e.rirAlvo || e.rir)}`, `   Feito ${n}/${e.planejadas || e.series}: ${linhaSets(e)}`);
    const extra = [e.tecnica === true ? 'técnica boa' : e.tecnica === false ? 'técnica ruim' : 'técnica não informada'];
    if (e.dor?.nota) extra.push(`dor ${textoDor(e.dor)}`);
    if (e.id !== e.slot) extra.push(`troca de ${e.nomeOriginal}`);
    L.push(`   ${extra.join(' | ')}`);
    const g = sugestoes.find((x) => x.id === e.id);
    if (g) L.push(`   Próxima: ${g.carga == null ? '' : usaCarga(e) ? `${kg(g.carga)} kg. ` : ''}${g.motivo}`);
  });
  if (!s.exercicios.some((e) => e.dor?.nota)) L.push('', 'Dor: 0/10');
  const c = s.checkin;
  if (c && Object.values(c).some(Boolean)) L.push('', `Queda investigada: sono ${c.sono || 'n/i'}; alimentação ${c.alimentacao || 'n/i'}; adesão ${c.adesao || 'n/i'}`);
  if (s.obs) L.push('', `Observações: ${s.obs}`);
  return L.join('\n');
}

export function relatorioPrograma(sessoes, id, dados, trocas = {}) {
  const l = concluidas(sessoes).filter((s) => s.programaId === id);
  if (!l.length) return null;
  const ini = l[0].inicio, fim = l.at(-1).inicio, sem = Math.max(1, Math.ceil((fim - ini + 1) / (7 * DIA)));
  const L = ['RELATÓRIO DO PROGRAMA', `${l.at(-1).programaNome} (${id})`, `Período: ${dataBR(ini)} a ${dataBR(fim)} (${sem} ${sem === 1 ? 'semana' : 'semanas'}${dados ? ` de ${dados.programa.duracao_semanas}` : ''})`,
    `Treinos: ${l.length} (${dec1(l.length / sem)} por semana${dados ? `, previstos ${dados.programa.frequencia_semanal}` : ''}) | Duração média: ${inteiro(media(l.map(duracaoMin)))} min`,
    `Séries: ${soma(l.map(seriesSessao))} | Volume total: ${inteiro(soma(l.map(volumeSessao)))} kg`, ''];
  const porT = {};
  l.forEach((s) => (porT[s.treinoNome] = (porT[s.treinoNome] || 0) + 1));
  L.push(`Por treino: ${Object.entries(porT).map(([k, v]) => `${k} ${v}x`).join('; ')}`, '', 'EVOLUÇÃO POR EXERCÍCIO [id]');
  const ids = [...new Set(l.flatMap((s) => s.exercicios.map((e) => e.id)))];
  for (const i of ids) {
    const h = historicoEx(l, i);
    if (!h.length) continue;
    const a = h[0], b = h.at(-1);
    L.push(`- ${b.ex.nome} [${i}]: ${h.length}x | início ${linhaSets(a.ex)} | atual ${linhaSets(b.ex)}${h.length > 1 && a.m.indice > 0 ? ` | desempenho ${b.m.indice >= a.m.indice ? '+' : ''}${dec1((b.m.indice / a.m.indice - 1) * 100)}%` : ''} | ${situacao(h).texto}`);
  }
  L.push('', 'SÉRIES POR MÚSCULO POR SEMANA (diretas / indiretas)');
  const pm = porMusculo(l), plano = dados ? seriesPlanejadas(dados) : {};
  for (const k of Object.keys(pm).sort((a, b) => pm[b].diretas - pm[a].diretas)) L.push(`- ${k}: ${dec1(pm[k].diretas / sem)} / ${dec1(pm[k].indiretas / sem)}${plano[k] ? ` (planejadas ${dec1(plano[k])})` : ''}`);
  const e = esforco(l);
  if (e.total) L.push('', `ESFORÇO: ${Math.round(e.dentro / e.total * 100)}% das séries no RIR alvo, ${Math.round(e.acima / e.total * 100)}% mais leves, ${Math.round(e.abaixo / e.total * 100)}% mais pesadas`);
  const tr = {}, pu = {};
  l.forEach((s) => s.exercicios.forEach((x) => { if (x.id !== x.slot && feitas(x).length) { const k = `${x.nomeOriginal} por ${x.nome}`; tr[k] = (tr[k] || 0) + 1; } if (x.pulado) pu[x.nome] = (pu[x.nome] || 0) + 1; }));
  const lista = (o) => Object.entries(o).map(([k, v]) => `${k} (${v}x)`).join('; ') || 'nenhum';
  L.push('', `TROCAS: ${lista(tr)}`, `PULADOS: ${lista(pu)}`);
  const d = dores(l);
  L.push('', d.length ? 'DORES' : 'DORES: nenhuma registrada', ...d.map((x) => `- ${dataCurta(x.quando)} ${x.exercicio}: ${textoDor(x)}`));
  const tec = l.flatMap((s) => s.exercicios.filter((x) => x.tecnica === false).map((x) => x.nome));
  L.push(`TÉCNICA RUIM: ${lista(tec.reduce((o, n) => ((o[n] = (o[n] || 0) + 1), o), {}))}`);
  const obs = l.filter((s) => s.obs);
  if (obs.length) L.push('', 'OBSERVAÇÕES', ...obs.map((s) => `- ${dataCurta(s.inicio)} ${s.treinoNome}: ${s.obs}`));
  return L.join('\n');
}
