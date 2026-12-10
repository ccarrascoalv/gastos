import * as S from './store.js';
import { barrasMensuales } from './charts.js';
import { abrirEditor, abrirFijos, parseImporte, cerrarConAnimacion } from './add.js';
import * as Sync from './sync.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');

const ui = {
  vista: 'mes',
  periodo: S.periodoActual(),
  filtroCat: null,
  anio: null,
  incluirExtra: false,
  q: '',
};

// ---------- utilidades de interfaz ----------
let toastTimer;
function toast(msg, accion) {
  const t = $('#toast');
  t.innerHTML = `<span>${msg}</span>${accion ? `<button>${accion.texto}</button>` : ''}`;
  t.classList.add('visible');
  if (accion) t.querySelector('button').onclick = () => { accion.fn(); t.classList.remove('visible'); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('visible'), accion ? 5000 : 2500);
}
const fechaCorta = (iso) => new Date(iso + 'T12:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const clsImp = (n) => (n > 0 ? 'pos' : '');

function filaMov(m, { conMes = false } = {}) {
  const c = S.cat(m.cat);
  return `<li class="mov" data-id="${m.id}">
    <div class="mov-del" aria-hidden="true">Borrar</div>
    <button class="mov-in">
      <span class="em">${c.emoji}</span>
      <span class="info"><span class="d">${esc(m.desc)}</span>
        <small>${esc(c.nombre)}${conMes ? ' · ' + fechaCorta(m.fecha) : ''}${m.extra ? ' · <em class="badge">Extraordinario</em>' : ''}</small></span>
      <span class="imp ${clsImp(m.importe)}">${S.signo(m.importe)}</span>
    </button></li>`;
}

function onHecho(res) {
  if (res.tipo === 'nuevo') {
    const { mov, nuevoPeriodo } = res;
    if (nuevoPeriodo) {
      ui.periodo = nuevoPeriodo; ui.filtroCat = null; ui.vista = 'mes';
      render();
      toast(`🎉 Nuevo mes: ${S.etiquetaPeriodo(nuevoPeriodo)}`);
      setTimeout(() => abrirFijos({
        fecha: mov.fecha, periodo: nuevoPeriodo, titulo: '¿Añado los gastos fijos?',
        onHecho: (a) => { render(); if (a.length) toast(`Añadidos ${a.length} gastos fijos`); },
      }), 400);
      return;
    }
    if (ui.vista === 'mes' && ui.periodo !== mov.periodo) ui.periodo = mov.periodo;
    render();
    toast(`Guardado · ${esc(mov.desc)} ${S.signo(mov.importe)}`, {
      texto: 'Deshacer', fn: () => { S.borrar(mov.id); render(); },
    });
  } else if (res.tipo === 'borrado') {
    render();
    toast(`Borrado · ${esc(res.mov.desc)}`, { texto: 'Deshacer', fn: () => { S.restaurar(res.deshacerInfo); render(); } });
  } else {
    render();
  }
}

function editar(id) {
  const mov = S.data.movimientos.find((m) => m.id === id);
  if (mov) abrirEditor({ mov, onHecho });
}

// Deslizar a la izquierda para borrar
function activarDeslizar(lista) {
  lista.querySelectorAll('.mov').forEach((li) => {
    const inner = li.querySelector('.mov-in');
    let x0 = 0, y0 = 0, dx = 0, activo = false, horizontal = null;
    inner.addEventListener('touchstart', (e) => {
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; activo = true; horizontal = null;
      inner.style.transition = 'none';
    }, { passive: true });
    inner.addEventListener('touchmove', (e) => {
      if (!activo) return;
      const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (horizontal === null && Math.abs(mx) + Math.abs(my) > 8) horizontal = Math.abs(mx) > Math.abs(my);
      if (!horizontal) return;
      dx = Math.min(0, mx);
      inner.style.transform = `translateX(${dx}px)`;
      li.classList.toggle('armado', dx < -90);
    }, { passive: true });
    inner.addEventListener('touchend', () => {
      activo = false;
      inner.style.transition = '';
      if (dx < -90) {
        inner.style.transform = 'translateX(-100%)';
        const id = li.dataset.id;
        setTimeout(() => {
          const b = S.borrar(id);
          if (b) onHecho({ tipo: 'borrado', mov: b.m, deshacerInfo: b });
        }, 180);
      } else {
        inner.style.transform = '';
        li.classList.remove('armado');
      }
      if (horizontal) li.dataset.swiped = '1';
    });
  });
  lista.addEventListener('click', (e) => {
    const li = e.target.closest('.mov');
    if (!li) return;
    if (li.dataset.swiped) { delete li.dataset.swiped; return; }
    editar(li.dataset.id);
  });
}

// ---------- Vista: Mes ----------
function vistaMes() {
  const ps = S.periodos();
  if (!ps.includes(ui.periodo)) ui.periodo = S.periodoActual();
  const i = ps.indexOf(ui.periodo);
  const movs = S.movsDe(ui.periodo);
  const tot = S.totales(movs);
  const porCat = S.gastoPorCategoria(movs);
  const extras = S.totales(movs.filter((m) => m.extra && m.importe < 0)).gastos;
  const fechas = movs.map((m) => m.fecha).sort();
  const rango = fechas.length ? `${fechaCorta(fechas[0]).replace(/^\S+ /, '')} – ${fechaCorta(fechas.at(-1)).replace(/^\S+ /, '')}` : 'Sin movimientos';

  const maxBar = Math.max(1, ...porCat.map((r) => Math.max(r.total, r.cat.presupuesto || 0)));
  const filasCat = porCat.map((r) => {
    const p = r.cat.presupuesto;
    const pasado = p && r.total > p;
    const ancho = (r.total / maxBar) * 100;
    return `<button class="cat-fila ${ui.filtroCat === r.cat.id ? 'sel' : ''} ${pasado ? 'pasado' : ''}" data-cat="${r.cat.id}">
      <span class="em">${r.cat.emoji}</span>
      <span class="cat-main">
        <span class="cat-top"><span>${esc(r.cat.nombre)}</span>
          <span class="cat-val">${S.eur(r.total)}${p ? `<small> / ${S.eur0(p)}</small>` : ''}</span></span>
        <span class="track"><span class="fill" style="width:${ancho}%"></span>${p ? `<span class="tope" style="left:${(p / maxBar) * 100}%"></span>` : ''}</span>
        ${pasado ? `<small class="aviso">⚠︎ Te has pasado ${S.eur(r.total - p)}</small>` : (p && r.total > p * 0.85 ? `<small class="cerca">Quedan ${S.eur(p - r.total)}</small>` : '')}
      </span></button>`;
  }).join('');

  const lista = movs.filter((m) => !ui.filtroCat || m.cat === ui.filtroCat)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || S.data.movimientos.indexOf(b) - S.data.movimientos.indexOf(a));
  const porDia = new Map();
  for (const m of lista) { if (!porDia.has(m.fecha)) porDia.set(m.fecha, []); porDia.get(m.fecha).push(m); }

  const dias = S.diasDesdeCopia();
  const avisoCopia = !Sync.activa() && S.hayDatos() && dias > 30
    ? `<button class="aviso-copia" data-a="copia">💾 ${dias === Infinity ? 'Aún no has hecho ninguna copia' : `Última copia hace ${dias} días`}. <u>Hacer copia</u></button>` : '';

  view.innerHTML = `
    <header class="mes-head">
      <button class="nav" data-a="prev" ${i <= 0 ? 'disabled' : ''} aria-label="Mes anterior">‹</button>
      <div class="mes-tit"><h1><button class="titulo-mes" data-a="elegir-mes" aria-label="Elegir mes">${S.etiquetaPeriodo(ui.periodo)}</button></h1><small>${rango} · ${movs.length} mov.</small><small class="sync-txt" data-sync></small>
        ${ui.periodo !== S.periodoActual() ? '<button class="chip-hoy" data-a="mes-actual">↩ Ir al mes actual</button>' : ''}</div>
      <button class="nav" data-a="next" ${i >= ps.length - 1 ? 'disabled' : ''} aria-label="Mes siguiente">›</button>
    </header>
    ${avisoCopia}
    <section class="kpis">
      <div class="kpi hero"><small>Balance</small><b class="${clsImp(tot.balance)}">${S.signo(tot.balance)}</b></div>
      <div class="kpi"><small>Ingresos</small><b class="pos">${S.eur(tot.ingresos)}</b></div>
      <div class="kpi"><small>Gastos</small><b>${S.eur(tot.gastos)}</b></div>
    </section>
    ${porCat.length ? `<section class="card">
      <h2>¿En qué se va?</h2>
      <div class="cats-bars">${filasCat}</div>
      ${extras ? `<p class="nota">No incluye ${S.eur(extras)} de gastos extraordinarios.</p>` : ''}
    </section>` : ''}
    <section class="card lista-card">
      <div class="lista-head">
        <h2>${ui.filtroCat ? `${S.cat(ui.filtroCat).emoji} ${esc(S.cat(ui.filtroCat).nombre)}` : 'Movimientos'}</h2>
        ${ui.filtroCat ? '<button class="chip-x" data-a="nofiltro">Quitar filtro ✕</button>' : (ui.periodo === S.periodoActual() ? '<button class="chip-x" data-a="fijos">🔁 Añadir fijos</button>' : '')}
      </div>
      ${lista.length ? [...porDia].map(([f, ms]) => `
        <div class="dia"><span>${fechaCorta(f)}</span><span>${S.signo(S.r2(ms.reduce((s, m) => s + m.importe, 0)))}</span></div>
        <ul class="movs">${ms.map((m) => filaMov(m)).join('')}</ul>`).join('')
        : `<div class="vacio-txt">${S.hayDatos() ? 'Nada por aquí todavía.' : 'Pulsa ＋ para añadir tu primer movimiento.'}</div>`}
    </section>
    ${S.hayDatos() ? '' : `<section class="card bienvenida">
      <h2>👋 Bienvenido</h2>
      <p>¿Ya usas la app en otro dispositivo? Conecta la sincronización y aparecerán tus datos.</p>
      <button class="primario" data-v="ajustes">Conectar sincronización</button>
      <p>¿Primera vez? Importa el archivo <b>movimientos-import.json</b> con tu histórico del Excel.</p>
      <button class="secundario" data-a="importar">Importar desde archivo</button>
    </section>`}`;

  view.querySelectorAll('.movs').forEach(activarDeslizar);
  // deslizar en la cabecera para cambiar de mes
  const head = $('.mes-head', view);
  let hx = null;
  head.addEventListener('touchstart', (e) => { hx = e.touches[0].clientX; }, { passive: true });
  head.addEventListener('touchend', (e) => {
    if (hx == null) return;
    const d = e.changedTouches[0].clientX - hx; hx = null;
    if (Math.abs(d) > 50) mover(d < 0 ? 1 : -1);
  });
}
// Hoja para saltar a cualquier mes
function abrirSelectorMes() {
  const ps = new Set(S.periodos());
  const lista = [...ps];
  const anios = [];
  for (let a = +lista.at(-1).slice(0, 4); a >= +lista[0].slice(0, 4); a--) anios.push(String(a));
  const root = document.createElement('div');
  root.className = 'modal abajo';
  root.innerHTML = `
    <div class="modal-card hoja" role="dialog" aria-label="Ir a un mes">
      <div class="asa"></div>
      <h2>Ir a un mes</h2>
      ${anios.map((a) => `
        <section class="selector-anio" data-anio-sel="${a}">
          <div class="etq">${a}</div>
          <div class="selector-mes">${S.MESES.map((nombre, k) => {
            const p = `${a}-${String(k + 1).padStart(2, '0')}`;
            if (!ps.has(p)) return `<button disabled>${nombre.slice(0, 3)}<small>&nbsp;</small></button>`;
            const t = S.totales(S.movsDe(p));
            return `<button data-ir="${p}" aria-current="${p === ui.periodo}">${nombre.slice(0, 3)}<small class="${t.balance > 0 ? 'pos' : ''}">${S.eur0(t.balance)}</small></button>`;
          }).join('')}</div>
        </section>`).join('')}
      <button class="txt bloque" data-cerrar>Cerrar</button>
    </div>`;
  document.body.append(root);
  if (ui.periodo.slice(0, 4) !== anios[0]) root.querySelector(`[data-anio-sel="${ui.periodo.slice(0, 4)}"]`)?.scrollIntoView({ block: 'start' });
  root.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('button');
    if (e.target === root || b?.hasAttribute('data-cerrar')) return cerrarConAnimacion(root);
    if (b?.dataset.ir) {
      ui.periodo = b.dataset.ir; ui.filtroCat = null;
      cerrarConAnimacion(root);
      render(); window.scrollTo(0, 0);
    }
  });
}

