import * as N from './nucleo.js';
import * as D from './dados.js';
import { html, barras, linha, ranking, mini, ativarGraficos } from './graficos.js';

const { kg, faixa, textoRir, dataBR, dataCurta, inteiro, dec1, feitas, medir } = N;
const VERSAO = '1.0';
const $ = (s, r = document) => r.querySelector(s);
const tela = $('#tela'), folhaEl = $('#folha');

// ---------- Dados ----------
const CONFIG = { ativo: null, trocas: {}, inc: {}, ponteiro: {}, som: true, semNuvem: false };
const config = () => ({ ...CONFIG, ...(D.ler('config') || {}) });
const mudarConfig = (f) => { const c = structuredClone(config()); f(c); D.gravar('config', c); };
const programas = () => D.listar('prog:').sort((a, b) => b.importado - a.importado);
const programa = (id) => D.ler(`prog:${id}`)?.dados || null;
const ativo = () => programa(config().ativo);
const sessoes = () => D.listar('sess:');
const sessao = (id) => D.ler(`sess:${id}`);
const emAndamento = () => sessoes().filter((s) => s.status === 'andamento').sort((a, b) => b.inicio - a.inicio)[0] || null;
const salvar = (s) => D.gravar(`sess:${s.id}`, s);

function resolver(treinoId, e, progId = config().ativo) {
  const c = config(), sub = c.trocas[progId]?.[`${treinoId}/${e.id}`];
  const s = sub && e.substitutos.find((x) => x.id === sub);
  return comIncremento(s ? { ...e, ...s, biset: e.biset, slot: e.id, nomeOriginal: e.nome } : { ...e, slot: e.id, nomeOriginal: e.nome });
}
function comIncremento(e) { const i = config().inc[e.id]; return i ? { ...e, incremento_kg: i } : e; }
const sugestao = (e, rirAlvo, progId) => N.sugerir(e, sessoes(), rirAlvo, progId);
function treinoSugerido(p) {
  const id = config().ponteiro[p.programa.id];
  return p.treinos.find((t) => t.id === id) || p.treinos[0];
}
// Instruções de um exercício, procuradas no programa da sessão e depois nos demais.
function instrucoes(id, progId) {
  for (const p of [programa(progId), ...programas().map((x) => x.dados)]) { const e = p && N.mapaExercicios(p).get(id); if (e) return e; }
  return null;
}

// ---------- Navegação ----------
const ICONE = {
  hoje: '<path d="M4 9v6M7 6v12M17 6v12M20 9v6M7 12h10"/>', historico: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  analises: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>', programas: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'
};
const MENU = [['hoje', 'Hoje'], ['historico', 'Histórico'], ['analises', 'Análises'], ['programas', 'Programas']];
const ir = (h) => { if (location.hash === `#/${h}`) desenhar(); else location.hash = `#/${h}`; };
let rotaAnterior = '';

function desenhar() {
  const rota = location.hash.replace(/^#\/?/, '') || 'hoje';
  const [a, b, c] = rota.split('/').map(decodeURIComponent);
  const TELAS = { hoje: telaHoje, treino: telaTreino, finalizar: telaFinalizar, historico: () => b ? telaSessao(b, c) : telaHistorico(), analises: () => telaAnalises(b || 'resumo', c), programas: () => b ? telaPrograma(b) : telaProgramas(), importar: telaImportar, ajustes: telaAjustes, nuvem: telaNuvem, entrar: telaEntrar, ajuda: telaAjuda };
  const y = rota === rotaAnterior ? window.scrollY : 0;
  tela.innerHTML = String((TELAS[a] || telaHoje)());
  const foco = ['treino', 'finalizar'].includes(a);
  document.body.classList.toggle('foco', foco);
  $('#menu').innerHTML = String(html`${MENU.map(([k, n]) => html`<a href="#/${k}" ${k === a || (k === 'programas' && a === 'importar') ? html`aria-current="page"` : ''}>${bruto(`<svg viewBox="0 0 24 24" aria-hidden="true">${ICONE[k]}</svg>`)}<span>${n}</span></a>`)}`);
  ativarGraficos(tela);
  window.scrollTo(0, y);
  const chip = $('.abas [aria-current]'); if (chip) chip.parentElement.scrollLeft = chip.offsetLeft - 60;
  if (rota !== rotaAnterior && rotaAnterior) { const h = $('h1', tela); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  rotaAnterior = rota;
  telaAcesa(foco);
}
// Somente para trechos fixos escritos neste arquivo, nunca para dados.
const bruto = (s) => Object.assign(html``, { s });

const cab = (titulo, { voltar, sub, acao } = {}) => html`<header class="topo">${voltar && html`<a class="icone" href="#/${voltar}" aria-label="Voltar">${bruto('<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>')}</a>`}<div><h1>${titulo}</h1>${sub && html`<p class="fraco">${sub}</p>`}</div>${acao}</header>`;
const engrenagem = () => html`<a class="icone" href="#/ajustes" aria-label="Ajustes">${bruto('<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>')}</a>`;
const vazio = (t, x, acao) => html`<div class="cartao vazio"><strong>${t}</strong><p>${x}</p>${acao}</div>`;
const tile = (r, v, d) => html`<div class="tile"><span>${r}</span><b>${v}</b>${d && html`<small>${d}</small>`}</div>`;
const variacao = (a, b, ref) => b ? `${a >= b ? '▲ +' : '▼ '}${dec1((a / b - 1) * 100)}% ${ref}` : '';

// ---------- Folha, aviso e confirmação ----------
function folha(titulo, corpo) {
  folhaEl.innerHTML = String(html`<div class="folha-topo"><h2>${titulo}</h2><button class="icone" data-a="fecharFolha" aria-label="Fechar">${bruto('<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>')}</button></div>${corpo}`);
  if (!folhaEl.open) folhaEl.showModal();
  folhaEl.scrollTop = 0;
}
const fecharFolha = () => folhaEl.open && folhaEl.close();
folhaEl.addEventListener('click', (e) => { if (e.target === folhaEl) fecharFolha(); });
let aoConfirmar = null, tAviso;
function confirmar(titulo, texto, botao, f) { aoConfirmar = f; folha(titulo, html`<p>${texto}</p><button class="principal" data-a="confirmado">${botao}</button><button class="secundario" data-a="fecharFolha">Cancelar</button>`); }
function aviso(texto, acao) {
  const el = $('#aviso');
  el.innerHTML = String(html`<span>${texto}</span>${acao && html`<button data-a="${acao[1]}">${acao[0]}</button>`}`);
  el.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => { el.hidden = true; }, acao ? 7000 : 3500);
}
async function copiar(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {
    const a = document.createElement('textarea'); a.value = t; (folhaEl.open ? folhaEl : document.body).append(a); a.select();
    const ok = document.execCommand('copy'); a.remove(); return ok;
  }
}
async function compartilhar(texto) {
  const ok = await copiar(texto);
  if (navigator.share) { try { await navigator.share({ text: texto }); } catch (e) { if (e.name !== 'AbortError') aviso('Compartilhamento indisponível.'); } }
  aviso(ok ? 'Resumo copiado. Cole na conversa com o treinador.' : 'Não foi possível copiar. Selecione o texto manualmente.');
}
function baixar(nome, texto, tipo = 'application/json') {
  const u = URL.createObjectURL(new Blob([texto], { type: tipo })), a = document.createElement('a');
  a.href = u; a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000);
}

// ---------- Hoje ----------
function linhaNuvem() {
  const n = D.infoNuvem();
  if (n.config && !n.logado && !config().semNuvem) return html`<div class="cartao faixa"><div><strong>Entre para salvar na nuvem</strong><p>Sem entrar, os treinos ficam só neste aparelho.</p></div><a class="secundario" href="#/entrar">Entrar</a></div>`;
  if (n.logado && n.fase === 'erro') return html`<div class="cartao faixa alerta"><div><strong>Atenção: sincronização parada</strong><p>${n.erro}</p></div><a class="secundario" href="#/${n.email ? 'ajustes' : 'entrar'}">Ver</a></div>`;
  return '';
}
function telaHoje() {
  const p = ativo(), s = emAndamento(), topo = cab('Hoje', { sub: p?.programa.nome, acao: engrenagem() });
  const andamento = s && html`<section class="cartao destaque"><span class="etiqueta">Em andamento</span><h2>${s.treinoNome}</h2><p>${N.seriesSessao(s)} séries feitas. Início em ${dataCurta(s.inicio)}, ${new Date(s.inicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.</p><a class="principal" href="#/treino">Continuar treino</a><button class="texto" data-a="descartar">Descartar este treino</button></section>`;
  if (!p) return html`${topo}${linhaNuvem()}${andamento}<section class="cartao vazio"><strong>Nenhum treino importado</strong><p>Use o arquivo enviado pelo treinador.</p><a class="principal" href="#/importar">Importar treino</a></section>`;
  const t = treinoSugerido(p), sem = N.semanaDoPrograma(sessoes(), p.programa.id), ini = N.inicioSemana(Date.now());
  const feitos = N.noPeriodo(sessoes(), ini).length;
  return html`${topo}${linhaNuvem()}
    ${sem > p.programa.duracao_semanas && html`<div class="cartao faixa"><div><strong>Programa concluído</strong><p>${p.programa.duracao_semanas} semanas completas. Envie o relatório e peça a revisão.</p></div><a class="secundario" href="#/analises/relatorio">Relatório</a></div>`}
    ${andamento}
    <section class="cartao ${s ? '' : 'destaque'}"><span class="etiqueta">Treino sugerido</span><h2>${t.nome}</h2>
      <p class="fraco">${t.exercicios.length} exercícios, ${t.exercicios.reduce((a, e) => a + e.series, 0)} séries. Semana ${Math.min(sem, 99)} de ${p.programa.duracao_semanas}.</p>
      ${!s && html`<button class="principal" data-a="comecar" data-id="${t.id}">Começar treino</button>`}
      <ol class="lista-ex">${t.exercicios.map((e0) => { const e = resolver(t.id, e0), g = sugestao(e, N.rirDaSemana(p, e, sem), p.programa.id); return html`<li><button data-a="comoFazer" data-id="${e.id}" data-prog="${p.programa.id}"><span><b>${e.nome}</b><small>${e.musculo}${e.biset ? ' · bi-set' : ''}</small></span><span class="dir"><b>${e.series}x${faixa(e.reps)}</b><small>${g.carga ? `${kg(g.carga)} kg` : ''}</small></span></button></li>`; })}</ol>
      <div class="dupla"><button class="secundario" data-a="escolherTreino">Escolher outro</button><button class="secundario" data-a="pularTreino">Pular</button></div></section>
    <section class="tiles">${tile('Treinos nesta semana', `${feitos} de ${p.programa.frequencia_semanal}`)}${tile('Último treino', N.concluidas(sessoes()).at(-1) ? dataCurta(N.concluidas(sessoes()).at(-1).inicio) : '–', N.concluidas(sessoes()).at(-1)?.treinoNome)}</section>`;
}

function criarSessao(treinoId) {
  const p = ativo(), t = p.treinos.find((x) => x.id === treinoId), semana = N.semanaDoPrograma(sessoes(), p.programa.id), agora = Date.now();
  const s = { id: `${agora}-${Math.random().toString(36).slice(2, 7)}`, status: 'andamento', programaId: p.programa.id, programaNome: p.programa.nome, treinoId: t.id, treinoNome: t.nome, semana, inicio: agora, fim: null, atual: 0, obs: '',
    exercicios: t.exercicios.map((e0) => entrada(resolver(t.id, e0), N.rirDaSemana(p, e0, semana))) };
  salvar(s);
}
const entrada = (e, rirAlvo) => ({ id: e.id, slot: e.slot, nomeOriginal: e.nomeOriginal, nome: e.nome, musculo: e.musculo, secundarios: e.secundarios, series: e.series, planejadas: e.series, reps: e.reps, rir: e.rir, rirAlvo, descanso_seg: e.descanso_seg, tipo_carga: e.tipo_carga, incremento_kg: e.incremento_kg, carga_max_kg: e.carga_max_kg, multiplicador_volume: e.multiplicador_volume, por_lado: e.por_lado, carga_inicial_kg: e.carga_inicial_kg, biset: e.biset, sets: [], pulado: false, tecnica: null, dor: null });

