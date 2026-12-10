// Gráficos en SVG, sin librerías.
import { eur, eur0, MESES } from './store.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

/** Barra con esquinas superiores redondeadas (4px) apoyada en la línea base. */
function barra(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function escala(max) {
  if (max <= 0) return { top: 100, paso: 50 };
  const bruto = max / 3;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= bruto);
  return { top: Math.ceil(max / paso) * paso, paso };
}
const corto = (v) => (v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : String(Math.round(v)));

/**
 * Barras agrupadas por mes: ingresos y gastos (en positivo) sobre el mismo eje en €.
 * meses: [{p, ingresos, gastos, balance, n}]
 */
export function barrasMensuales(meses, { onAbrir } = {}) {
  const W = 360, H = 200, L = 34, R = 6, T = 10, B = 22;
  const pw = W - L - R, ph = H - T - B;
  const max = Math.max(...meses.map((m) => Math.max(m.ingresos, -m.gastos)), 0);
  const { top, paso } = escala(max);
  const y = (v) => T + ph - (v / top) * ph;

  const wrap = document.createElement('div');
  wrap.className = 'chart';
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Ingresos y gastos por mes' });
  wrap.append(svg);

  for (let v = 0; v <= top + 1e-9; v += paso) {
    svg.append(el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? 'axis' : 'grid' }));
    const t = el('text', { x: L - 6, y: y(v) + 3.5, class: 'tick', 'text-anchor': 'end' });
    t.textContent = corto(v);
    svg.append(t);
  }

  const gw = pw / meses.length;
  const bw = Math.min(11, (gw - 8) / 2);
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  wrap.append(tip);
  let sel = null;

  meses.forEach((m, i) => {
    const cx = L + gw * i + gw / 2;
    const g = el('g', { class: 'grp' });
    g.append(el('path', { d: barra(cx - bw - 1, y(m.ingresos), bw, y(0) - y(m.ingresos)), class: 'bar-in' }));
    g.append(el('path', { d: barra(cx + 1, y(-m.gastos), bw, y(0) - y(-m.gastos)), class: 'bar-out' }));
    const t = el('text', { x: cx, y: H - 6, class: 'tick', 'text-anchor': 'middle' });
    t.textContent = MESES[+m.p.slice(5) - 1].slice(0, 1);
    g.append(t);
    const hit = el('rect', { x: cx - gw / 2, y: 0, width: gw, height: H, class: 'hit' });
    g.append(hit);
    svg.append(g);
    if (!m.n) { g.classList.add('vacio'); return; }
    hit.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (sel === i) { onAbrir?.(m.p); return; }
      sel = i;
      svg.querySelectorAll('.grp').forEach((n, k) => n.classList.toggle('dim', k !== i));
      tip.innerHTML = `<b>${MESES[+m.p.slice(5) - 1]}</b>
        <div><i class="sw in"></i>Ingresos <span>${eur(m.ingresos)}</span></div>
        <div><i class="sw out"></i>Gastos <span>${eur(m.gastos)}</span></div>
        <div class="bal">Balance <span>${eur(m.balance)}</span></div>
        <small>Toca otra vez para abrir el mes</small>`;
      tip.hidden = false;
      const px = (cx / W) * wrap.clientWidth;
      const tw = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(wrap.clientWidth - tw, px - tw / 2)) + 'px';
    });
  });
  const limpiar = () => {
    sel = null; tip.hidden = true;
    svg.querySelectorAll('.grp').forEach((n) => n.classList.remove('dim'));
  };
  svg.addEventListener('click', limpiar);

  const ley = document.createElement('div');
  ley.className = 'legend';
  ley.innerHTML = `<span><i class="sw in"></i>Ingresos</span><span><i class="sw out"></i>Gastos</span><span class="muted">Escala ${eur0(top)}</span>`;
  wrap.append(ley);
  return wrap;
}
