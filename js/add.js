// Hoja para añadir / editar un movimiento y hoja de gastos fijos.
import {
  data, cat, anadir, actualizar, borrar, sugerencias, categoriaPara, hoyISO, isoDe,
  periodos, periodoActual, sumarMes, etiquetaPeriodo, r2, norm,
} from './store.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function parseImporte(txt) {
  const s = String(txt).trim().replace(/\s|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? Math.abs(n) : NaN;
}
const fmtInput = (n) => String(r2(Math.abs(n))).replace('.', ',');

export function cerrarConAnimacion(nodo) {
  nodo.classList.add('saliendo');
  document.activeElement?.blur();
  setTimeout(() => nodo.remove(), 220);
}

/**
 * Abre el editor. `mov` para editar; sin él, crea uno nuevo.
 * onHecho({tipo:'nuevo'|'editado'|'borrado', mov, nuevoPeriodo, deshacer})
 */
export function abrirEditor({ mov = null, onHecho }) {
  const editando = !!mov;
  const st = {
    ingreso: editando ? mov.importe > 0 : false,
    importe: editando ? fmtInput(mov.importe) : '',
    desc: editando ? mov.desc : '',
    cat: editando ? mov.cat : null,
    fecha: editando ? mov.fecha : hoyISO(),
    extra: editando ? !!mov.extra : false,
    periodo: editando ? mov.periodo : '',
    catManual: editando,
    tipoManual: editando,
  };

  const root = document.createElement('div');
  root.className = 'modal';
  root.innerHTML = `
    <div class="modal-card" role="dialog" aria-label="${editando ? 'Editar movimiento' : 'Nuevo movimiento'}">
      <header class="modal-head">
        <button class="txt" data-a="cancelar">Cancelar</button>
        <div class="seg" role="tablist">
          <button data-tipo="gasto" role="tab">Gasto</button>
          <button data-tipo="ingreso" role="tab">Ingreso</button>
        </div>
        <button class="txt fuerte" data-a="guardar">Guardar</button>
      </header>
      <div class="modal-body">
        <label class="importe">
          <span class="signo"></span>
          <input id="f-importe" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Importe" value="${esc(st.importe)}">
          <span class="moneda">€</span>
        </label>
        <input id="f-desc" class="campo" placeholder="Concepto (opcional)" autocomplete="off" enterkeyhint="done" value="${esc(st.desc)}">
        <div class="chips sug" id="f-sug"></div>
        <div class="etq">Categoría</div>
        <div class="chips cats" id="f-cats"></div>
        <div class="etq">Fecha</div>
        <div class="chips" id="f-fecha">
          <button data-f="hoy">Hoy</button>
          <button data-f="ayer">Ayer</button>
          <label class="chip-fecha"><span></span><input type="date" id="f-fecha-input" aria-label="Elegir fecha"></label>
        </div>
        <details class="mas" ${editando && (st.extra) ? 'open' : ''}>
          <summary>Más opciones</summary>
          <label class="fila-switch">
            <span><b>Extraordinario</b><small>Cuenta en el balance, pero no en gráficos ni medias (p. ej. el piso).</small></span>
            <input type="checkbox" id="f-extra" class="switch" ${st.extra ? 'checked' : ''}>
          </label>
          <label class="fila-select">
            <span><b>Mes</b><small>Por defecto, el mes en curso.</small></span>
            <select id="f-periodo"></select>
          </label>
        </details>
        ${editando ? '<button class="peligro" data-a="borrar">Borrar movimiento</button>' : ''}
      </div>
    </div>`;
  document.body.append(root);

  const inImp = $('#f-importe', root);
  const inDesc = $('#f-desc', root);
  const btnGuardar = $('[data-a=guardar]', root);

  // Periodo select
  const ps = periodos();
  const sig = sumarMes(periodoActual(), 1);
  const opciones = [...new Set([...ps, sig, st.periodo].filter(Boolean))].sort().reverse();
  $('#f-periodo', root).innerHTML = (editando ? '' : '<option value="">Automático</option>') +
    opciones.map((p) => `<option value="${p}" ${p === st.periodo ? 'selected' : ''}>${etiquetaPeriodo(p)}</option>`).join('');

  function pintar() {
    root.querySelectorAll('[data-tipo]').forEach((b) => b.setAttribute('aria-selected', String((b.dataset.tipo === 'ingreso') === st.ingreso)));
    root.classList.toggle('es-ingreso', st.ingreso);
    $('.signo', root).textContent = st.ingreso ? '+' : '−';
    // categorías: primero las del tipo actual
    const cs = [...data.categorias].sort((a, b) => ((a.tipo === 'ingreso') === st.ingreso ? 0 : 1) - ((b.tipo === 'ingreso') === st.ingreso ? 0 : 1));
    $('#f-cats', root).innerHTML = cs.map((c) =>
      `<button data-cat="${c.id}" aria-pressed="${c.id === st.cat}" class="${(c.tipo === 'ingreso') !== st.ingreso ? 'otro' : ''}">${c.emoji} ${esc(c.nombre)}</button>`).join('');
    // fecha
    const hoy = hoyISO();
    const ayer = isoDe(new Date(Date.now() - 864e5));
    $('[data-f=hoy]', root).setAttribute('aria-pressed', String(st.fecha === hoy));
    $('[data-f=ayer]', root).setAttribute('aria-pressed', String(st.fecha === ayer));
    const otra = st.fecha !== hoy && st.fecha !== ayer;
    const lab = $('.chip-fecha', root);
    lab.setAttribute('aria-pressed', String(otra));
    lab.querySelector('span').textContent = otra
      ? new Date(st.fecha + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: '2-digit' })
      : '📅 Otra';
    $('#f-fecha-input', root).value = st.fecha;
    pintarSug();
    validar();
  }

  function pintarSug() {
    const q = norm(st.desc);
    let lista = sugerencias(40);
    if (q) lista = lista.filter((s) => norm(s.desc).includes(q) && norm(s.desc) !== q);
    lista = lista.filter((s) => (s.importe > 0) === st.ingreso || q).slice(0, 10);
    $('#f-sug', root).innerHTML = lista.map((s, i) =>
      `<button data-sug="${i}">${cat(s.cat).emoji} ${esc(s.desc)}</button>`).join('');
    $('#f-sug', root)._lista = lista;
  }

  function validar() {
    const ok = parseImporte(inImp.value) > 0 && !!st.cat;
    btnGuardar.disabled = !ok;
    return ok;
  }

  function aplicarCat(id, desdeUsuario) {
    st.cat = id;
    if (desdeUsuario) st.catManual = true;
    pintar();
  }

  // eventos
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) { if (e.target === root) cerrar(); return; }
    if (t.dataset.tipo) {
      st.ingreso = t.dataset.tipo === 'ingreso';
      st.tipoManual = true;
      pintar();
      if (!inImp.value) inImp.focus();
      return;
    }
    if (t.dataset.cat) {
      st.cat = t.dataset.cat; st.catManual = true;
      if (!editando && !st.tipoManual) st.ingreso = cat(st.cat).tipo === 'ingreso';
      pintar(); return;
    }
    if (t.dataset.sug != null) {
      const s = $('#f-sug', root)._lista[+t.dataset.sug];
      st.desc = s.desc; inDesc.value = s.desc;
      st.cat = s.cat; if (!st.tipoManual) st.ingreso = s.importe > 0;
      if (!inImp.value) { inImp.value = fmtInput(s.importe); ajustarAncho(); }
      pintar(); return;
    }
    if (t.dataset.f === 'hoy') { st.fecha = hoyISO(); pintar(); return; }
    if (t.dataset.f === 'ayer') { st.fecha = isoDe(new Date(Date.now() - 864e5)); pintar(); return; }
    if (t.dataset.a === 'cancelar') cerrar();
    if (t.dataset.a === 'guardar') guardarMov();
    if (t.dataset.a === 'borrar') {
      const b = borrar(mov.id);
      cerrar();
      onHecho?.({ tipo: 'borrado', mov, deshacerInfo: b });
    }
  });
  const ajustarAncho = () => { inImp.style.width = Math.max(1, (inImp.value || '0').length) + 0.6 + 'ch'; };
  inImp.addEventListener('input', () => { ajustarAncho(); validar(); });
  inDesc.addEventListener('input', () => {
    st.desc = inDesc.value;
    if (!st.catManual || !st.cat) {
      const p = categoriaPara(st.desc);
      if (p) { st.cat = p.cat; if (!st.tipoManual) st.ingreso = p.importe > 0; }
    }
    pintar();
  });
  inDesc.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (validar()) guardarMov(); else inDesc.blur(); } });
  $('#f-fecha-input', root).addEventListener('change', (e) => { if (e.target.value) { st.fecha = e.target.value; pintar(); } });
  $('#f-extra', root).addEventListener('change', (e) => { st.extra = e.target.checked; });
  $('#f-periodo', root).addEventListener('change', (e) => { st.periodo = e.target.value; });

  function guardarMov() {
    if (!validar()) return;
    const imp = parseImporte(inImp.value) * (st.ingreso ? 1 : -1);
    const desc = st.desc.trim() || cat(st.cat).nombre;
    if (editando) {
      actualizar(mov.id, { importe: imp, desc, cat: st.cat, fecha: st.fecha, extra: st.extra, periodo: st.periodo || mov.periodo });
      cerrar();
      onHecho?.({ tipo: 'editado', mov });
    } else {
      const res = anadir({ importe: imp, desc, cat: st.cat, fecha: st.fecha, extra: st.extra, ...(st.periodo ? { periodo: st.periodo } : {}) });
      cerrar();
      onHecho?.({ tipo: 'nuevo', ...res });
    }
  }
  function cerrar() { cerrarConAnimacion(root); }

  pintar();
  ajustarAncho();
  if (!editando) inImp.focus();
}