// ---------- Treino ----------
const rascunhos = new Map();
const grupos = (s) => s.exercicios.reduce((g, e, i) => { const u = g.at(-1); if (e.biset && u && s.exercicios[u[0]].biset === e.biset) u.push(i); else g.push([i]); return g; }, []);
const completo = (e) => e.pulado || e.sets.length >= e.series;
const sessaoAntes = (s) => sessoes().filter((x) => x.id !== s.id);
const sugestaoNa = (s, e) => N.sugerir({ ...e, series: e.planejadas }, sessaoAntes(s), e.rirAlvo, s.programaId);
function rascunho(s, i) {
  const e = s.exercicios[i], k = `${s.id}/${i}/${e.id}/${e.sets.length}`;
  if (!rascunhos.has(k)) {
    const u = e.sets.at(-1);
    if (u) rascunhos.set(k, { carga: u.carga, reps: u.reps, rir: u.rir });
    else { const g = sugestaoNa(s, e); rascunhos.set(k, { carga: g.carga ?? (e.tipo_carga === 'corporal' ? 0 : null), reps: g.reps, rir: null }); }
  }
  return rascunhos.get(k);
}
const ROTULO_CARGA = { halter: 'kg em cada halter', maquina: 'kg na máquina', polia: 'kg na polia', barra: 'kg em anilhas, somando os dois lados', corporal: 'kg extras' };
const rotuloCarga = (e) => e.tipo_carga === 'halter' && e.multiplicador_volume === 1 ? 'kg do halter' : ROTULO_CARGA[e.tipo_carga];
const tempo = (seg) => `${Math.floor(seg / 60)}:${String(Math.round(seg % 60)).padStart(2, '0')}`;

// O mesmo editor serve para a série atual e para corrigir séries já feitas.
function editorSerie(e, r, alvo) {
  const temCarga = e.tipo_carga !== 'corporal' || e.carga_max_kg > 0 || r.carga > 0, max = Math.max(e.carga_max_kg, r.carga || 0);
  return html`<div class="editor" data-alvo="${alvo}">${temCarga && html`
    <div class="campo"><div class="rotulo"><label for="c-${alvo}">Carga</label><small>${rotuloCarga(e)}</small></div>
      <div class="passo"><button data-a="passo" data-c="carga" data-d="-1" aria-label="Diminuir carga">−</button><input id="c-${alvo}" class="numero" inputmode="decimal" autocomplete="off" data-i="cargaTexto" value="${r.carga == null ? '' : kg(r.carga)}" placeholder="–"><button data-a="passo" data-c="carga" data-d="1" aria-label="Aumentar carga">+</button></div>
      <input type="range" min="0" max="${max}" step="${e.incremento_kg}" value="${r.carga || 0}" data-i="cargaSlide" aria-label="Carga em kg" style="--p:${max ? (r.carga || 0) / max * 100 : 0}%"></div>`}
    <div class="campo"><div class="rotulo"><span>Repetições</span><small>${e.por_lado ? 'de cada lado' : `alvo ${faixa(e.reps)}`}</small></div>
      <div class="passo"><button data-a="passo" data-c="reps" data-d="-1" aria-label="Diminuir repetições">−</button><output class="numero">${r.reps}</output><button data-a="passo" data-c="reps" data-d="1" aria-label="Aumentar repetições">+</button></div></div>
    <div class="campo"><div class="rotulo"><span>RIR</span><small>quantas ainda faria · alvo ${faixa(e.rirAlvo || e.rir)}</small></div>
      <div class="opcoes rir" role="group" aria-label="Repetições em reserva">${[0, 1, 2, 3, 4].map((n) => html`<button data-a="rir" data-v="${n}" aria-pressed="${r.rir === n}">${textoRir(n)}</button>`)}</div></div></div>`;
}
const alvos = new Map(); // qual registro cada editor altera
function editorDe(el) { const x = el.closest('.editor'); return { caixa: x, ...alvos.get(x.dataset.alvo) }; }
function refletir(caixa, e, r, digitando) {
  const c = $('.numero[data-i]', caixa), sl = $('input[type=range]', caixa);
  if (c && !digitando) c.value = r.carga == null ? '' : kg(r.carga);
  if (sl) { if (r.carga > Number(sl.max)) sl.max = r.carga; sl.value = r.carga || 0; sl.style.setProperty('--p', `${Number(sl.max) ? (r.carga || 0) / Number(sl.max) * 100 : 0}%`); }
  $('output.numero', caixa).textContent = r.reps;
  caixa.querySelectorAll('.rir button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === r.rir)));
  atualizarBotao();
}
function atualizarBotao() {
  const b = $('#feita'), s = emAndamento(); if (!b || !s) return;
  const r = rascunho(s, Number(b.dataset.i)); b.textContent = r.carga == null ? 'Escolha a carga' : r.rir == null ? 'Marque o RIR' : 'Série feita';
  b.classList.toggle('falta', r.carga == null || r.rir == null);
}

function telaTreino() {
  const s = emAndamento();
  if (!s) return html`${cab('Treino', { voltar: 'hoje' })}${vazio('Nenhum treino em andamento', 'Comece um treino na tela Hoje.', html`<a class="principal" href="#/hoje">Ir para Hoje</a>`)}`;
  const gs = grupos(s); let gi = gs.findIndex((g) => g.includes(s.atual)); if (gi < 0) gi = 0;
  const g = gs[gi], prontos = gs.filter((x) => x.every((i) => completo(s.exercicios[i]))).length, i = g.includes(s.atual) ? s.atual : g[0], e = s.exercicios[i];
  const tudo = prontos === gs.length, blocoOk = g.every((k) => completo(s.exercicios[k]));
  alvos.clear();
  return html`<header class="topo treino"><a class="icone" href="#/hoje" aria-label="Sair e continuar depois">${bruto('<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>')}</a><div><h1>${s.treinoNome}</h1><p class="fraco"><span id="relogio">${Math.max(0, Math.floor((Date.now() - s.inicio) / 60000))} min</span> · bloco ${gi + 1} de ${gs.length}</p></div><button class="secundario curto" data-a="listaTreino">Lista</button></header>
    <div class="progresso" role="progressbar" aria-valuemin="0" aria-valuemax="${gs.length}" aria-valuenow="${prontos}" aria-label="Blocos concluídos"><i style="width:${prontos / gs.length * 100}%"></i></div>
    ${g.length > 1 && html`<p class="aviso-biset"><b>Bi-set:</b> alterne os dois exercícios. Descanse só depois do segundo.</p>`}
    ${g.map((k) => cartaoExercicio(s, k, k === i))}
    <footer class="acoes"><button class="secundario" data-a="bloco" data-n="${gi - 1}" aria-label="Anterior" ${gi === 0 ? 'disabled' : ''}>‹</button>
      ${!blocoOk && !completo(e) ? html`<button class="principal" id="feita" data-a="serieFeita" data-i="${i}">Série feita</button>` : tudo ? html`<a class="principal" href="#/finalizar">Finalizar treino</a>` : html`<button class="principal" data-a="proximoPendente">Próximo exercício</button>`}
      ${gi < gs.length - 1 ? html`<button class="secundario" data-a="bloco" data-n="${gi + 1}" aria-label="Próximo">›</button>` : html`<a class="secundario fim" href="#/finalizar">Fim</a>`}</footer>`;
}
function cartaoExercicio(s, i, aberto) {
  const e = s.exercicios[i], g = sugestaoNa(s, e), ult = N.historicoEx(sessaoAntes(s), e.id).at(-1);
  const cabeca = html`<div class="ex-topo"><div><span class="etiqueta">${e.musculo}${e.id !== e.slot ? ' · troca' : ''}</span><h2>${e.nome}</h2></div><b class="conta" aria-label="${e.sets.length} de ${e.series} séries feitas">${e.pulado ? 'Pulado' : `${e.sets.length}/${e.series}`}</b></div>`;
  if (!aberto) return html`<button class="cartao recolhido" data-a="abrirEx" data-i="${i}">${cabeca}</button>`;
  const r = completo(e) ? null : rascunho(s, i);
  if (r) alvos.set('atual', { e, r });
  setTimeout(atualizarBotao);
  return html`<section class="cartao exercicio">${cabeca}
    <dl class="alvo-ex"><div><dt>Séries</dt><dd>${e.series} x ${faixa(e.reps)}</dd></div><div><dt>RIR</dt><dd>${faixa(e.rirAlvo)}</dd></div><div><dt>Descanso</dt><dd>${tempo(e.descanso_seg)}</dd></div></dl>
    <div class="referencias"><p><span>Última vez</span>${ult ? html`<b>${N.linhaSets(ult.ex).replaceAll(' | ', ' · ')}</b>` : html`<b>sem registro</b>`}</p><p><span>Hoje</span><q><b>${g.carga != null && (e.tipo_carga !== 'corporal' || g.carga > 0) ? `${kg(g.carga)} kg. ` : ''}</b>${g.motivo}</q></p></div>
    <div class="tripla"><button class="secundario" data-a="comoFazer" data-id="${e.id}" data-prog="${s.programaId}">Como fazer</button><button class="secundario" data-a="trocar" data-i="${i}">Trocar exercício</button><button class="secundario" data-a="dor" data-i="${i}">${e.dor?.nota ? `Dor ${e.dor.nota}/10` : 'Senti dor'}</button></div>
    ${e.sets.length > 0 && html`<ul class="series">${e.sets.map((x, k) => html`<li><button data-a="editarSerie" data-s="${s.id}" data-i="${i}" data-k="${k}"><span class="ok" aria-hidden="true">✓</span><span>Série ${k + 1}</span><b>${N.usaCarga(e) ? `${kg(x.carga)} kg x ` : ''}${x.reps}</b><small>RIR ${textoRir(x.rir)}</small><em>Corrigir</em></button></li>`)}</ul>`}
    ${r && html`<h3>Série ${e.sets.length + 1} de ${e.series}</h3>${editorSerie(e, r, 'atual')}`}
    ${e.pulado && html`<p>Exercício pulado. <button class="texto" data-a="pularEx" data-i="${i}">Voltar a fazer</button></p>`}
    ${!e.pulado && html`<div class="ajustes-serie"><button class="texto" data-a="maisSerie" data-i="${i}">+ Série</button>${e.series > Math.max(1, e.sets.length) && html`<button class="texto" data-a="menosSerie" data-i="${i}">− Série</button>`}<button class="texto" data-a="pularEx" data-i="${i}">Pular exercício</button></div>`}</section>`;
}
const naSessao = (f) => { const s = structuredClone(emAndamento()); f(s); salvar(s); desenhar(); return s; };

// ---------- Descanso ----------
let descanso = JSON.parse(localStorage.getItem('forca-descanso') || 'null'), audio = null;
function prepararSom() { if (!config().som) return; try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch { /* sem som */ } }
function apito() {
  if (config().som && audio) for (const t of [0, .25, .5]) { const o = audio.createOscillator(), v = audio.createGain(); o.frequency.value = 880; v.gain.value = .25; o.connect(v).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + .15); }
  navigator.vibrate?.([200, 100, 200]);
}
function iniciarDescanso(seg, prox) { if (!seg) return; prepararSom(); descanso = { fim: Date.now() + seg * 1000, total: seg, prox }; localStorage.setItem('forca-descanso', JSON.stringify(descanso)); tique(); }
function pararDescanso() { descanso = null; localStorage.removeItem('forca-descanso'); tique(); }
function tique() {
  const el = $('#descanso'), s = emAndamento(), rel = $('#relogio');
  if (rel && s) rel.textContent = `${Math.max(0, Math.floor((Date.now() - s.inicio) / 60000))} min`;
  if (!descanso || !s) { el.hidden = true; document.body.classList.remove('descansando'); return; }
  const f = Math.ceil((descanso.fim - Date.now()) / 1000);
  if (f <= 0) { if (f > -5) { apito(); aviso('Descanso concluído.'); } pararDescanso(); return; }
  el.hidden = false; document.body.classList.add('descansando');
  $('#d-tempo').textContent = tempo(f); $('#d-barra').style.width = `${f / descanso.total * 100}%`; $('#d-prox').textContent = descanso.prox || '';
}
setInterval(tique, 500);
let trava = null;
async function telaAcesa(quer) { try { if (quer && !trava && document.visibilityState === 'visible') { trava = await navigator.wakeLock?.request('screen'); trava?.addEventListener('release', () => { trava = null; }); } else if (!quer && trava) await trava.release(); } catch { trava = null; } }

