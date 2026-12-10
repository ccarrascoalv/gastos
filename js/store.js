// Datos de la app: se guardan solo en este dispositivo (localStorage).
const KEY = 'gastos.v1';

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
  'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

const CATEGORIAS_BASE = [
  ['NOMINA', 'Nómina', '💼', 'ingreso'],
  ['PAGA_EXTRA', 'Paga extra', '💰', 'ingreso'],
  ['INGRESO_VARIADO', 'Ingreso variado', '💶', 'ingreso'],
  ['GASTO_FIJO', 'Gasto fijo', '🔁', 'gasto'],
  ['COMIDA', 'Comida', '🍕', 'gasto'],
  ['OCIO', 'Ocio', '🎮', 'gasto'],
  ['DEPORTE', 'Deporte', '🎾', 'gasto'],
  ['REGALOS', 'Regalos', '🎁', 'gasto'],
  ['VIAJES', 'Viajes', '✈️', 'gasto'],
  ['SALUD', 'Salud', '💊', 'gasto'],
  ['TRANSPORTE', 'Transporte', '🚌', 'gasto'],
  ['PISO', 'Piso', '🏠', 'gasto'],
  ['OTROS', 'Otros', '❔', 'gasto'],
].map(([id, nombre, emoji, tipo]) => ({ id, nombre, emoji, tipo, presupuesto: null }));

function vacio() {
  return {
    version: 1, app: 'gastos',
    categorias: structuredClone(CATEGORIAS_BASE),
    fijos: [
      { desc: 'Spotify', importe: -3.5, cat: 'GASTO_FIJO' },
      { desc: 'iCloud', importe: -1, cat: 'GASTO_FIJO' },
      { desc: 'Seguro', importe: -52, cat: 'GASTO_FIJO' },
    ],
    movimientos: [],
    borrados: {},      // id -> fecha de borrado (para sincronizar borrados)
    modConfig: 0,      // última modificación de categorías / fijos
    ajustes: { ultimaCopia: null, periodoActual: null },
  };
}

export let data = cargar();

function cargar() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalizar(JSON.parse(raw));
  } catch (e) { console.error(e); }
  return vacio();
}

function normalizar(d) {
  const base = vacio();
  const out = { ...base, ...d, ajustes: { ...base.ajustes, ...(d.ajustes || {}) } };
  if (!Array.isArray(out.categorias) || !out.categorias.length) out.categorias = base.categorias;
  if (!Array.isArray(out.fijos)) out.fijos = base.fijos;
  if (!Array.isArray(out.movimientos)) out.movimientos = [];
  if (!out.borrados || typeof out.borrados !== 'object') out.borrados = {};
  return out;
}

let alCambiar = null;
/** Registra una función que se llama tras cada cambio hecho por el usuario (la usa la sincronización). */
export function onCambio(fn) { alCambiar = fn; }
function guardarLocal() { localStorage.setItem(KEY, JSON.stringify(data)); }
export function guardar() {
  guardarLocal();
  alCambiar?.();
}
/** Marca categorías / fijos como modificados y guarda. */
export function tocarConfig() {
  data.modConfig = Date.now();
  guardar();
}

export function hayDatos() { return data.movimientos.length > 0; }

// ---------- utilidades ----------
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const r2 = (n) => Math.round(n * 100) / 100;
export const hoyISO = () => isoDe(new Date());
export function isoDe(d) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
}
const fmtEur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtEur0 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const limpio = (s) => s.replace(/\u00a0/g, '\u202f').replace('-', '\u2212');
export const eur = (n) => limpio(fmtEur.format(n));
export const eur0 = (n) => limpio(fmtEur0.format(n));
const fmtNum = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (n) => limpio(fmtNum.format(n));
export const signo = (n) => (n > 0 ? '+' : '') + eur(n);

export function cat(id) {
  return data.categorias.find((c) => c.id === id) || { id, nombre: id, emoji: '❔', tipo: 'gasto', presupuesto: null };
}

// ---------- periodos (de nómina a nómina) ----------
export function etiquetaPeriodo(p, corto = false) {
  const [a, m] = p.split('-').map(Number);
  return `${MESES[m - 1]} ${corto ? String(a).slice(2) : a}`;
}
export function sumarMes(p, n) {
  let [a, m] = p.split('-').map(Number);
  m += n;
  while (m > 12) { m -= 12; a++; }
  while (m < 1) { m += 12; a--; }
  return `${a}-${String(m).padStart(2, '0')}`;
}
/** Mes al que da comienzo una nómina cobrada en `fecha`: del 15 en adelante abre el mes siguiente. */
export function periodoDeNomina(fecha) {
  const [a, m, d] = fecha.split('-').map(Number);
  const p = `${a}-${String(m).padStart(2, '0')}`;
  return d >= 15 ? sumarMes(p, 1) : p;
}
export function periodoActual() {
  let max = data.ajustes.periodoActual || null;
  for (const m of data.movimientos) if (!max || m.periodo > max) max = m.periodo;
  return max || hoyISO().slice(0, 7);
}
export function periodos() {
  const s = new Set(data.movimientos.map((m) => m.periodo));
  s.add(periodoActual());
  return [...s].sort();
}
export const movsDe = (p) => data.movimientos.filter((m) => m.periodo === p);