/** Hoja de gastos fijos: marcar y añadir de una vez. */
export function abrirFijos({ fecha = hoyISO(), periodo, titulo = 'Gastos fijos', onHecho }) {
  const root = document.createElement('div');
  root.className = 'modal abajo';
  const fijos = data.fijos;
  root.innerHTML = `
    <div class="modal-card hoja" role="dialog" aria-label="${titulo}">
      <div class="asa"></div>
      <h2>${titulo}</h2>
      ${fijos.length ? `<p class="muted">Se añaden con fecha ${new Date(fecha + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}. Puedes cambiar los importes.</p>
      <ul class="lista-fijos">
        ${fijos.map((f, i) => `
          <li><label>
            <input type="checkbox" class="check" data-i="${i}" checked>
            <span class="em">${cat(f.cat).emoji}</span>
            <span class="d">${esc(f.desc)}</span>
          </label>
          <input class="mini-imp" data-imp="${i}" inputmode="decimal" value="${fmtInput(f.importe)}" aria-label="Importe de ${esc(f.desc)}"> €</li>`).join('')}
      </ul>
      <button class="primario" data-a="ok"></button>` : '<p class="muted">No tienes gastos fijos. Añádelos en Ajustes.</p>'}
      <button class="txt bloque" data-a="no">Ahora no</button>
    </div>`;
  document.body.append(root);
  const btn = $('[data-a=ok]', root);
  const contar = () => {
    if (!btn) return;
    const n = root.querySelectorAll('.check:checked').length;
    btn.textContent = n ? `Añadir ${n} movimiento${n > 1 ? 's' : ''}` : 'Nada que añadir';
    btn.disabled = !n;
  };
  contar();
  root.addEventListener('change', contar);
  root.addEventListener('click', (e) => {
    if (e.target === root) return cerrarConAnimacion(root);
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'no') cerrarConAnimacion(root);
    if (a === 'ok') {
      const añadidos = [];
      root.querySelectorAll('.check:checked').forEach((c) => {
        const f = fijos[+c.dataset.i];
        const imp = parseImporte(root.querySelector(`[data-imp="${c.dataset.i}"]`).value);
        if (!(imp > 0)) return;
        añadidos.push(anadir({ desc: f.desc, cat: f.cat, fecha, importe: f.importe < 0 ? -imp : imp, ...(periodo ? { periodo } : {}) }).mov);
      });
      cerrarConAnimacion(root);
      onHecho?.(añadidos);
    }
  });
}