// ---------- Finalizar ----------
function telaFinalizar() {
  const s = emAndamento(); if (!s) return telaTreino();
  const l = s.exercicios.map((e, i) => [e, i]).filter(([e]) => feitas(e).length), falta = s.exercicios.filter((e) => !completo(e)).length;
  const caindo = l.filter(([e]) => N.quedaDupla([...N.historicoEx(sessaoAntes(s), e.id), { m: medir(e) }])).map(([e]) => e.nome);
  if (!l.length) return html`${cab('Finalizar', { voltar: 'treino' })}${vazio('Nenhuma série registrada', 'Volte e registre ao menos uma série, ou descarte o treino.', html`<a class="principal" href="#/treino">Voltar ao treino</a><button class="texto" data-a="descartar">Descartar este treino</button>`)}`;
  const c = s.checkin || {};
  return html`${cab('Finalizar treino', { voltar: 'treino', sub: s.treinoNome })}
    <section class="tiles">${tile('Duração', `${N.duracaoMin(s)} min`)}${tile('Séries', N.seriesSessao(s))}</section>
    ${falta > 0 && html`<p class="nota">${falta} ${falta === 1 ? 'exercício ficou incompleto' : 'exercícios ficaram incompletos'}. Isso não gera cobrança no próximo treino.</p>`}
    <section class="cartao"><h2>A técnica foi boa?</h2><p class="fraco">A carga só sobe quando a técnica é confirmada.</p><button class="secundario" data-a="tecnicaTodas">Todas boas</button>
      <ul class="tecnica">${l.map(([e, i]) => html`<li><span>${e.nome}</span><div class="opcoes" role="group" aria-label="Técnica em ${e.nome}"><button data-a="tecnica" data-i="${i}" data-v="1" aria-pressed="${e.tecnica === true}">Boa</button><button data-a="tecnica" data-i="${i}" data-v="0" aria-pressed="${e.tecnica === false}">Ruim</button></div></li>`)}</ul></section>
    <section class="cartao"><h2>Sentiu dor?</h2><p class="fraco">Sem marcação, fica registrado 0 de 10.</p><ul class="tecnica">${l.map(([e, i]) => html`<li><span>${e.nome}</span><button class="secundario curto" data-a="dor" data-i="${i}">${e.dor?.nota ? `${e.dor.nota}/10` : 'Marcar'}</button></li>`)}</ul></section>
    ${caindo.length > 0 && html`<section class="cartao"><h2>Queda em 2 sessões seguidas</h2><p>${caindo.join(', ')}. Responda para o treinador investigar.</p>${[['sono', 'Sono', ['bom', 'regular', 'ruim']], ['alimentacao', 'Alimentação', ['normal', 'comi menos', 'comi mais']], ['adesao', 'Treinos feitos como previsto', ['sim', 'em parte', 'não']]].map(([k, n, o]) => html`<div class="campo"><span class="rotulo">${n}</span><div class="opcoes" role="group" aria-label="${n}">${o.map((v) => html`<button data-a="checkin" data-k="${k}" data-v="${v}" aria-pressed="${c[k] === v}">${v}</button>`)}</div></div>`)}</section>`}
    <section class="cartao"><label for="obs"><h2>Observação</h2></label><textarea id="obs" data-i="obs" maxlength="1000" rows="3" placeholder="Opcional">${s.obs}</textarea></section>
    <button class="principal" data-a="concluir">Concluir e ver resumo</button><button class="texto" data-a="descartar">Descartar este treino</button>`;
}

// ---------- Histórico ----------
let mesVisto = 0;
function telaHistorico() {
  const l = N.concluidas(sessoes()), topo = cab('Histórico', { sub: `${l.length} ${l.length === 1 ? 'treino concluído' : 'treinos concluídos'}`, acao: engrenagem() });
  if (!l.length) return html`${topo}${vazio('Nenhum treino concluído', 'Cada treino finalizado aparece aqui, com cargas, repetições e RIR.')}`;
  const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() - mesVisto);
  const dias = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), vaos = (d.getDay() + 6) % 7, porDia = {};
  l.forEach((s) => (porDia[N.chaveDia(s.inicio)] ||= []).push(s));
  const fim = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(), doMes = l.filter((s) => s.inicio >= d.getTime() && s.inicio < fim).reverse();
  return html`${topo}<section class="cartao"><div class="mes"><button class="icone" data-a="mes" data-d="1" aria-label="Mês anterior">‹</button><h2>${d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</h2><button class="icone" data-a="mes" data-d="-1" aria-label="Próximo mês" ${mesVisto === 0 ? 'disabled' : ''}>›</button></div>
    <div class="calendario">${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((x) => html`<span class="eixo">${x}</span>`)}${Array(vaos).fill(html`<span></span>`)}${Array.from({ length: dias }, (_, k) => { const t = new Date(d.getFullYear(), d.getMonth(), k + 1).getTime(), s = porDia[N.chaveDia(t)]; return s ? html`<a href="#/historico/${s.at(-1).id}" aria-label="Dia ${k + 1}: ${s.map((x) => x.treinoNome).join(', ')}">${k + 1}<small>${s.at(-1).treinoId.slice(0, 3)}</small></a>` : html`<span class="${N.chaveDia(t) === N.chaveDia(Date.now()) ? 'agora' : ''}">${k + 1}</span>`; })}</div></section>
    ${doMes.length ? html`<ul class="lista">${doMes.map(itemSessao)}</ul>` : html`<p class="nota">Nenhum treino neste mês.</p>`}`;
}
const itemSessao = (s) => html`<li><a href="#/historico/${s.id}"><span><b>${s.treinoNome}</b><small>${new Date(s.inicio).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}</small></span><span class="dir"><b>${N.seriesSessao(s)} séries</b><small>${N.duracaoMin(s)} min · ${inteiro(N.volumeSessao(s))} kg</small></span></a></li>`;

function telaSessao(id, novo) {
  const s = sessao(id);
  if (!s) return html`${cab('Treino', { voltar: 'historico' })}${vazio('Treino não encontrado', 'Ele pode ter sido excluído.')}`;
  const antes = N.concluidas(sessoes()).filter((x) => x.inicio < s.inicio), ant = antes.filter((x) => x.treinoId === s.treinoId && x.programaId === s.programaId).at(-1);
  const rec = N.recordes(sessoes()).eventos.filter((r) => r.sessao === id), vol = N.volumeSessao(s), musc = N.porMusculo([s]), esf = N.esforco([s]);
  const c = s.checkin;
  return html`${cab(novo ? 'Treino concluído' : s.treinoNome, { voltar: novo ? 'hoje' : 'historico', sub: `${novo ? `${s.treinoNome}, ` : ''}${dataBR(s.inicio)}, semana ${s.semana}` })}
    <button class="principal" data-a="enviar" data-id="${id}">Enviar ao treinador</button>
    <section class="tiles">${tile('Duração', `${N.duracaoMin(s)} min`, ant && `antes ${N.duracaoMin(ant)} min`)}${tile('Séries', N.seriesSessao(s), ant && `antes ${N.seriesSessao(ant)}`)}${tile('Volume', `${inteiro(vol)} kg`, ant && variacao(vol, N.volumeSessao(ant), 'sobre o anterior'))}${tile('RIR no alvo', esf.total ? `${Math.round(esf.dentro / esf.total * 100)}%` : '–', esf.total ? `${esf.dentro} de ${esf.total} séries` : '')}</section>
    ${rec.length > 0 && html`<section class="cartao"><h2>Recordes neste treino</h2><ul class="simples">${rec.map((r) => html`<li><b>${r.nome}</b><span>${textoRecorde(r)}</span></li>`)}</ul></section>`}
    <section class="cartao"><h2>Exercícios</h2>${s.exercicios.map((e, i) => {
      const m = medir(e), a = m && N.historicoEx(antes, e.id).at(-1), g = m && s === sessao(id) ? N.sugerir({ ...e, series: e.planejadas }, sessoes().filter((x) => x.inicio <= s.inicio), e.rir, s.programaId) : null;
      return html`<article class="ex-resumo"><div class="ex-topo"><div><h3>${e.nome}</h3><small class="fraco">${e.musculo} · alvo ${e.planejadas}x${faixa(e.reps)}, RIR ${faixa(e.rirAlvo)}</small></div>${m && a && html`<b class="delta">${variacao(m.indice, a.m.indice, '')}</b>`}</div>
      ${m ? html`<table><thead><tr><th>Série</th><th>Carga</th><th>Reps</th><th>RIR</th><th></th></tr></thead><tbody>${e.sets.map((x, k) => html`<tr><td>${k + 1}</td><td>${N.usaCarga(e) ? `${kg(x.carga)} kg` : 'corpo'}</td><td>${x.reps}</td><td>${textoRir(x.rir)}</td><td><button class="texto" data-a="editarSerie" data-s="${id}" data-i="${i}" data-k="${k}" aria-label="Corrigir série ${k + 1} de ${e.nome}">Corrigir</button></td></tr>`)}</tbody></table>
      <p class="fraco">${[e.tecnica === true ? 'Técnica boa' : e.tecnica === false ? 'Técnica ruim' : 'Técnica não informada', e.dor?.nota ? `dor ${N.textoDor(e.dor)}` : '', e.id !== e.slot ? `troca de ${e.nomeOriginal}` : ''].filter(Boolean).join(' · ')}</p><p><b>Próxima:</b> ${g.carga != null && N.usaCarga(e) ? `${kg(g.carga)} kg. ` : ''}${g.motivo}</p>` : html`<p class="fraco">${e.pulado ? 'Pulado' : 'Não feito'}</p>`}</article>`; })}
      <p class="fraco">A porcentagem compara a força estimada com a vez anterior do mesmo exercício.</p></section>
    ${ranking({ titulo: 'Séries por músculo', itens: Object.entries(musc).filter(([, v]) => v.diretas).sort((a, b) => b[1].diretas - a[1].diretas).map(([k, v]) => ({ rotulo: k, valor: v.diretas, extra: v.volume ? `${inteiro(v.volume)} kg` : '' })) })}
    ${(s.obs || c) && html`<section class="cartao"><h2>Anotações</h2>${s.obs && html`<p>${s.obs}</p>`}${c && html`<p>Sono: ${c.sono || 'não informado'}. Alimentação: ${c.alimentacao || 'não informado'}. Adesão: ${c.adesao || 'não informado'}.</p>`}</section>`}
    <div class="dupla"><button class="secundario" data-a="editarSessao" data-id="${id}">Editar data e notas</button><button class="secundario" data-a="excluirSessao" data-id="${id}">Excluir</button></div>`;
}
const textoRecorde = (r) => r.tipo === 'reps' ? `${r.antes} para ${r.depois} repetições` : `${r.tipo === 'carga' ? 'Carga' : 'Força estimada'}: ${dec1(r.antes)} para ${dec1(r.depois)} kg`;
function sugestoesDe(s) {
  const p = programa(s.programaId), sem = p ? N.semanaDoPrograma(sessoes(), s.programaId) : 2;
  return s.exercicios.filter((e) => feitas(e).length).map((e) => ({ id: e.id, ...N.sugerir({ ...e, series: e.planejadas }, sessoes().filter((x) => x.inicio <= s.inicio), p ? N.rirDaSemana(p, e, sem) : e.rir, s.programaId) }));
}