// ---------- altas / bajas ----------
/** Añade un movimiento. Si es una NÓMINA que corresponde a un mes posterior al actual, abre mes nuevo. */
export function anadir(mov) {
  const m = { id: uid(), extra: false, ...mov, importe: r2(mov.importe), mod: Date.now() };
  let nuevoPeriodo = null;
  if (!m.periodo) {
    const actual = periodoActual();
    m.periodo = actual;
    if (m.cat === 'NOMINA' && m.importe > 0) {
      const p = periodoDeNomina(m.fecha);
      if (p > actual) { m.periodo = p; nuevoPeriodo = p; data.ajustes.periodoActual = p; }
    }
  }
  data.movimientos.push(m);
  guardar();
  return { mov: m, nuevoPeriodo };
}
export function actualizar(id, cambios) {
  const m = data.movimientos.find((x) => x.id === id);
  if (!m) return;
  Object.assign(m, cambios, cambios.importe != null ? { importe: r2(cambios.importe) } : {}, { mod: Date.now() });
  guardar();
}
export function borrar(id) {
  const i = data.movimientos.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const [m] = data.movimientos.splice(i, 1);
  data.borrados[id] = Date.now();
  guardar();
  return { m, i };
}
export function restaurar({ m, i }) {
  delete data.borrados[m.id];
  m.mod = Date.now();
  data.movimientos.splice(Math.min(i, data.movimientos.length), 0, m);
  guardar();
}

// ---------- estadísticas ----------
export function totales(movs) {
  let gastos = 0, ingresos = 0;
  for (const m of movs) (m.importe < 0 ? (gastos += m.importe) : (ingresos += m.importe));
  return { gastos: r2(gastos), ingresos: r2(ingresos), balance: r2(gastos + ingresos) };
}
/** Gasto por categoría (solo importes negativos, sin extraordinarios), ordenado de mayor a menor. */
export function gastoPorCategoria(movs) {
  const map = new Map();
  for (const m of movs) {
    if (m.extra || m.importe >= 0) continue;
    map.set(m.cat, (map.get(m.cat) || 0) - m.importe);
  }
  for (const c of data.categorias) if (c.presupuesto && !map.has(c.id) && c.tipo === 'gasto') map.set(c.id, 0);
  return [...map].map(([id, v]) => ({ cat: cat(id), total: r2(v) })).sort((a, b) => b.total - a.total);
}
export function anios() {
  return [...new Set(periodos().map((p) => p.slice(0, 4)))].sort();
}
export function resumenAnual(anio, incluirExtra) {
  const meses = [];
  for (let i = 1; i <= 12; i++) {
    const p = `${anio}-${String(i).padStart(2, '0')}`;
    const ms = movsDe(p).filter((m) => incluirExtra || !m.extra);
    meses.push({ p, n: ms.length, ...totales(ms) });
  }
  const todos = data.movimientos.filter((m) => m.periodo.startsWith(anio) && (incluirExtra || !m.extra));
  const porCat = new Map();
  for (const m of todos) porCat.set(m.cat, (porCat.get(m.cat) || 0) + m.importe);
  const conDatos = meses.filter((m) => m.n);
  const tot = totales(todos);
  return {
    meses, total: tot,
    mediaGasto: conDatos.length ? r2(tot.gastos / conDatos.length) : 0,
    tasaAhorro: tot.ingresos ? tot.balance / tot.ingresos : 0,
    porCategoria: [...porCat].map(([id, v]) => ({ cat: cat(id), total: r2(v) })).sort((a, b) => a.total - b.total),
  };
}
export function buscar(q) {
  const n = norm(q);
  if (!n) return [];
  return data.movimientos.filter((m) => norm(m.desc).includes(n) || norm(cat(m.cat).nombre) === n)
    .sort((a, b) => (b.periodo + b.fecha).localeCompare(a.periodo + a.fecha));
}