function mover(n) {
  const ps = S.periodos();
  const i = ps.indexOf(ui.periodo) + n;
  if (i >= 0 && i < ps.length) { ui.periodo = ps[i]; ui.filtroCat = null; render(); }
}

// ---------- Vista: Resumen ----------
function vistaResumen() {
  const anios = S.anios();
  if (!ui.anio || !anios.includes(ui.anio)) ui.anio = S.periodoActual().slice(0, 4);
  const r = S.resumenAnual(ui.anio, ui.incluirExtra);
  const hayExtras = S.data.movimientos.some((m) => m.extra && m.periodo.startsWith(ui.anio));
  const maxCat = Math.max(1, ...r.porCategoria.map((c) => Math.abs(c.total)));

  view.innerHTML = `
    <header class="top"><h1>Resumen</h1>
      <div class="seg">${anios.map((a) => `<button data-anio="${a}" aria-selected="${a === ui.anio}">${a}</button>`).join('')}</div>
    </header>
    ${hayExtras ? `<label class="fila-switch card compacto">
      <span><b>Incluir extraordinarios</b><small>${ui.incluirExtra ? 'Incluidos: así cuadra con el balance real.' : 'Excluidos (p. ej. el piso) para ver tu ritmo normal.'}</small></span>
      <input type="checkbox" class="switch" id="sw-extra" ${ui.incluirExtra ? 'checked' : ''}></label>` : ''}
    <section class="kpis">
      <div class="kpi hero"><small>Ahorro ${ui.anio}</small><b class="${clsImp(r.total.balance)}">${S.signo(r.total.balance)}</b></div>
      <div class="kpi"><small>Gasto medio / mes</small><b>${S.eur(r.mediaGasto)}</b></div>
      <div class="kpi"><small>Ahorras</small><b>${Math.round(r.tasaAhorro * 100)} %</b><small class="sub">de lo que ingresas</small></div>
    </section>
    <section class="card"><h2>Ingresos y gastos por mes</h2><div id="chart"></div></section>
    <section class="card">
      <h2>Mes a mes</h2>
      <table class="tabla">
        <thead><tr><th>Mes</th><th>Gastos €</th><th>Ingresos €</th><th>Balance €</th></tr></thead>
        <tbody>${r.meses.filter((m) => m.n).map((m) => `<tr data-p="${m.p}">
          <td>${S.MESES[+m.p.slice(5) - 1]}</td><td>${S.num(m.gastos)}</td><td class="pos">${S.num(m.ingresos)}</td>
          <td class="${clsImp(m.balance)}"><b>${S.num(m.balance)}</b></td></tr>`).join('')}</tbody>
        <tfoot><tr><td>Total</td><td>${S.num(r.total.gastos)}</td><td class="pos">${S.num(r.total.ingresos)}</td><td class="${clsImp(r.total.balance)}">${S.num(r.total.balance)}</td></tr></tfoot>
      </table>
    </section>
    <section class="card">
      <h2>Balance por categoría</h2>
      <div class="cats-bars">${r.porCategoria.map((c) => `
        <div class="cat-fila estatica">
          <span class="em">${c.cat.emoji}</span>
          <span class="cat-main">
            <span class="cat-top"><span>${esc(c.cat.nombre)}</span><span class="cat-val ${clsImp(c.total)}">${S.signo(c.total)}</span></span>
            <span class="track"><span class="fill ${c.total > 0 ? 'in' : ''}" style="width:${(Math.abs(c.total) / maxCat) * 100}%"></span></span>
          </span></div>`).join('')}
      </div>
    </section>`;

  $('#chart', view).append(barrasMensuales(r.meses, {
    onAbrir: (p) => { ui.periodo = p; ui.filtroCat = null; ir('mes'); },
  }));
  $('#sw-extra', view)?.addEventListener('change', (e) => { ui.incluirExtra = e.target.checked; render(); });
}