// ---------- Análises ----------
const ABAS = [['resumo', 'Resumo'], ['musculos', 'Músculos'], ['exercicios', 'Exercícios'], ['esforco', 'Esforço'], ['recordes', 'Recordes'], ['dor', 'Dor e técnica'], ['relatorio', 'Relatório']];
const PERIODOS = [['4', '4 semanas'], ['12', '12 semanas'], ['prog', 'Programa'], ['tudo', 'Tudo']];
let periodo = '4', medida = 'e1rm', musculoVisto = null, filtroMusculo = '';
function janela() {
  const l = N.concluidas(sessoes()), hoje = Date.now(), prog = config().ativo;
  if (periodo === 'tudo') return { de: l[0]?.inicio ?? hoje, antes: null };
  if (periodo === 'prog') return { de: l.find((s) => s.programaId === prog)?.inicio ?? hoje, antes: null };
  const n = Number(periodo), de = N.somaDias(N.inicioSemana(hoje), -7 * (n - 1)), prim = l.length ? N.inicioSemana(l[0].inicio) : de;
  if (prim > de) return { de: prim, antes: null };
  return { de, antes: N.somaDias(de, -7 * n) };
}
function telaAnalises(aba, id) {
  if (aba === 'exercicio') return telaExercicio(id);
  const l = N.concluidas(sessoes()), topo = html`${cab('Análises', { acao: engrenagem() })}<nav class="abas" aria-label="Tipos de análise">${ABAS.map(([k, n]) => html`<a href="#/analises/${k}" ${k === aba ? html`aria-current="page"` : ''}>${n}</a>`)}</nav>`;
  if (!l.length) return html`${topo}${vazio('Ainda não há dados', 'As análises aparecem após o primeiro treino concluído. Tendências ficam úteis a partir da terceira sessão de cada exercício.')}`;
  const filtro = aba !== 'relatorio' && html`<div class="filtro opcoes" role="group" aria-label="Período">${PERIODOS.map(([k, n]) => html`<button data-a="periodo" data-v="${k}" aria-pressed="${periodo === k}">${n}</button>`)}</div>`;
  const j = janela(), sel = N.noPeriodo(sessoes(), j.de);
  const F = { resumo: abaResumo, musculos: abaMusculos, exercicios: abaExercicios, esforco: abaEsforco, recordes: abaRecordes, dor: abaDor, relatorio: abaRelatorio };
  const corpo = sel.length || aba === 'relatorio' ? (F[aba] || abaResumo)(sel, j, l) : vazio('Nenhum treino neste período', 'Escolha um período maior.');
  return html`${topo}${filtro}${corpo}`;
}
const itensSemana = (sem, campo) => sem.map((x) => ({ rotulo: dataCurta(x.inicio), dica: `Semana de ${dataCurta(x.inicio)}`, valor: typeof campo === 'function' ? campo(x) : x[campo] }));