// ---------- sugerencias para añadir rápido ----------
/** Descripciones frecuentes, con su última categoría e importe. Pondera lo reciente. */
export function sugerencias(limite = 12) {
  const recientes = new Set(periodos().slice(-4));
  const map = new Map();
  const orden = [...data.movimientos].sort((a, b) => (a.periodo + a.fecha).localeCompare(b.periodo + b.fecha));
  for (const m of orden) {
    const k = norm(m.desc);
    if (!k) continue;
    const e = map.get(k) || { score: 0 };
    e.score += recientes.has(m.periodo) ? 3 : 1;
    e.desc = m.desc.trim(); e.cat = m.cat; e.importe = m.importe;
    map.set(k, e);
  }
  return [...map.values()].filter((e) => e.score >= 2).sort((a, b) => b.score - a.score).slice(0, limite);
}
/** Categoría probable para una descripción escrita a mano. */
export function categoriaPara(desc) {
  const k = norm(desc);
  if (k.length < 2) return null;
  let mejor = null;
  for (const m of data.movimientos) {
    const n = norm(m.desc);
    if (n === k) mejor = { cat: m.cat, exacta: true, importe: m.importe };
    else if (!mejor?.exacta && (n.startsWith(k) || k.startsWith(n)) && n.length >= 3) mejor = { cat: m.cat, exacta: false, importe: m.importe };
  }
  return mejor;
}

// ---------- copia de seguridad ----------
export function exportarJSON() {
  data.ajustes.ultimaCopia = new Date().toISOString();
  guardar();
  return JSON.stringify(data, null, 1);
}
export function exportarCSV() {
  const esc = (s) => `"${String(s).replace(/"/g, '""')}"`;
  const filas = [['Fecha', 'Descripción', 'Importe', 'Categoría', 'Mes', 'Extraordinario'].join(';')];
  const orden = [...data.movimientos].sort((a, b) => (a.periodo + a.fecha).localeCompare(b.periodo + b.fecha));
  for (const m of orden) {
    filas.push([m.fecha, esc(m.desc), String(m.importe).replace('.', ','), esc(cat(m.cat).nombre),
      esc(etiquetaPeriodo(m.periodo)), m.extra ? 'Sí' : 'No'].join(';'));
  }
  return '﻿' + filas.join('\n');
}
export function validarImport(obj) {
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.movimientos)) throw new Error('El archivo no es una copia de esta app.');
  for (const m of obj.movimientos) {
    if (typeof m.importe !== 'number' || !/^\d{4}-\d{2}-\d{2}$/.test(m.fecha) || !/^\d{4}-\d{2}$/.test(m.periodo)) {
      throw new Error('Hay movimientos con formato incorrecto.');
    }
  }
  return normalizar(obj);
}
/** Sustituye todos los datos (importar copia / borrar todo). Los cambios se propagan al sincronizar. */
export function reemplazarTodo(nuevo) {
  const ahora = Date.now();
  const borrados = { ...data.borrados, ...nuevo.borrados };
  const ids = new Set(nuevo.movimientos.map((m) => m.id));
  for (const m of data.movimientos) if (!ids.has(m.id)) borrados[m.id] = ahora;
  for (const m of nuevo.movimientos) { m.mod = ahora; delete borrados[m.id]; }
  data = { ...nuevo, borrados, modConfig: ahora };
  guardar();
}

/**
 * Fusiona los datos remotos con los locales, movimiento a movimiento:
 * gana la versión modificada más tarde y los borrados se respetan.
 * Devuelve el JSON resultante (el que debe quedar en el remoto).
 */
export function fusionar(remoto) {
  const r = normalizar(remoto || {});
  const borrados = { ...r.borrados };
  for (const [id, t] of Object.entries(data.borrados)) borrados[id] = Math.max(borrados[id] || 0, t);
  const porId = new Map();
  for (const m of [...r.movimientos, ...data.movimientos]) {
    const e = porId.get(m.id);
    if (!e || (m.mod || 0) > (e.mod || 0)) porId.set(m.id, m);
  }
  const movimientos = [...porId.values()].filter((m) => !(borrados[m.id] >= (m.mod || 0)));
  const configRemota = (r.modConfig || 0) > (data.modConfig || 0);
  const maxStr = (a, b) => (!a ? b : !b ? a : a > b ? a : b);
  data = {
    ...data,
    movimientos, borrados,
    categorias: configRemota ? r.categorias : data.categorias,
    fijos: configRemota ? r.fijos : data.fijos,
    modConfig: Math.max(r.modConfig || 0, data.modConfig || 0),
    ajustes: {
      ultimaCopia: maxStr(r.ajustes.ultimaCopia, data.ajustes.ultimaCopia),
      periodoActual: maxStr(r.ajustes.periodoActual, data.ajustes.periodoActual),
    },
  };
  guardarLocal();
  return JSON.stringify(data, null, 1);
}
export function diasDesdeCopia() {
  const u = data.ajustes.ultimaCopia;
  return u ? Math.floor((Date.now() - new Date(u)) / 864e5) : Infinity;
}