// ---------- Vista: Buscar ----------
function vistaBuscar() {
  view.innerHTML = `
    <header class="top"><h1>Buscar</h1></header>
    <div class="buscador"><input id="q" type="search" placeholder="padel, gasolina, regalo…" value="${esc(ui.q)}" autocomplete="off" enterkeyhint="search"></div>
    <div id="res"></div>`;
  const inp = $('#q', view);
  const pintar = () => {
    ui.q = inp.value;
    const res = S.buscar(ui.q);
    const t = S.totales(res);
    const porMes = new Map();
    for (const m of res) { if (!porMes.has(m.periodo)) porMes.set(m.periodo, []); porMes.get(m.periodo).push(m); }
    $('#res', view).innerHTML = !ui.q.trim() ? `<div class="vacio-txt">Busca en todo tu histórico.<br>Verás cuánto llevas gastado en algo y cuándo.</div>`
      : !res.length ? '<div class="vacio-txt">Sin resultados.</div>'
      : `<p class="muted centro">${res.length} movimiento${res.length > 1 ? 's' : ''} en ${porMes.size} mes${porMes.size > 1 ? 'es' : ''}</p>
        <section class="kpis">
          <div class="kpi"><small>Gastado</small><b>${S.eur(t.gastos)}</b></div>
          <div class="kpi"><small>Recibido</small><b class="pos">${S.eur(t.ingresos)}</b></div>
        </section>
        <section class="card lista-card">${[...porMes].map(([p, ms]) => `
          <div class="dia"><span>${S.etiquetaPeriodo(p)}</span><span>${S.signo(S.r2(ms.reduce((s, m) => s + m.importe, 0)))}</span></div>
          <ul class="movs">${ms.map((m) => filaMov(m, { conMes: true })).join('')}</ul>`).join('')}
        </section>`;
    view.querySelectorAll('.movs').forEach(activarDeslizar);
  };
  inp.addEventListener('input', pintar);
  pintar();
  if (!ui.q) setTimeout(() => inp.focus(), 50);
}