function abaResumo(sel, j) {
  const p = ativo(), sem = N.porSemana(sessoes(), j.de), ant = j.antes ? N.noPeriodo(sessoes(), j.antes, j.de) : null;
  const som = (l, f) => l.reduce((a, s) => a + f(s), 0), cmp = (f) => ant?.length ? variacao(f(sel), f(ant), 'sobre o período anterior') : '';
  const dest = N.destaques({ sessoes: sessoes(), dados: p, de: j.de, resolver });
  const meta = p?.programa.frequencia_semanal, fechadas = sem.slice(0, -1);
  let seq = 0; for (const x of [...fechadas].reverse()) { if (meta && x.treinos >= meta) seq++; else break; } if (meta && sem.at(-1)?.treinos >= meta) seq++;
  const porTreino = {}; sel.forEach((s) => (porTreino[`${s.programaId}|${s.treinoId}`] ||= []).push(s));
  const dias = Array(7).fill(0); sel.forEach((s) => dias[(new Date(s.inicio).getDay() + 6) % 7]++);
  return html`<section class="tiles">${tile('Treinos', sel.length, cmp((l) => l.length))}${tile('Séries', inteiro(som(sel, N.seriesSessao)), cmp((l) => som(l, N.seriesSessao)))}${tile('Volume total', `${inteiro(som(sel, N.volumeSessao))} kg`, cmp((l) => som(l, N.volumeSessao)))}${tile('Duração média', `${inteiro(N.media(sel.map(N.duracaoMin)))} min`, `${dec1(som(sel, N.duracaoMin) / 60)} h no período`)}${tile('Treinos por semana', dec1(sel.length / sem.length), meta && `previsto ${meta}`)}${tile('Semanas seguidas na meta', seq, meta && `${meta} ou mais treinos`)}</section>
    ${dest.length > 0 && html`<section class="cartao"><h2>O que os dados mostram</h2><ul class="destaques">${dest.map((d) => html`<li class="${d.nivel}"><span aria-hidden="true">${{ atencao: '!', bom: '▲', info: 'i' }[d.nivel]}</span><div><b>${d.titulo}</b><p>${d.texto}</p></div></li>`)}</ul></section>`}
    ${barras({ titulo: 'Treinos por semana', itens: itensSemana(sem, 'treinos'), ref: meta, refRotulo: meta && `Previsto: ${meta} por semana` })}
    ${barras({ titulo: 'Séries por semana', itens: itensSemana(sem, 'series') })}
    ${barras({ titulo: 'Volume por semana', nota: 'Carga x repetições, em kg', itens: itensSemana(sem, 'volume'), fmt: (v) => `${inteiro(v)} kg` })}
    <section class="cartao"><h2>Evolução por treino</h2><p class="fraco">Volume do primeiro e do último de cada treino no período.</p><table><thead><tr><th>Treino</th><th>Vezes</th><th>Primeiro</th><th>Último</th></tr></thead><tbody>${Object.values(porTreino).map((x) => html`<tr><td>${x[0].treinoNome}</td><td>${x.length}</td><td>${inteiro(N.volumeSessao(x[0]))} kg</td><td>${inteiro(N.volumeSessao(x.at(-1)))} kg</td></tr>`)}</tbody></table></section>
    ${linha({ titulo: 'Duração dos treinos', nota: 'Em minutos', itens: sel.map((s) => ({ rotulo: dataCurta(s.inicio), dica: `${dataCurta(s.inicio)}, ${s.treinoNome}`, valor: N.duracaoMin(s) })), fmt: (v) => `${inteiro(v)} min`, zero: true })}
    ${barras({ titulo: 'Dias em que você treina', itens: dias.map((v, i) => ({ rotulo: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][i], valor: v })), colunas: ['Dia', 'Treinos'] })}`;
}
const LEITURA_VOLUME = html`<details class="cartao"><summary>Como interpretar</summary><p>Série direta: o músculo é o alvo principal. Série indireta: ele ajuda em outro exercício. As indiretas ficam separadas e não entram no planejado.</p><p>Evidência: em média, mais séries semanais por músculo produzem mais hipertrofia, com vantagem para 10 ou mais (<a href="https://doi.org/10.1080/02640414.2016.1210197" target="_blank" rel="noopener">Schoenfeld et al., 2017</a>). O valor planejado vem do seu programa e é decisão do treinador.</p></details>`;
function abaMusculos(sel, j) {
  const p = ativo(), sem = N.porSemana(sessoes(), j.de), n = Math.max(1, sem.length), m = N.porMusculo(sel), plano = p ? N.seriesPlanejadas(p) : {};
  const nomes = [...new Set([...Object.keys(m), ...Object.keys(plano)])].filter((k) => m[k]?.diretas || plano[k]).sort((a, b) => (plano[b] || 0) - (plano[a] || 0) || (m[b]?.diretas || 0) - (m[a]?.diretas || 0));
  const foco = nomes.includes(musculoVisto) ? musculoVisto : nomes[0];
  const s = (l) => l.reduce((a, k) => a + (m[k]?.diretas || 0), 0), pares = [['Peito e Costas', s(['Peito']), s(['Costas'])], ['Quadríceps e Posterior de coxa', s(['Quadríceps']), s(['Posterior de coxa'])], ['Bíceps e Tríceps', s(['Bíceps']), s(['Tríceps'])], ['Deltoide lateral e posterior', s(['Deltoide lateral']), s(['Deltoide posterior'])]].filter((x) => x[1] && x[2]);
  const total = nomes.reduce((a, k) => a + (m[k]?.diretas || 0), 0);
  return html`${ranking({ titulo: 'Séries diretas por semana', nota: `Média de ${n} ${n === 1 ? 'semana' : 'semanas'}, incluindo a atual`, itens: nomes.map((k) => ({ rotulo: k, valor: (m[k]?.diretas || 0) / n, alvo: plano[k], extra: m[k]?.indiretas ? `mais ${dec1(m[k].indiretas / n)} indiretas` : '' })), fmt: dec1, legenda: p && 'Planejado no programa' })}
    <label class="escolha">Músculo em detalhe<select data-i="musculo">${nomes.map((k) => html`<option ${k === foco ? 'selected' : ''}>${k}</option>`)}</select></label>
    ${barras({ titulo: `${foco}: séries por semana`, itens: itensSemana(sem, (x) => N.porMusculo(x.sessoes)[foco]?.diretas || 0), ref: plano[foco], refRotulo: plano[foco] && `Planejado: ${dec1(plano[foco])}` })}
    ${barras({ titulo: `${foco}: volume por semana`, nota: 'Carga x repetições, em kg', itens: itensSemana(sem, (x) => N.porMusculo(x.sessoes)[foco]?.volume || 0), fmt: (v) => `${inteiro(v)} kg` })}
    ${barras({ titulo: `${foco}: dias treinados por semana`, itens: itensSemana(sem, (x) => N.porMusculo(x.sessoes)[foco]?.sessoes.size || 0) })}
    <section class="cartao"><h2>Distribuição</h2><table><thead><tr><th>Músculo</th><th>Séries</th><th>Parte</th><th>Volume</th></tr></thead><tbody>${nomes.map((k) => html`<tr><td>${k}</td><td>${m[k]?.diretas || 0}</td><td>${total ? Math.round((m[k]?.diretas || 0) / total * 100) : 0}%</td><td>${m[k]?.volume ? `${inteiro(m[k].volume)} kg` : '–'}</td></tr>`)}</tbody></table></section>
    ${pares.length > 0 && html`<section class="cartao"><h2>Equilíbrio</h2><p class="fraco">Séries de cada lado do par.</p><table><tbody>${pares.map(([n1, a, b]) => html`<tr><td>${n1}</td><td>${a} e ${b}</td><td>${dec1(a / b)} para 1</td></tr>`)}</tbody></table></section>`}${LEITURA_VOLUME}`;
}
const SELO = { subindo: '▲', queda: '▼', baixo: '▼', parado: '=', novo: '·' };
function abaExercicios(sel) {
  const ids = [...new Set(sel.flatMap((s) => s.exercicios.filter((e) => feitas(e).length).map((e) => e.id)))];
  let l = ids.map((id) => { const h = N.historicoEx(sessoes(), id); return { id, h, u: h.at(-1), s: N.situacao(h) }; });
  const musc = [...new Set(l.map((x) => x.u.ex.musculo))].sort(), cont = {}; l.forEach((x) => (cont[x.s.tipo] = (cont[x.s.tipo] || 0) + 1));
  if (filtroMusculo && musc.includes(filtroMusculo)) l = l.filter((x) => x.u.ex.musculo === filtroMusculo);
  return html`<section class="tiles tres">${tile('Progredindo', cont.subindo || 0)}${tile('Estáveis', cont.parado || 0)}${tile('Em queda', (cont.queda || 0) + (cont.baixo || 0))}</section>
    <label class="escolha">Filtrar por músculo<select data-i="filtroMusculo"><option value="">Todos</option>${musc.map((k) => html`<option ${k === filtroMusculo ? 'selected' : ''}>${k}</option>`)}</select></label>
    <ul class="lista">${l.map((x) => html`<li><a href="#/analises/exercicio/${x.id}"><span><b>${x.u.ex.nome}</b><small>${SELO[x.s.tipo]} ${x.s.texto} · ${x.h.length}x</small></span>${mini(x.h.slice(-10).map((y) => y.m.indice))}<span class="dir"><b>${x.u.m.comCarga ? `${kg(N.cargaTrabalho(x.u.ex))} kg` : `${x.u.m.repsMax} reps`}</b><small>${x.h.length > 1 && x.h[0].m.indice ? variacao(x.u.m.indice, x.h[0].m.indice, '') : ''}</small></span></a></li>`)}</ul>
    <p class="nota">A situação compara a força estimada das últimas 4 sessões. A porcentagem é desde a primeira vez.</p>`;
}
const MEDIDAS = { e1rm: ['Força estimada', 'Melhor série, em kg', (m) => m.e1rm, (v) => `${dec1(v)} kg`], carga: ['Carga', 'Maior carga da sessão, em kg', (m) => m.cargaMax, (v) => `${kg(v)} kg`], reps: ['Repetições', 'Média por série', (m) => m.repsMedia, dec1], volume: ['Volume', 'Carga x repetições, em kg', (m) => m.volume, (v) => `${inteiro(v)} kg`], rir: ['RIR', 'Média da sessão', (m) => m.rir, dec1] };
function telaExercicio(id) {
  const h = N.historicoEx(sessoes(), id);
  if (!h.length) return html`${cab('Exercício', { voltar: 'analises/exercicios' })}${vazio('Sem registros', 'Este exercício ainda não foi feito.')}`;
  const u = h.at(-1), p0 = h[0], cc = h.some((x) => x.m.comCarga), op = Object.keys(MEDIDAS).filter((k) => cc || ['reps', 'rir'].includes(k)), md = op.includes(medida) ? medida : op[0], [n, nota, f, fmt] = MEDIDAS[md];
  const mar = N.recordes(sessoes()).marcas.find((x) => x.id === id), prog = ativo(), g = N.sugerir({ ...u.ex, series: u.ex.planejadas }, sessoes(), prog ? N.rirDaSemana(prog, u.ex, N.semanaDoPrograma(sessoes(), prog.programa.id)) : u.ex.rir, config().ativo), st = N.situacao(h);
  const porCarga = new Map(); h.forEach((x) => feitas(x.ex).forEach((s) => { const a = porCarga.get(s.carga || 0); if (!a || s.reps > a.reps || (s.reps === a.reps && s.rir > a.rir)) porCarga.set(s.carga || 0, { ...s, quando: x.sessao.inicio }); }));
  return html`${cab(u.ex.nome, { voltar: 'analises/exercicios', sub: `${u.ex.musculo} · ${h.length} ${h.length === 1 ? 'sessão' : 'sessões'}` })}
    <section class="cartao destaque"><span class="etiqueta">Próxima vez</span><h2>${g.carga != null && cc ? `${kg(g.carga)} kg` : `${g.reps} repetições`}</h2><p>${g.motivo}</p><p class="fraco">Situação: ${SELO[st.tipo]} ${st.texto}</p></section>
    <div class="filtro opcoes" role="group" aria-label="Medida">${op.map((k) => html`<button data-a="medida" data-v="${k}" aria-pressed="${k === md}">${MEDIDAS[k][0]}</button>`)}</div>
    ${linha({ titulo: n, nota, fmt, zero: md === 'rir', itens: h.slice(-30).map((x) => ({ rotulo: dataCurta(x.sessao.inicio), dica: dataBR(x.sessao.inicio), valor: f(x.m) })) })}
    <section class="tiles">${cc && html`${tile('Maior carga', `${kg(mar.carga)} kg`, dataBR(mar.cargaEm))}${tile('Força estimada', `${dec1(mar.e1rm)} kg`, dataBR(mar.e1rmEm))}${tile('Maior volume', `${inteiro(mar.volume)} kg`, dataBR(mar.volumeEm))}`}${tile('Mais repetições', mar.reps, dataBR(mar.repsEm))}${tile('Primeira vez', cc ? `${kg(N.cargaTrabalho(p0.ex))} kg` : `${p0.m.repsMax} reps`, dataBR(p0.sessao.inicio))}${tile('Evolução', h.length > 1 && p0.m.indice ? `${u.m.indice >= p0.m.indice ? '+' : ''}${dec1((u.m.indice / p0.m.indice - 1) * 100)}%` : '–', 'desde a primeira vez')}</section>
    ${cc && html`<section class="cartao"><h2>Melhor marca em cada carga</h2><table><thead><tr><th>Carga</th><th>Reps</th><th>RIR</th><th>Data</th></tr></thead><tbody>${[...porCarga].sort((a, b) => b[0] - a[0]).slice(0, 12).map(([c, s]) => html`<tr><td>${kg(c)} kg</td><td>${s.reps}</td><td>${textoRir(s.rir)}</td><td>${dataBR(s.quando)}</td></tr>`)}</tbody></table></section>`}
    <section class="cartao"><h2>Todas as sessões</h2><ul class="simples">${[...h].reverse().slice(0, 60).map((x) => html`<li><a href="#/historico/${x.sessao.id}"><b>${dataBR(x.sessao.inicio)}</b><span>${N.linhaSets(x.ex).replaceAll(' | ', ' · ')}</span></a></li>`)}</ul></section>
    <details class="cartao"><summary>O que é força estimada</summary><p>É a carga que você provavelmente levantaria uma única vez, calculada a partir da carga, das repetições e do RIR (fórmula de Epley, somando o RIR às repetições). Serve para comparar sessões com cargas e repetições diferentes.</p><p>É uma estimativa, menos confiável em séries longas. Use a tendência, não o número isolado, e não tente levantar essa carga.</p></details>`;
}
function abaEsforco(sel, j) {
  const e = N.esforco(sel), sem = N.porSemana(sessoes(), j.de), pc = (v) => e.total ? `${Math.round(v / e.total * 100)}%` : '–';
  const porEx = {}; e.quedas.forEach((q) => (porEx[q.nome] ||= []).push(q.q));
  const maiores = Object.entries(porEx).map(([k, v]) => [k, N.media(v)]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return html`<section class="tiles tres">${tile('No alvo', pc(e.dentro), `${e.dentro} séries`)}${tile('Mais leves', pc(e.acima), `${e.acima} séries`)}${tile('Mais pesadas', pc(e.abaixo), `${e.abaixo} séries`)}</section>
    ${barras({ titulo: 'Séries por RIR', nota: 'Quantas repetições sobraram', itens: e.dist.map((v, i) => ({ rotulo: textoRir(i), dica: `RIR ${textoRir(i)}`, valor: v })), colunas: ['RIR', 'Séries'] })}
    ${linha({ titulo: 'RIR médio por semana', itens: itensSemana(sem, 'rir'), fmt: dec1, zero: true, colunas: ['Semana', 'RIR'] })}
    ${barras({ titulo: 'RIR médio por ordem da série', nota: 'Mostra o cansaço ao longo do exercício', itens: e.porOrdem.map((v, i) => ({ rotulo: `${i + 1}ª`, dica: `${i + 1}ª série`, valor: v })), fmt: dec1, colunas: ['Série', 'RIR'] })}
    <section class="cartao"><h2>Queda de repetições entre séries</h2><p>${e.quedaReps == null ? 'Sem dados: exige ao menos 2 séries com a mesma carga.' : `Média de ${Math.round(e.quedaReps * 100)}% da primeira à última série, com a mesma carga.`}</p>${maiores.length > 0 && html`<table><thead><tr><th>Exercício</th><th>Queda média</th></tr></thead><tbody>${maiores.map(([k, v]) => html`<tr><td>${k}</td><td>${Math.round(v * 100)}%</td></tr>`)}</tbody></table>`}</section>
    <details class="cartao"><summary>Como interpretar</summary><p>RIR 2 significa que você faria mais 2 repetições com boa técnica. Muitas séries acima do alvo indicam carga leve. Muitas abaixo indicam carga pesada.</p><p>Evidência: a percepção de RIR é mais precisa em quem tem experiência e perto da falha (<a href="https://doi.org/10.1519/JSC.0000000000001049" target="_blank" rel="noopener">Zourdos et al., 2016</a>). Nas primeiras semanas, trate o número como aproximado.</p></details>`;
}
function abaRecordes(sel, j) {
  const r = N.recordes(sessoes()), ev = r.eventos.filter((x) => x.quando >= j.de);
  return html`<section class="tiles tres">${tile('De carga', ev.filter((x) => x.tipo === 'carga').length)}${tile('De força', ev.filter((x) => x.tipo === 'e1rm').length)}${tile('De repetições', ev.filter((x) => x.tipo === 'reps').length)}</section>
    <section class="cartao"><h2>Recordes do período</h2>${ev.length ? html`<ul class="simples">${ev.slice(0, 40).map((x) => html`<li><a href="#/historico/${x.sessao}"><b>${x.nome}</b><span>${dataBR(x.quando)} · ${textoRecorde(x)}</span></a></li>`)}</ul>` : html`<p class="fraco">Nenhum. A primeira sessão de cada exercício só cria a referência.</p>`}</section>
    <section class="cartao"><h2>Melhores marcas de sempre</h2><table><thead><tr><th>Exercício</th><th>Carga</th><th>Força est.</th></tr></thead><tbody>${r.marcas.sort((a, b) => a.nome.localeCompare(b.nome)).map((x) => html`<tr><td><a href="#/analises/exercicio/${x.id}">${x.nome}</a></td><td>${x.comCarga ? `${kg(x.carga)} kg` : `${x.reps} reps`}</td><td>${x.comCarga ? `${dec1(x.e1rm)} kg` : '–'}</td></tr>`)}</tbody></table></section>`;
}
function abaDor(sel) {
  const d = N.dores(sel), t = sel.flatMap((s) => s.exercicios.filter((e) => e.tecnica != null)), boa = t.filter((e) => e.tecnica).length, ruim = {};
  t.filter((e) => !e.tecnica).forEach((e) => (ruim[e.nome] = (ruim[e.nome] || 0) + 1));
  const dias = new Set(d.map((x) => x.sessao)).size, tr = {}, pu = {};
  sel.forEach((s) => s.exercicios.forEach((x) => { if (x.id !== x.slot && feitas(x).length) { const k = `${x.nomeOriginal} por ${x.nome}`; tr[k] = (tr[k] || 0) + 1; } if (x.pulado) pu[x.nome] = (pu[x.nome] || 0) + 1; }));
  const tab = (tit, o, nada) => html`<section class="cartao"><h2>${tit}</h2>${Object.keys(o).length ? html`<table><tbody>${Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => html`<tr><td>${k}</td><td>${v}x</td></tr>`)}</tbody></table>` : html`<p class="fraco">${nada}</p>`}</section>`;
  return html`<section class="tiles">${tile('Técnica boa', t.length ? `${Math.round(boa / t.length * 100)}%` : '–', `${boa} de ${t.length} registros`)}${tile('Treinos com dor', dias, `de ${sel.length}`)}</section>
    <section class="cartao"><h2>Registro de dores</h2>${d.length ? html`<ul class="simples">${d.map((x) => html`<li><a href="#/historico/${x.sessao}"><b>${x.exercicio}</b><span>${dataBR(x.quando)} · ${N.textoDor(x)}</span></a></li>`)}</ul>` : html`<p class="fraco">Nenhuma dor registrada no período.</p>`}</section>
    ${tab('Técnica a corrigir', ruim, 'Nenhum exercício marcado como ruim.')}${tab('Trocas feitas', tr, 'Nenhuma troca.')}${tab('Exercícios pulados', pu, 'Nenhum exercício pulado.')}
    <p class="nota">Dor articular, em pontada ou que aumenta: pare o exercício e troque. <a href="#/ajuda">Sinais de emergência</a></p>`;
}
let relatorioDe = null;
function abaRelatorio() {
  const l = N.concluidas(sessoes()), ps = [...new Map(l.map((s) => [s.programaId, s.programaNome])).entries()].reverse(), id = ps.some(([k]) => k === relatorioDe) ? relatorioDe : ps.some(([k]) => k === config().ativo) ? config().ativo : ps[0][0];
  const txt = N.relatorioPrograma(sessoes(), id, programa(id));
  return html`${ps.length > 1 && html`<label class="escolha">Programa<select data-i="relatorioDe">${ps.map(([k, n]) => html`<option value="${k}" ${k === id ? 'selected' : ''}>${n}</option>`)}</select></label>`}
    <section class="cartao"><h2>Relatório do programa</h2><p>Envie ao treinador para ele montar o próximo ciclo com base no que você fez.</p><button class="principal" data-a="enviarRelatorio" data-id="${id}">Enviar ao treinador</button><pre>${txt}</pre></section>`;
}

