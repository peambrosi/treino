// Gráficos em SVG. Cada um traz leitura ao toque e uma tabela equivalente.

export class Cru { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const val = (v) => v == null || v === false || v === true ? '' : v instanceof Cru ? v.s : Array.isArray(v) ? v.map(val).join('') : esc(v);
export const html = (p, ...v) => new Cru(p.reduce((a, s, i) => a + s + (i < v.length ? (typeof v[i] === 'boolean' && s.endsWith('="') ? String(v[i]) : val(v[i])) : ''), ''));

const L = 340, A = 170, E = 40, D = 12, T = 14, B = 24;
function escala(max, min = 0) {
  if (max <= min) max = min + 1;
  const bruto = (max - min) / 3, p = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= bruto);
  const de = Math.floor(min / passo) * passo, marcas = [];
  for (let v = de; ; v += passo) { marcas.push(Math.round(v * 1e6) / 1e6); if (v >= max - 1e-9) break; }
  return { de, ate: marcas.at(-1), marcas };
}
const eixo = (n) => Math.abs(n) >= 10000 ? `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function moldura({ titulo, nota, itens, fmt, corpo, colunas, refRotulo }) {
  const leitura = itens.map((i) => `${i.dica || i.rotulo}: ${i.valor == null ? 'sem dado' : fmt(i.valor)}${i.extra ? ` (${i.extra})` : ''}`);
  return html`<figure class="cartao grafico"><figcaption><strong>${titulo}</strong>${nota && html`<span class="fraco">${nota}</span>`}</figcaption>
    <div class="leitura" aria-live="polite">${leitura.at(-1)}</div>
    <svg viewBox="0 0 ${L} ${A}" role="img" tabindex="0" aria-label="${titulo}. ${leitura.join('; ')}" data-leituras="${JSON.stringify(leitura)}">${corpo}</svg>
    ${refRotulo && html`<p class="legenda"><i class="traco"></i>${refRotulo}</p>`}
    <details class="tabela"><summary>Ver em tabela</summary><table><thead><tr><th>${colunas[0]}</th><th>${colunas[1]}</th></tr></thead><tbody>${itens.map((i) => html`<tr><td>${i.dica || i.rotulo}</td><td>${i.valor == null ? '–' : fmt(i.valor)}</td></tr>`)}</tbody></table></details></figure>`;
}
function grade(e, y) { return e.marcas.map((m) => html`<line class="grade" x1="${E}" x2="${L - D}" y1="${y(m)}" y2="${y(m)}"/><text class="eixo" x="${E - 6}" y="${y(m) + 4}" text-anchor="end">${eixo(m)}</text>`); }
function rotulosX(itens, x) {
  const n = itens.length, passo = Math.ceil(n / 6);
  return itens.map((i, k) => (n - 1 - k) % passo === 0 ? html`<text class="eixo" x="${x(k)}" y="${A - 6}" text-anchor="middle">${i.rotulo}</text>` : '');
}
function referencia(ref, y) { return ref == null ? '' : html`<line class="ref" x1="${E}" x2="${L - D}" y1="${y(ref)}" y2="${y(ref)}"/>`; }

export function barras({ titulo, nota, itens, fmt = eixo, ref, refRotulo, colunas = ['Semana', 'Valor'] }) {
  const e = escala(Math.max(...itens.map((i) => i.valor || 0), ref || 0));
  const y = (v) => A - B - (v - e.de) / (e.ate - e.de) * (A - B - T);
  const faixa = (L - E - D) / itens.length, w = Math.min(24, faixa - 2), x = (k) => E + faixa * (k + .5);
  const corpo = html`${grade(e, y)}${itens.map((i, k) => {
    const h = A - B - y(i.valor || 0), r = Math.min(4, h, w / 2), x0 = x(k) - w / 2, y0 = y(i.valor || 0);
    return html`<g class="alvo" data-k="${k}"><rect x="${E + faixa * k}" y="${T}" width="${faixa}" height="${A - B - T}" fill="transparent"/>${h > 0 && html`<path class="barra${i.neutra ? ' neutra' : ''}" d="M${x0} ${A - B}V${y0 + r}Q${x0} ${y0} ${x0 + r} ${y0}H${x0 + w - r}Q${x0 + w} ${y0} ${x0 + w} ${y0 + r}V${A - B}Z"/>`}</g>`;
  })}${referencia(ref, y)}${rotulosX(itens, x)}`;
  return moldura({ titulo, nota, itens, fmt, corpo, colunas, refRotulo });
}

export function linha({ titulo, nota, itens, fmt = eixo, ref, refRotulo, zero = false, colunas = ['Data', 'Valor'] }) {
  const com = itens.filter((i) => i.valor != null);
  if (!com.length) return html`<div class="cartao"><strong>${titulo}</strong><p class="fraco">Sem dados no período.</p></div>`;
  const vs = [...com.map((i) => i.valor), ...(ref == null ? [] : [ref])], mx = Math.max(...vs), mn = Math.min(...vs), folga = (mx - mn || mx * .1 || 1) * .15;
  const e = escala(mx + (zero ? 0 : folga), zero ? 0 : Math.max(0, mn - folga));
  const y = (v) => A - B - (v - e.de) / (e.ate - e.de) * (A - B - T);
  const u = L - E - D - 24, x = (k) => itens.length === 1 ? E + 12 + u / 2 : E + 12 + u * k / (itens.length - 1);
  const faixa = itens.length === 1 ? u : u / (itens.length - 1);
  const pts = itens.map((i, k) => i.valor == null ? null : [x(k), y(i.valor), k]).filter(Boolean);
  const corpo = html`${grade(e, y)}${referencia(ref, y)}<polyline class="linha" points="${pts.map((p) => `${p[0]},${p[1]}`).join(' ')}"/>
    ${(pts.length <= 14 ? pts : pts.slice(-1)).map((p) => html`<circle class="ponto" cx="${p[0]}" cy="${p[1]}" r="4"/>`)}
    ${itens.map((i, k) => html`<g class="alvo" data-k="${k}"><rect x="${x(k) - faixa / 2}" y="${T}" width="${faixa}" height="${A - B - T}" fill="transparent"/>${i.valor != null && html`<g class="mira"><line x1="${x(k)}" x2="${x(k)}" y1="${T}" y2="${A - B}"/><circle cx="${x(k)}" cy="${y(i.valor)}" r="6"/></g>`}</g>`)}${rotulosX(itens, x)}`;
  return moldura({ titulo, nota, itens, fmt, corpo, colunas, refRotulo });
}

// Barras horizontais com marca do planejado.
export function ranking({ titulo, nota, itens, fmt = eixo, legenda }) {
  const max = Math.max(...itens.map((i) => Math.max(i.valor, i.alvo || 0)), 1);
  return html`<section class="cartao grafico"><strong>${titulo}</strong>${nota && html`<span class="fraco">${nota}</span>`}
    <ul class="ranking">${itens.map((i) => html`<li><div><span>${i.rotulo}</span><b>${fmt(i.valor)}${i.alvo ? html`<small> de ${fmt(i.alvo)}</small>` : ''}</b></div>
    <div class="trilho" aria-hidden="true"><i style="width:${i.valor / max * 100}%"></i>${i.alvo ? html`<u style="left:${i.alvo / max * 100}%"></u>` : ''}</div>${i.extra && html`<small class="fraco">${i.extra}</small>`}</li>`)}</ul>
    ${legenda && html`<p class="legenda"><i class="tique"></i>${legenda}</p>`}</section>`;
}

export function mini(valores) {
  if (valores.length < 2) return '';
  const mx = Math.max(...valores), mn = Math.min(...valores), f = mx - mn || 1;
  const p = valores.map((v, i) => [4 + i * 56 / (valores.length - 1), 22 - (v - mn) / f * 18]);
  return html`<svg class="mini" viewBox="0 0 64 26" aria-hidden="true"><polyline points="${p.map((q) => q.join(',')).join(' ')}"/><circle cx="${p.at(-1)[0]}" cy="${p.at(-1)[1]}" r="3"/></svg>`;
}

export function ativarGraficos(raiz) {
  for (const svg of raiz.querySelectorAll('svg[data-leituras]')) {
    const txt = JSON.parse(svg.dataset.leituras), alvos = [...svg.querySelectorAll('.alvo')], saida = svg.parentElement.querySelector('.leitura');
    let atual = txt.length - 1;
    const marcar = (k) => { atual = Math.max(0, Math.min(txt.length - 1, k)); alvos.forEach((a) => a.classList.toggle('ativo', Number(a.dataset.k) === atual)); saida.textContent = txt[atual]; };
    const ao = (ev) => { const g = ev.target.closest('.alvo'); if (g) marcar(Number(g.dataset.k)); };
    svg.addEventListener('pointermove', ao); svg.addEventListener('pointerdown', ao);
    svg.addEventListener('keydown', (ev) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d) { ev.preventDefault(); marcar(atual + d); } });
  }
}