// ---------- Vista: Ajustes ----------
function vistaAjustes() {
  const d = S.diasDesdeCopia();
  const catsOpts = (sel) => S.data.categorias.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${c.emoji} ${esc(c.nombre)}</option>`).join('');
  view.innerHTML = `
    <header class="top"><h1>Ajustes</h1></header>
    ${seccionSync()}
    <section class="card">
      <h2>💾 Copia en archivo</h2>
      <p class="muted">${Sync.activa() ? 'Con la sincronización ya tienes copia en GitHub (con historial). Esto es por si quieres un archivo aparte.' : 'Sin sincronización, tus datos viven <b>solo en este dispositivo</b>. Guarda una copia en iCloud Drive de vez en cuando.'}
        ${d === Infinity ? 'Aún no has hecho ninguna.' : `Última: hace ${d} día${d === 1 ? '' : 's'}.`}</p>
      <div class="botones">
        <button class="primario" data-a="copia">Exportar copia</button>
        <button class="secundario" data-a="csv">Exportar CSV (Excel/Numbers)</button>
        <button class="secundario" data-a="importar">Importar / restaurar</button>
      </div>
    </section>
    <section class="card">
      <h2>🎯 Presupuestos y categorías</h2>
      <p class="muted">Pon un límite mensual a las categorías que quieras vigilar. Déjalo vacío para no tener límite.</p>
      <ul class="ajuste-lista" id="cats">
        ${S.data.categorias.map((c, i) => `<li>
          <input class="emoji-in" data-ci="${i}" data-k="emoji" value="${esc(c.emoji)}" aria-label="Emoji">
          <input class="nombre-in" data-ci="${i}" data-k="nombre" value="${esc(c.nombre)}" aria-label="Nombre">
          ${c.tipo === 'gasto' ? `<span class="pres"><input data-ci="${i}" data-k="presupuesto" inputmode="decimal" placeholder="—" value="${c.presupuesto ?? ''}" aria-label="Presupuesto de ${esc(c.nombre)}"> €</span>` : '<span class="pres muted">ingreso</span>'}
        </li>`).join('')}
      </ul>
      <button class="txt" data-a="nuevacat">＋ Nueva categoría</button>
    </section>
    <section class="card">
      <h2>🔁 Gastos fijos</h2>
      <p class="muted">Se te proponen al empezar cada mes (cuando metes la nómina).</p>
      <ul class="ajuste-lista" id="fijos">
        ${S.data.fijos.map((f, i) => `<li>
          <input class="nombre-in" data-fi="${i}" data-k="desc" value="${esc(f.desc)}" aria-label="Concepto">
          <select data-fi="${i}" data-k="cat" aria-label="Categoría">${catsOpts(f.cat)}</select>
          <span class="pres"><input data-fi="${i}" data-k="importe" inputmode="decimal" value="${String(Math.abs(f.importe)).replace('.', ',')}" aria-label="Importe"> €</span>
          <button class="quitar" data-quitar="${i}" aria-label="Quitar">✕</button>
        </li>`).join('')}
      </ul>
      <button class="txt" data-a="nuevofijo">＋ Añadir gasto fijo</button>
    </section>
    <section class="card">
      <h2>ℹ️ Sobre la app</h2>
      <p class="muted">${S.data.movimientos.length} movimientos en ${S.periodos().length} meses. Sin servidores ni cuentas: nada sale de tu dispositivo.
      Los meses van de nómina a nómina; una nómina cobrada del día 15 en adelante abre el mes siguiente. Las pagas extra no abren mes.</p>
      <button class="peligro" data-a="borrartodo">Borrar todos los datos</button>
    </section>`;

  view.addEventListener('change', guardarAjuste);
}
// ---------- sincronización ----------
function hace(iso) {
  if (!iso) return '';
  const s = Math.round((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'ahora';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
}
function textoSync(e = Sync.getEstado()) {
  switch (e.fase) {
    case 'ok': return `☁︎ Sincronizado ${hace(e.ultima)}`;
    case 'sync': case 'pendiente': return '↻ Sincronizando…';
    case 'offline': return '☁︎ Sin conexión: se sincroniza al volver la red';
    case 'error': return `⚠︎ ${e.msg}`;
    default: return '';
  }
}
function pintarSync(e) {
  document.querySelectorAll('[data-sync]').forEach((n) => {
    n.textContent = textoSync(e);
    n.dataset.fase = e.fase;
  });
}
Sync.suscribir(pintarSync);
Sync.onCambiosRemotos(() => {
  // no repintar mientras se escribe en un campo de la vista
  if (view.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  render();
});

function seccionSync() {
  if (Sync.activa()) {
    return `<section class="card">
      <h2>☁️ Sincronización</h2>
      <p class="muted">Conectado a <b>${esc(Sync.repo())}</b>.<br><span data-sync></span></p>
      <div class="botones">
        <button class="secundario" data-a="sync-ya">Sincronizar ahora</button>
        <button class="secundario" data-a="sync-codigo">Copiar código para otro dispositivo</button>
      </div>
      <p class="nota">El código incluye tu token: pégalo solo en tus dispositivos.</p>
      <button class="txt bloque" data-a="sync-off">Desconectar este dispositivo</button>
    </section>`;
  }
  return `<section class="card">
    <h2>☁️ Sincronización</h2>
    <p class="muted">Guarda tus datos en un repositorio <b>privado</b> de GitHub para tenerlos en el iPhone y en el PC. Sigue funcionando sin conexión.</p>
    <details class="ayuda"><summary>¿Cómo lo configuro? (una sola vez)</summary>
      <ol>
        <li>En GitHub crea un repositorio <b>privado</b> vacío, p. ej. <code>gastos-datos</code>.</li>
        <li>Ve a <b>Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</b>.</li>
        <li>Pon caducidad larga y, en <i>Repository access</i>, elige <b>Only select repositories</b> → <code>gastos-datos</code>.</li>
        <li>En <i>Permissions</i> (pestaña <b>Repositories</b>) pulsa <b>+ Add permissions</b>, busca <b>Contents</b> y cámbialo de Read-only a <b>Read and write</b>. <i>Metadata</i> se añade solo. Pulsa <b>Generate token</b> y cópialo: solo se muestra una vez.</li>
        <li>Copia el token y pégalo aquí junto al repositorio.</li>
        <li>En tu otro dispositivo usa <b>“Copiar código para otro dispositivo”</b>: te ahorras volver a escribir el token.</li>
      </ol>
    </details>
    <input id="sync-repo" class="campo" placeholder="usuario/gastos-datos" autocomplete="off" autocapitalize="off" spellcheck="false">
    <input id="sync-token" class="campo" type="password" placeholder="Token (github_pat_…) o código de conexión" autocomplete="off" autocapitalize="off" spellcheck="false">
    <p class="error" id="sync-err" hidden></p>
    <button class="primario" data-a="sync-on">Conectar</button>
  </section>`;
}
async function conectarSync(btn) {
  const err = $('#sync-err', view);
  let repo = $('#sync-repo', view).value;
  let token = $('#sync-token', view).value;
  const codigo = Sync.leerCodigo(token) || Sync.leerCodigo(repo);
  if (codigo) ({ repo, token } = codigo);
  err.hidden = true;
  btn.disabled = true;
  btn.textContent = 'Conectando…';
  try {
    await Sync.conectar(repo, token);
    ui.periodo = S.periodoActual();
    ir(S.hayDatos() ? 'mes' : 'ajustes');
    toast(`✅ Sincronizado con ${esc(Sync.repo())}`);
  } catch (e) {
    err.textContent = e.message;
    err.hidden = false;
    btn.disabled = false;
    btn.textContent = 'Conectar';
  }
}

function guardarAjuste(e) {
  const t = e.target;
  if (t.dataset.ci != null) {
    const c = S.data.categorias[+t.dataset.ci];
    if (t.dataset.k === 'presupuesto') {
      const v = parseImporte(t.value);
      c.presupuesto = v > 0 ? v : null;
    } else if (t.value.trim()) c[t.dataset.k] = t.value.trim();
    S.tocarConfig();
    toast('Guardado');
  }
  if (t.dataset.fi != null) {
    const f = S.data.fijos[+t.dataset.fi];
    if (t.dataset.k === 'importe') {
      const v = parseImporte(t.value);
      if (v > 0) f.importe = S.cat(f.cat).tipo === 'ingreso' ? v : -v;
    } else if (t.dataset.k === 'cat') {
      f.cat = t.value;
      f.importe = Math.abs(f.importe) * (S.cat(f.cat).tipo === 'ingreso' ? 1 : -1);
    } else if (t.value.trim()) f.desc = t.value.trim();
    S.tocarConfig();
    toast('Guardado');
  }
}

// ---------- copia / importación ----------
async function compartirArchivo(nombre, contenido, tipo) {
  const file = new File([contenido], nombre, { type: tipo });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return true;
}
const sello = () => S.hoyISO();
async function hacerCopia() {
  const ok = await compartirArchivo(`gastos-copia-${sello()}.json`, S.exportarJSON(), 'application/json');
  if (ok) { toast('Copia exportada'); render(); }
}
function importar() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,application/json';
  inp.onchange = async () => {
    try {
      const nuevo = S.validarImport(JSON.parse(await inp.files[0].text()));
      const n = nuevo.movimientos.length;
      if (S.hayDatos() && !confirm(`Esto sustituye tus ${S.data.movimientos.length} movimientos actuales por los ${n} del archivo. ¿Seguir?`)) return;
      S.reemplazarTodo(nuevo);
      ui.periodo = S.periodoActual(); ui.anio = null; ui.filtroCat = null;
      ir('mes');
      toast(`✅ Importados ${n} movimientos`);
    } catch (e) {
      alert('No se pudo importar: ' + e.message);
    }
  };
  inp.click();
}

// ---------- navegación ----------
function ir(v) { ui.vista = v; render(); window.scrollTo(0, 0); }
function render() {
  document.querySelectorAll('.tabbar [data-v]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.v === ui.vista)));
  view.removeEventListener('change', guardarAjuste);
  ({ mes: vistaMes, resumen: vistaResumen, buscar: vistaBuscar, ajustes: vistaAjustes })[ui.vista]();
  pintarSync(Sync.getEstado());
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) {
    const tr = e.target.closest('tr[data-p]');
    if (tr) { ui.periodo = tr.dataset.p; ui.filtroCat = null; ir('mes'); }
    return;
  }
  if (b.dataset.v) return ir(b.dataset.v);
  if (b.dataset.anio) { ui.anio = b.dataset.anio; return render(); }
  if (b.dataset.cat && b.classList.contains('cat-fila')) {
    ui.filtroCat = ui.filtroCat === b.dataset.cat ? null : b.dataset.cat;
    render();
    $('.lista-card', view)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (b.dataset.quitar != null) { S.data.fijos.splice(+b.dataset.quitar, 1); S.tocarConfig(); return render(); }
  switch (b.dataset.a) {
    case 'add': return abrirEditor({ onHecho });
    case 'prev': return mover(-1);
    case 'elegir-mes': return abrirSelectorMes();
    case 'mes-actual': ui.periodo = S.periodoActual(); ui.filtroCat = null; return render();
    case 'next': return mover(1);
    case 'nofiltro': ui.filtroCat = null; return render();
    case 'fijos': return abrirFijos({ onHecho: (a) => { render(); if (a.length) toast(`Añadidos ${a.length} gastos fijos`); } });
    case 'copia': return hacerCopia();
    case 'csv': return compartirArchivo(`gastos-${sello()}.csv`, S.exportarCSV(), 'text/csv');
    case 'importar': return importar();
    case 'sync-on': return conectarSync(b);
    case 'sync-ya': return Sync.sincronizar();
    case 'sync-codigo':
      navigator.clipboard?.writeText(Sync.codigoConexion())
        .then(() => toast('Código copiado. Pégalo en Ajustes del otro dispositivo.'))
        .catch(() => prompt('Copia este código:', Sync.codigoConexion()));
      return;
    case 'sync-off':
      if (confirm('¿Desconectar? Los datos se quedan en este dispositivo y en GitHub, pero dejarán de sincronizarse aquí.')) { Sync.desconectar(); render(); }
      return;
    case 'nuevacat': {
      const nombre = prompt('Nombre de la categoría');
      if (!nombre?.trim()) return;
      const tipo = confirm('¿Es una categoría de INGRESOS? (Aceptar = ingreso, Cancelar = gasto)') ? 'ingreso' : 'gasto';
      S.data.categorias.push({ id: 'C_' + S.uid(), nombre: nombre.trim(), emoji: '🏷️', tipo, presupuesto: null });
      S.tocarConfig(); return render();
    }
    case 'nuevofijo':
      S.data.fijos.push({ desc: 'Nuevo', importe: -1, cat: 'GASTO_FIJO' });
      S.tocarConfig(); render();
      return view.querySelector('#fijos li:last-child .nombre-in')?.select();
    case 'borrartodo':
      if (confirm('¿Borrar TODOS los movimientos de este iPhone? Haz antes una copia.') && confirm('¿Seguro? No se puede deshacer.')) {
        S.reemplazarTodo(S.validarImport({ ...S.data, movimientos: [] }));
        ui.periodo = S.periodoActual(); render();
      }
      return;
  }
});

render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
navigator.storage?.persist?.();