// ---------- Programas ----------
function telaProgramas() {
  const l = programas(), at = config().ativo;
  return html`${cab('Programas', { acao: engrenagem() })}<a class="principal" href="#/importar">Importar treino</a>
    ${l.length ? html`<ul class="lista">${l.map((p) => { const d = p.dados, n = N.concluidas(sessoes()).filter((s) => s.programaId === d.programa.id).length; return html`<li><a href="#/programas/${d.programa.id}"><span><b>${d.programa.nome}</b><small>${d.treinos.length} ${d.treinos.length === 1 ? 'treino' : 'treinos'} · ${d.programa.duracao_semanas} semanas · ${n} feitos</small></span>${d.programa.id === at ? html`<span class="selo">Ativo</span>` : ''}</a></li>`; })}</ul>` : vazio('Nenhum programa', 'Peça um treino ao treinador, receba o arquivo e importe aqui.')}
    <section class="cartao"><h2>Trocar de programa</h2><ol class="passos"><li>Em Análises, abra Relatório e envie ao treinador.</li><li>Peça o novo treino e receba o arquivo .json.</li><li>Toque em Importar treino. O histórico continua.</li></ol></section>`;
}
function resumoTreinos(d) { return d.treinos.map((t) => html`<details class="cartao"><summary>${t.nome}<small> · ${t.exercicios.length} exercícios, ${t.exercicios.reduce((a, e) => a + e.series, 0)} séries</small></summary><ul class="simples">${t.exercicios.map((e) => html`<li><b>${e.nome}</b><span>${e.series}x${faixa(e.reps)} · RIR ${faixa(e.rir)} · descanso ${tempo(e.descanso_seg)}${e.biset ? ' · bi-set' : ''}</span></li>`)}</ul></details>`); }
function telaPrograma(id) {
  const d = programa(id); if (!d) return html`${cab('Programa', { voltar: 'programas' })}${vazio('Programa não encontrado', 'Ele pode ter sido excluído.')}`;
  const at = config().ativo === id, sem = N.semanaDoPrograma(sessoes(), id), tr = Object.entries(config().trocas[id] || {}), m = N.mapaExercicios(d), pl = N.seriesPlanejadas(d), comecou = sessoes().some((s) => s.programaId === id);
  return html`${cab(d.programa.nome, { voltar: 'programas', sub: at ? 'Ativo' : 'Guardado' })}
    ${!at && html`<button class="principal" data-a="ativar" data-id="${id}">Usar este programa</button>`}
    ${comecou && html`<section class="cartao"><h2>Semana ${sem} de ${d.programa.duracao_semanas}</h2><div class="progresso"><i style="width:${Math.min(100, (sem - 1) / d.programa.duracao_semanas * 100)}%"></i></div></section>`}
    ${(d.programa.objetivo || d.programa.notas) && html`<section class="cartao"><h2>Orientação do treinador</h2>${d.programa.objetivo && html`<p>${d.programa.objetivo}</p>`}${d.programa.notas && html`<p class="pre">${d.programa.notas}</p>`}</section>`}
    ${resumoTreinos(d)}
    <section class="cartao"><h2>Séries planejadas por semana</h2><p class="fraco">Com ${d.programa.frequencia_semanal} treinos por semana.</p><table><tbody>${Object.entries(pl).sort((a, b) => b[1] - a[1]).map(([k, v]) => html`<tr><td>${k}</td><td>${dec1(v)}</td></tr>`)}</tbody></table></section>
    ${tr.length > 0 && html`<section class="cartao"><h2>Trocas fixas</h2><ul class="tecnica">${tr.map(([k, v]) => html`<li><span>${m.get(k.split('/')[1])?.nome} por <b>${m.get(v)?.nome}</b></span><button class="secundario curto" data-a="desfazerTroca" data-p="${id}" data-k="${k}">Desfazer</button></li>`)}</ul></section>`}
    <div class="dupla"><button class="secundario" data-a="exportarPrograma" data-id="${id}">Baixar arquivo</button><button class="secundario" data-a="excluirPrograma" data-id="${id}">Excluir</button></div>`;
}
let importacao = null;
function telaImportar() {
  const r = importacao;
  if (r?.ok) { const d = r.dados, existe = programa(d.programa.id); return html`${cab('Conferir treino', { voltar: 'programas' })}<section class="cartao destaque"><span class="etiqueta">Arquivo válido</span><h2>${d.programa.nome}</h2><p>${d.treinos.length} ${d.treinos.length === 1 ? 'treino' : 'treinos'}, ${d.programa.duracao_semanas} semanas, ${d.programa.frequencia_semanal} por semana.</p>${existe && html`<p><b>Este programa já existe e será substituído.</b> O histórico não muda.</p>`}${r.avisos.map((a) => html`<p class="fraco">${a}</p>`)}</section>${resumoTreinos(d)}<button class="principal" data-a="salvarPrograma" data-ativar="1">Salvar e usar agora</button><button class="secundario" data-a="salvarPrograma">Só guardar</button><button class="texto" data-a="limparImportacao">Escolher outro arquivo</button>`; }
  return html`${cab('Importar treino', { voltar: 'programas' })}
    ${r && html`<section class="cartao alerta" role="alert"><h2>Arquivo recusado</h2><p>Nada foi alterado. Copie o erro e envie ao treinador.</p><ul class="simples">${r.erros.slice(0, 12).map((e) => html`<li>${e}</li>`)}</ul>${r.erros.length > 12 && html`<p>E mais ${r.erros.length - 12}.</p>`}<button class="secundario" data-a="copiarErro">Copiar erro</button></section>`}
    <section class="cartao"><h2>Pelo arquivo</h2><p>Escolha o arquivo .json enviado pelo treinador.</p><label class="principal arquivo">Escolher arquivo<input type="file" data-i="arquivo"></label></section>
    <section class="cartao"><label for="colado"><h2>Pelo texto</h2></label><p>Se recebeu o treino como texto, copie tudo e cole aqui.</p><textarea id="colado" rows="5" spellcheck="false"></textarea><button class="secundario" data-a="lerColado">Conferir texto</button></section>`;
}

// ---------- Ajustes ----------
function telaAjustes() {
  const n = D.infoNuvem(), c = config(), p = ativo(), m = p ? [...N.mapaExercicios(p).values()].filter((e) => e.tipo_carga !== 'corporal') : [];
  const st = !n.config ? 'Os dados estão só neste aparelho.' : !n.logado ? 'Nuvem disponível. Entre para salvar.' : { ok: `Salvo na nuvem em ${dataCurta(n.ultima)}, ${new Date(n.ultima).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`, sincronizando: 'Sincronizando.', offline: `Sem internet. ${n.pendentes} ${n.pendentes === 1 ? 'alteração aguarda' : 'alterações aguardam'} envio.`, erro: n.erro, local: 'Conectando.' }[n.fase];
  return html`${cab('Ajustes', { voltar: 'hoje' })}
    <section class="cartao"><h2>Nuvem</h2><p>${st}</p>${n.email && html`<p class="fraco">${n.email}</p>`}${!n.config ? html`<a class="secundario" href="#/nuvem">Configurar nuvem</a>` : n.logado ? html`${n.email ? html`<button class="secundario" data-a="sincronizar">Sincronizar agora</button>` : html`<a class="principal" href="#/entrar">Entrar de novo</a>`}<button class="texto" data-a="sair">Sair da conta</button>` : html`<a class="principal" href="#/entrar">Entrar</a>`}</section>
    <section class="cartao"><h2>Backup</h2><p>Baixe uma cópia de tudo: programas, treinos e ajustes.</p><div class="dupla"><button class="secundario" data-a="backup">Baixar backup</button><label class="secundario arquivo">Restaurar<input type="file" data-i="restaurar"></label></div></section>
    <section class="cartao"><div class="linha-op"><h2>Som no fim do descanso</h2><button class="secundario curto" data-a="som" aria-pressed="${c.som}">${c.som ? 'Ligado' : 'Desligado'}</button></div></section>
    ${m.length > 0 && html`<section class="cartao"><h2>Incremento por exercício</h2><p class="fraco">Menor aumento de carga possível na sua academia, em kg.</p><ul class="tecnica">${m.sort((a, b) => a.nome.localeCompare(b.nome)).map((e) => html`<li><label for="inc-${e.id}">${e.nome}</label><input class="mini-num" id="inc-${e.id}" inputmode="decimal" data-i="inc" data-id="${e.id}" value="${kg(c.inc[e.id] || e.incremento_kg)}"></li>`)}</ul></section>`}
    <a class="secundario" href="#/ajuda">Ajuda e segurança</a><p class="nota">Versão ${VERSAO}</p>`;
}
const REGRAS = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /usuarios/{uid}/itens/{item} {
      allow read, delete: if request.auth != null && request.auth.uid == uid;
      allow create, update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['data', 'at', 'apagado', 'sync'])
        && request.resource.data.data is string
        && request.resource.data.data.size() < 900000
        && request.resource.data.at is number
        && request.resource.data.apagado is bool
        && request.resource.data.sync == request.time;
    }
  }
}`;
function telaNuvem() {
  return html`${cab('Configurar nuvem', { voltar: 'ajustes' })}<p class="nota">Faça no computador, seguindo a parte B do manual.</p>
    <section class="cartao"><h2>1. Regras do banco</h2><p>Copie e cole na aba Rules do Firestore, no lugar do que estiver lá. Depois clique em Publish.</p><button class="secundario" data-a="copiarRegras">Copiar regras</button><details><summary>Ver regras</summary><pre>${REGRAS}</pre></details></section>
    <section class="cartao"><label for="cfg"><h2>2. Código do Firebase</h2></label><p>Cole o trecho que começa com const firebaseConfig.</p><textarea id="cfg" rows="8" spellcheck="false"></textarea><button class="principal" data-a="gerarConfig">Gerar config.js</button><p>Envie o arquivo baixado ao seu repositório no GitHub, no lugar do config.js que já existe.</p></section>`;
}
function telaEntrar() {
  const n = D.infoNuvem();
  if (!n.config) return telaNuvem();
  return html`${cab('Entrar', { voltar: 'hoje' })}<form class="cartao" data-f="entrar"><p>No primeiro acesso, digite seu e-mail, invente uma senha e toque em Criar conta.</p><label>E-mail<input type="email" name="email" autocomplete="username" required></label><label>Senha<input type="password" name="senha" autocomplete="current-password" minlength="6" required></label><p class="erro" role="alert"></p><button class="principal" value="entrar">Entrar</button><button class="secundario" value="criar">Criar conta</button><button class="texto" type="button" data-a="esqueci">Esqueci a senha</button></form>
    ${!n.logado && html`<button class="texto" data-a="semNuvem">Usar só neste aparelho</button>`}`;
}
function telaAjuda() {
  return html`${cab('Ajuda e segurança', { voltar: 'ajustes' })}
    <section class="cartao alerta"><h2>Pare e busque atendimento</h2><p>Dor no peito, desmaio ou falta de ar desproporcional ao esforço: interrompa o treino e ligue 192 (SAMU).</p><a class="principal" href="tel:192">Ligar 192</a></section>
    <section class="cartao"><h2>Dor durante o exercício</h2><p>Dor na articulação, em pontada ou que aumenta: pare o exercício, toque em Senti dor e troque. Ardência no músculo ao fim da série é esperada.</p></section>
    <section class="cartao"><h2>RIR</h2><p>Repetições em reserva: quantas você ainda faria com boa técnica ao terminar a série.</p><table><tbody><tr><td>0</td><td>Não faria mais nenhuma</td></tr><tr><td>1</td><td>Faria mais uma</td></tr><tr><td>2 ou 3</td><td>Faria mais 2 ou 3, já com lentidão</td></tr><tr><td>4+</td><td>Leve: sobraram 4 ou mais</td></tr></tbody></table></section>
    <section class="cartao"><h2>Quando a carga sobe</h2><p>Quando você atinge o topo da faixa em todas as séries previstas, com o RIR alvo, técnica boa e sem dor.</p><p>Se a primeira série, ou metade delas, ficar abaixo da faixa, o app sugere reduzir. Nos demais casos, mantém a carga.</p><p>A sugestão é regra prática de progressão. Você pode usar outra carga.</p></section>
    <section class="cartao"><h2>Carga</h2><p>Halteres: peso de cada um. Smith: soma das anilhas dos dois lados, sem a barra. Máquinas e polias: número da placa ou soma das anilhas. Mantenha sempre o mesmo critério.</p></section>
    <section class="cartao"><h2>Cronômetro</h2><p>O som do descanso toca com o app aberto. Com a tela bloqueada, o celular pode silenciar o aviso.</p></section>`;
}

// ---------- Ações ----------
let desfazer = null, edicao = null, serieEdit = null, dorEdit = null;
const setTroca = (c, p, k, v) => { c.trocas[p] ||= {}; if (v) c.trocas[p][k] = v; else delete c.trocas[p][k]; };
const ACOES = {
  fecharFolha, confirmado() { const f = aoConfirmar; fecharFolha(); f?.(); },
  comecar(d) { if (emAndamento()) return aviso('Já existe um treino em andamento.'); prepararSom(); criarSessao(d.id); fecharFolha(); ir('treino'); },
  escolherTreino() {
    const p = ativo(), l = N.concluidas(sessoes()), and = emAndamento();
    folha('Escolher treino', html`<ul class="lista">${p.treinos.map((t) => { const u = l.filter((s) => s.programaId === p.programa.id && s.treinoId === t.id).at(-1); return html`<li><button data-a="selecionar" data-id="${t.id}"><span><b>${t.nome}</b><small>${[...new Set(t.exercicios.map((e) => e.musculo))].slice(0, 4).join(', ')}</small></span><span class="dir"><small>${u ? `feito em ${dataCurta(u.inicio)}` : 'ainda não feito'}</small></span></button></li>`; })}</ul>${and && html`<p class="fraco">O treino em andamento continua salvo.</p>`}`);
  },
  selecionar(d) { mudarConfig((c) => { c.ponteiro[c.ativo] = d.id; }); fecharFolha(); desenhar(); },
  pularTreino() { const p = ativo(), t = treinoSugerido(p), id = p.programa.id; desfazer = () => mudarConfig((c) => { c.ponteiro[id] = t.id; }); mudarConfig((c) => { c.ponteiro[id] = N.proximoTreino(p, t.id); }); desenhar(); aviso(`${t.nome} pulado.`, ['Desfazer', 'desfazer']); },
  desfazer() { desfazer?.(); desfazer = null; $('#aviso').hidden = true; desenhar(); },
  descartar() { confirmar('Descartar treino?', 'As séries registradas neste treino serão apagadas.', 'Descartar', () => { const s = emAndamento(); if (s) D.apagar(`sess:${s.id}`); pararDescanso(); ir('hoje'); }); },
  comoFazer(d) {
    const e = instrucoes(d.id, d.prog);
    folha(e?.nome || 'Como fazer', e ? html`<p class="fraco">${e.musculo}${e.secundarios.length ? `. Ajudam: ${e.secundarios.join(', ')}` : ''}</p><ol class="passos">${e.como_fazer.map((x) => html`<li>${x}</li>`)}</ol><p class="erro-comum"><b>Erro comum:</b> ${e.erro_comum}</p>${e.nota && html`<p><b>Treinador:</b> ${e.nota}</p>`}` : html`<p>As instruções não estão mais neste aparelho, porque o programa foi excluído.</p>`);
  },
  trocar(d) {
    const s = emAndamento(), e = s.exercicios[d.i], o = programa(s.programaId)?.treinos.find((t) => t.id === s.treinoId)?.exercicios.find((x) => x.id === e.slot);
    if (!o) return aviso('O programa deste treino foi excluído.');
    if (e.sets.length) return folha('Trocar exercício', html`<p>Você já registrou ${e.sets.length} ${e.sets.length === 1 ? 'série' : 'séries'} de ${e.nome}. Para trocar, apague as séries feitas ou pule o restante.</p>`);
    const ops = [o, ...o.substitutos].filter((x) => x.id !== e.id);
    folha('Trocar exercício', html`<p class="fraco">No lugar de ${e.nome}</p><ul class="lista">${ops.map((x) => { const rep = s.exercicios.some((y, k) => k !== Number(d.i) && y.id === x.id), h = N.historicoEx(sessoes(), x.id).at(-1); return html`<li><button data-a="escolherTroca" data-i="${d.i}" data-id="${x.id}"><span><b>${x.nome}</b><small>${x.id === o.id ? 'Original. ' : ''}${rep ? 'Já está no treino de hoje. ' : ''}${h ? `Última: ${N.linhaSets(h.ex).split(' | ')[0]}` : 'Sem registro'}</small></span></button></li>`; })}</ul>`);
  },
  escolherTroca(d) {
    const s = emAndamento(), o = programa(s.programaId).treinos.find((t) => t.id === s.treinoId).exercicios.find((x) => x.id === s.exercicios[d.i].slot), x = [o, ...o.substitutos].find((y) => y.id === d.id);
    if (s.exercicios.some((y, k) => k !== Number(d.i) && y.id === x.id)) return aviso('Esse exercício já está no treino de hoje. Escolha outro.');
    folha(x.nome, html`<p>Por quanto tempo vale a troca?</p><button class="principal" data-a="aplicarTroca" data-i="${d.i}" data-id="${x.id}">Só hoje</button><button class="secundario" data-a="aplicarTroca" data-i="${d.i}" data-id="${x.id}" data-fixa="1">Até o fim do programa</button>`);
  },
  aplicarTroca(d) {
    const s0 = emAndamento(), o = programa(s0.programaId).treinos.find((t) => t.id === s0.treinoId).exercicios.find((x) => x.id === s0.exercicios[d.i].slot), x = [o, ...o.substitutos].find((y) => y.id === d.id);
    if (d.fixa) mudarConfig((c) => setTroca(c, s0.programaId, `${s0.treinoId}/${o.id}`, x.id === o.id ? null : x.id));
    fecharFolha();
    naSessao((s) => { const a = s.exercicios[d.i]; s.exercicios[d.i] = { ...entrada(comIncremento({ ...o, ...x, biset: o.biset, slot: o.id, nomeOriginal: o.nome }), a.rirAlvo), dor: null }; s.atual = Number(d.i); });
    aviso(`Trocado por ${x.nome}.`);
  },
  abrirEx(d) { naSessao((s) => { s.atual = Number(d.i); }); },
  bloco(d) { naSessao((s) => { const g = grupos(s)[Number(d.n)]; s.atual = g.find((i) => !completo(s.exercicios[i])) ?? g[0]; }); window.scrollTo(0, 0); },
  proximoPendente() { naSessao((s) => { const n = s.exercicios.length; for (let k = 1; k <= n; k++) { const i = (s.atual + k) % n; if (!completo(s.exercicios[i])) { s.atual = i; break; } } }); window.scrollTo(0, 0); },
  listaTreino() { const s = emAndamento(); folha('Exercícios do treino', html`<ul class="lista">${s.exercicios.map((e, i) => html`<li><button data-a="saltar" data-i="${i}"><span><b>${e.nome}</b><small>${e.musculo}${e.biset ? ' · bi-set' : ''}</small></span><span class="dir"><b>${e.pulado ? 'Pulado' : `${e.sets.length}/${e.series}`}</b><small>${completo(e) && !e.pulado ? 'Feito' : ''}</small></span></button></li>`)}</ul><a class="secundario" href="#/finalizar" data-a="fecharFolhaLink">Encerrar treino agora</a>`); },
  fecharFolhaLink() { fecharFolha(); ir('finalizar'); },
  saltar(d) { fecharFolha(); naSessao((s) => { s.atual = Number(d.i); }); window.scrollTo(0, 0); },
  passo(d, el) {
    const { caixa, e, r } = editorDe(el), n = Number(d.d);
    if (d.c === 'reps') r.reps = Math.max(1, Math.min(100, r.reps + n));
    else { const i = e.incremento_kg, a = r.carga ?? 0, q = a / i; r.carga = Math.max(0, Math.round((n > 0 ? Math.floor(q + 1e-6) + 1 : Math.ceil(q - 1e-6) - 1) * i * 1000) / 1000); }
    refletir(caixa, e, r);
  },
  rir(d, el) { const { caixa, e, r } = editorDe(el); r.rir = Number(d.v); refletir(caixa, e, r); },
  serieFeita(d) {
    const s0 = emAndamento(), i = Number(d.i), r = rascunho(s0, i);
    if (r.carga == null) return aviso('Escolha a carga desta série.');
    if (r.rir == null) return aviso('Marque o RIR desta série.');
    const s = naSessao((s1) => {
      const e = s1.exercicios[i]; e.sets.push({ carga: r.carga, reps: r.reps, rir: r.rir, ts: Date.now(), ok: true });
      if (e.biset) { const par = s1.exercicios.findIndex((x, k) => k !== i && x.biset === e.biset && !completo(x) && x.sets.length <= e.sets.length); if (par >= 0) s1.atual = par; }
    });
    const e = s.exercicios[i], par = s.exercicios.find((x, k) => k !== i && e.biset && x.biset === e.biset);
    if (par && !completo(par) && par.sets.length < e.sets.length) { pararDescanso(); aviso(`Agora: ${par.nome}, sem descanso.`); return window.scrollTo(0, 0); }
    if (s.exercicios.every(completo)) return pararDescanso();
    const a = s.exercicios[s.atual];
    iniciarDescanso(e.descanso_seg, completo(a) ? 'Depois: próximo exercício' : `Depois: ${a.nome}, série ${a.sets.length + 1}`);
  },
  maisSerie(d) { naSessao((s) => { const e = s.exercicios[d.i]; if (e.series < 12) e.series++; }); },
  menosSerie(d) { naSessao((s) => { const e = s.exercicios[d.i]; if (e.series > Math.max(1, e.sets.length)) e.series--; }); },
  pularEx(d) { naSessao((s) => { const e = s.exercicios[d.i]; if (!e.pulado && e.sets.length) e.series = e.sets.length; else e.pulado = !e.pulado; if (!e.pulado && e.series < e.planejadas && !e.sets.length) e.series = e.planejadas; s.atual = Number(d.i); }); },
  editarSerie(d) {
    const s = sessao(d.s), e = s.exercicios[d.i], x = e.sets[d.k]; serieEdit = { s: d.s, i: Number(d.i), k: Number(d.k), r: { carga: x.carga, reps: x.reps, rir: x.rir } };
    alvos.set('edicao', { e, r: serieEdit.r });
    folha(`${e.nome}, série ${serieEdit.k + 1}`, html`${editorSerie(e, serieEdit.r, 'edicao')}<button class="principal" data-a="salvarSerie">Salvar</button><button class="texto" data-a="apagarSerie">Apagar esta série</button>`);
  },
  salvarSerie() { const s = structuredClone(sessao(serieEdit.s)); if (serieEdit.r.carga == null) return aviso('Escolha a carga.'); Object.assign(s.exercicios[serieEdit.i].sets[serieEdit.k], serieEdit.r); rascunhos.clear(); salvar(s); fecharFolha(); desenhar(); },
  apagarSerie() { const s = structuredClone(sessao(serieEdit.s)); if (s.status === 'concluido' && N.seriesSessao(s) === 1) return aviso('É a única série do treino. Exclua o treino inteiro.'); s.exercicios[serieEdit.i].sets.splice(serieEdit.k, 1); rascunhos.clear(); salvar(s); fecharFolha(); desenhar(); },
  dor(d) { const e = emAndamento().exercicios[d.i]; dorEdit = { i: Number(d.i), nota: 0, local: '', tipo: '', ...(e.dor || {}) }; folhaDor(e); },
  dorNota(d) { dorEdit.nota = Number(d.v); folhaDor(emAndamento().exercicios[dorEdit.i]); },
  dorTipo(d) { dorEdit.tipo = d.v; folhaDor(emAndamento().exercicios[dorEdit.i]); },
  salvarDor() {
    const { i, nota, local, tipo } = dorEdit, grave = nota > 0 && (nota >= 4 || ['articular', 'aguda', 'progressiva'].includes(tipo)); fecharFolha();
    const s = naSessao((s1) => { s1.exercicios[i].dor = nota ? { nota, local: local.trim(), tipo } : null; });
    if (!grave) return;
    folha('Interrompa este exercício', html`<p>Dor na articulação, em pontada, crescente ou de 4 para cima: não continue este exercício hoje. Se persistir ou piorar, procure avaliação profissional.</p>${s.exercicios[i].sets.length ? (completo(s.exercicios[i]) ? '' : html`<button class="principal" data-a="encerrarEx" data-i="${i}">Encerrar este exercício</button>`) : html`<button class="principal" data-a="trocar" data-i="${i}">Trocar exercício</button><button class="secundario" data-a="encerrarEx" data-i="${i}">Pular exercício</button>`}`);
  },
  encerrarEx(d) { fecharFolha(); naSessao((s) => { const e = s.exercicios[d.i]; if (e.sets.length) e.series = e.sets.length; else e.pulado = true; }); if (rotaAnterior === 'treino') pararDescanso(); },
  tecnica(d) { naSessao((s) => { s.exercicios[d.i].tecnica = d.v === '1'; }); },
  tecnicaTodas() { naSessao((s) => s.exercicios.forEach((e) => { if (e.sets.length) e.tecnica = true; })); },
  checkin(d) { naSessao((s) => { (s.checkin ||= {})[d.k] = d.v; }); },
  concluir() {
    const s = structuredClone(emAndamento()); s.duracaoMin = N.duracaoMin(s); s.fim = Date.now(); s.status = 'concluido'; s.obs = $('#obs')?.value.trim() ?? s.obs;
    salvar(s); const p = programa(s.programaId); if (p) mudarConfig((c) => { c.ponteiro[s.programaId] = N.proximoTreino(p, s.treinoId); });
    pararDescanso(); rascunhos.clear(); location.replace(`#/historico/${s.id}/novo`); navigator.storage?.persist?.();
  },
  mes(d) { mesVisto = Math.max(0, mesVisto + Number(d.d)); desenhar(); },
  enviar(d) { const s = sessao(d.id); compartilhar(N.resumoSessao(s, sugestoesDe(s))); },
  enviarRelatorio(d) { compartilhar(N.relatorioPrograma(sessoes(), d.id, programa(d.id))); },
  editarSessao(d) { const s = sessao(d.id), t = new Date(s.inicio); edicao = d.id; folha('Editar treino', html`<form data-f="sessao"><label>Data<input type="date" name="data" value="${N.chaveDia(t)}" max="${N.chaveDia(Date.now())}" required></label><label>Duração em minutos<input name="dur" inputmode="numeric" value="${N.duracaoMin(s)}" required></label><label>Observação<textarea name="obs" rows="3" maxlength="1000">${s.obs}</textarea></label><button class="principal">Salvar</button></form>`); },
  excluirSessao(d) { confirmar('Excluir treino?', 'Ele sai do histórico e das análises. Não pode ser desfeito.', 'Excluir', () => { D.apagar(`sess:${d.id}`); ir('historico'); }); },
  periodo(d) { periodo = d.v; desenhar(); }, medida(d) { medida = d.v; desenhar(); },
  lerColado() { importacao = N.lerPrograma($('#colado').value); desenhar(); window.scrollTo(0, 0); },
  limparImportacao() { importacao = null; desenhar(); },
  async copiarErro() { aviso(await copiar(`Erro ao importar o treino no app:\n- ${importacao.erros.join('\n- ')}`) ? 'Erro copiado.' : 'Não foi possível copiar.'); },
  salvarPrograma(d) {
    const p = importacao.dados, id = p.programa.id; D.gravar(`prog:${id}`, { id, importado: Date.now(), dados: p });
    if (d.ativar) mudarConfig((c) => { c.ativo = id; }); importacao = null; aviso(d.ativar ? 'Programa ativado.' : 'Programa guardado.'); ir(d.ativar ? 'hoje' : 'programas');
  },
  ativar(d) { mudarConfig((c) => { c.ativo = d.id; }); aviso('Programa ativado.'); ir('hoje'); },
  desfazerTroca(d) { mudarConfig((c) => setTroca(c, d.p, d.k, null)); desenhar(); },
  exportarPrograma(d) { baixar(`${d.id}.json`, JSON.stringify(programa(d.id), null, 2)); },
  excluirPrograma(d) { if (emAndamento()?.programaId === d.id) return aviso('Finalize ou descarte o treino em andamento antes.'); confirmar('Excluir programa?', 'O histórico de treinos continua salvo.', 'Excluir', () => { D.apagar(`prog:${d.id}`); if (config().ativo === d.id) mudarConfig((c) => { c.ativo = null; }); ir('programas'); }); },
  async sincronizar() { aviso(await D.sincronizar() ? 'Sincronizado.' : D.infoNuvem().erro || 'Sem internet.'); },
  sair() { const n = D.infoNuvem().pendentes; confirmar('Sair da conta?', n ? `${n} ${n === 1 ? 'alteração ainda não foi enviada e será perdida' : 'alterações ainda não foram enviadas e serão perdidas'}. Sincronize ou baixe um backup antes.` : 'Os dados continuam na nuvem e saem deste aparelho.', 'Sair', async () => { await D.sair(); ir('hoje'); }); },
  backup() { baixar(`backup-treinos-${N.chaveDia(Date.now())}.json`, D.exportarTudo()); },
  som() { mudarConfig((c) => { c.som = !c.som; }); prepararSom(); desenhar(); },
  async copiarRegras() { aviso(await copiar(REGRAS) ? 'Regras copiadas.' : 'Não foi possível copiar.'); },
  gerarConfig() {
    const t = $('#cfg').value, c = {}; for (const k of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) { const m = t.match(new RegExp(`["']?\\b${k}["']?\\s*:\\s*["']([\\w.:-]+)["']`)); if (m) c[k] = m[1]; }
    if (!c.apiKey || !c.projectId || !c.appId) return aviso('Código incompleto. Copie o trecho inteiro, com apiKey, projectId e appId.');
    baixar('config.js', `// Configuração do Firebase. Pode ficar pública: quem protege os dados são o login e as regras do banco.\nexport const firebaseConfig = ${JSON.stringify(c, null, 2)};\n`, 'text/javascript'); aviso('config.js baixado.');
  },
  semNuvem() { mudarConfig((c) => { c.semNuvem = true; }); ir('hoje'); },
  async esqueci() { const f = $('form[data-f=entrar]'), e = f.email.value.trim(); if (!e) { $('.erro', f).textContent = 'Digite o e-mail acima e toque de novo.'; return; } try { await D.redefinirSenha(e); $('.erro', f).textContent = 'Se houver conta com esse e-mail, a mensagem de redefinição foi enviada. Confira também o spam.'; } catch (x) { $('.erro', f).textContent = x.message; } },
  pararDescanso, recarregar() { location.reload(); }
};
function folhaDor(e) {
  folha(`Dor em ${e.nome}`, html`<div class="campo"><span class="rotulo">Intensidade: <b>${dorEdit.nota}/10</b></span><div class="opcoes onze" role="group" aria-label="Intensidade da dor">${Array.from({ length: 11 }, (_, n) => html`<button data-a="dorNota" data-v="${n}" aria-pressed="${dorEdit.nota === n}">${n}</button>`)}</div></div>
    <label>Local<input data-i="dorLocal" maxlength="60" value="${dorEdit.local}" placeholder="Ex.: ombro direito"></label>
    <div class="campo"><span class="rotulo">Tipo</span><div class="opcoes duas" role="group" aria-label="Tipo de dor">${[['muscular', 'No músculo'], ['articular', 'Na articulação'], ['aguda', 'Em pontada'], ['progressiva', 'Aumentando']].map(([k, n]) => html`<button data-a="dorTipo" data-v="${k}" aria-pressed="${dorEdit.tipo === k}">${n}</button>`)}</div></div><button class="principal" data-a="salvarDor">Salvar</button><p class="fraco">Dor no peito, desmaio ou falta de ar desproporcional: pare e ligue 192.</p>`);
}
const ENTRADAS = {
  cargaSlide(el) { const { caixa, e, r } = editorDe(el); r.carga = Number(el.value); refletir(caixa, e, r); },
  cargaTexto(el) { const { caixa, e, r } = editorDe(el), v = Number(el.value.replace(',', '.')); r.carga = el.value.trim() && Number.isFinite(v) && v >= 0 && v <= 1000 ? v : null; refletir(caixa, e, r, true); },
  obs(el) { const s = structuredClone(emAndamento()); s.obs = el.value; salvar(s); }, dorLocal(el) { dorEdit.local = el.value; }
};
const MUDANCAS = {
  musculo(el) { musculoVisto = el.value; desenhar(); }, filtroMusculo(el) { filtroMusculo = el.value; desenhar(); }, relatorioDe(el) { relatorioDe = el.value; desenhar(); },
  async arquivo(el) { const f = el.files[0]; if (!f) return; importacao = f.size > 1e6 ? { ok: false, erros: ['O arquivo é grande demais para ser um treino.'], avisos: [] } : N.lerPrograma(await f.text()); desenhar(); window.scrollTo(0, 0); },
  async restaurar(el) { const f = el.files[0]; if (!f) return; const t = await f.text(); el.value = ''; confirmar('Restaurar backup?', 'Registros iguais serão substituídos pelos do arquivo. Os demais permanecem.', 'Restaurar', () => { try { aviso(`${D.restaurar(t)} registros restaurados.`); desenhar(); } catch (e) { aviso(e.message); } }); },
  inc(el) { const v = Number(el.value.replace(',', '.')); if (!(v > 0 && v <= 50)) { aviso('Use um valor maior que 0 e até 50.'); return desenhar(); } mudarConfig((c) => { c.inc[el.dataset.id] = v; }); aviso('Incremento salvo.'); }
};
function erroGeral(e) { console.error(e); aviso(e?.name === 'QuotaExceededError' ? 'Memória do aparelho cheia. Baixe um backup em Ajustes e avise o treinador.' : `Algo falhou: ${e?.message || e}`); }
document.addEventListener('click', (ev) => { const el = ev.target.closest('[data-a]'); if (!el) return; if (el.tagName === 'A') ev.preventDefault(); try { Promise.resolve(ACOES[el.dataset.a]?.(el.dataset, el)).catch(erroGeral); } catch (e) { erroGeral(e); } });
document.addEventListener('input', (ev) => { const f = ENTRADAS[ev.target.dataset?.i]; if (f) try { f(ev.target); } catch (e) { erroGeral(e); } });
document.addEventListener('change', (ev) => { const f = MUDANCAS[ev.target.dataset?.i]; if (f) Promise.resolve().then(() => f(ev.target)).catch(erroGeral); });
document.addEventListener('submit', async (ev) => {
  ev.preventDefault(); const f = ev.target;
  if (f.dataset.f === 'entrar') {
    const er = $('.erro', f), bs = f.querySelectorAll('button'); er.textContent = ''; bs.forEach((b) => (b.disabled = true));
    try { await D.entrar(f.email.value, f.senha.value, ev.submitter?.value === 'criar'); aviso('Conectado.'); ir('hoje'); } catch (e) { er.textContent = e.message; } finally { bs.forEach((b) => (b.disabled = false)); }
  }
  if (f.dataset.f === 'sessao') {
    const s = structuredClone(sessao(edicao)), [a, m, d] = f.data.value.split('-').map(Number), t = new Date(s.inicio), dur = Number(f.dur.value);
    if (!(dur >= 1 && dur <= 600)) return aviso('Duração inválida.');
    t.setFullYear(a, m - 1, d); s.inicio = t.getTime(); s.duracaoMin = Math.round(dur); s.obs = f.obs.value.trim(); salvar(s); fecharFolha(); desenhar();
  }
});
window.addEventListener('hashchange', () => { fecharFolha(); desenhar(); });
D.aoMudar((que) => {
  const digitando = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName), r = rotaAnterior.split('/')[0];
  if (digitando || folhaEl.open) return;
  if (que === 'dados' || ['hoje', '', 'ajustes', 'entrar'].includes(r)) desenhar();
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') telaAcesa(document.body.classList.contains('foco')); });

desenhar(); tique();
D.ligarNuvem().then(() => { const n = D.infoNuvem(); if (n.config && !n.logado && !config().semNuvem && !ativo() && !emAndamento() && (location.hash === '' || location.hash === '#/hoje')) ir('entrar'); });
const jaInstalado = Boolean(navigator.serviceWorker?.controller);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').then((r) => { r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'activated' && jaInstalado) aviso('Nova versão pronta.', ['Atualizar', 'recarregar']); }); }); }).catch(() => {});
