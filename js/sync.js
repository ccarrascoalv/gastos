// Sincronización con un archivo JSON en un repositorio PRIVADO de GitHub.
// La configuración (repo + token) se guarda aparte de los datos: nunca va en las copias.
import * as S from './store.js';

const KEY = 'gastos.sync';
const API = 'https://api.github.com';
const RUTA = 'datos.json';
const PREFIJO_CODIGO = 'gastos1:';

let cfg = leer();
const estado = { fase: cfg ? 'pendiente' : 'off', msg: '', ultima: cfg?.ultima || null };
const oyentes = new Set();
let enCurso = null;
let repetir = false;
let temporizador = null;
let alTraerCambios = null;

function leer() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
function escribir() {
  if (cfg) localStorage.setItem(KEY, JSON.stringify(cfg)); else localStorage.removeItem(KEY);
}
function fijar(fase, msg = '') {
  estado.fase = fase; estado.msg = msg;
  oyentes.forEach((f) => f(estado));
}

export const activa = () => !!cfg;
export const repo = () => cfg?.repo || '';
export const getEstado = () => estado;
export function suscribir(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }
/** Se llama cuando la sincronización trae cambios de otro dispositivo. */
export function onCambiosRemotos(fn) { alTraerCambios = fn; }

// ---------- base64 <-> UTF-8 ----------
function aBase64(txt) {
  const bytes = new TextEncoder().encode(txt);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function deBase64(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// ---------- API de GitHub ----------
class ErrorSync extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}
async function gh(metodo, ruta, { token = cfg?.token, cuerpo } = {}) {
  let res;
  try {
    res = await fetch(API + ruta, {
      method: metodo,
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new ErrorSync('Sin conexión', 0);
  }
  if (res.status === 401) throw new ErrorSync('El token no es válido o ha caducado.', 401);
  return res;
}

async function leerRemoto() {
  const res = await gh('GET', `/repos/${cfg.repo}/contents/${RUTA}`);
  if (res.status === 404) return { datos: null, sha: null };
  if (!res.ok) throw new ErrorSync(`GitHub respondió ${res.status} al leer.`, res.status);
  const j = await res.json();
  return { datos: JSON.parse(deBase64(j.content)), sha: j.sha, texto: deBase64(j.content) };
}

async function escribirRemoto(texto, sha) {
  const res = await gh('PUT', `/repos/${cfg.repo}/contents/${RUTA}`, {
    cuerpo: { message: `Actualizar datos (${new Date().toISOString().slice(0, 16).replace('T', ' ')})`, content: aBase64(texto), ...(sha ? { sha } : {}) },
  });
  if (res.status === 409 || res.status === 422) return false; // otro dispositivo escribió antes: reintentar
  if (!res.ok) throw new ErrorSync(`GitHub respondió ${res.status} al guardar.`, res.status);
  return true;
}

// ---------- sincronización ----------
async function ciclo() {
  for (let intento = 0; intento < 4; intento++) {
    const antes = JSON.stringify(S.data.movimientos) + S.data.modConfig;
    const remoto = await leerRemoto();
    const texto = S.fusionar(remoto.datos);
    if ((JSON.stringify(S.data.movimientos) + S.data.modConfig) !== antes) alTraerCambios?.();
    if (texto === remoto.texto) return;
    if (await escribirRemoto(texto, remoto.sha)) return;
  }
  throw new ErrorSync('Conflicto al guardar; se reintentará.', 409);
}

/** Sincroniza ya. Si hay una sincronización en marcha, se repite al terminar. */
export async function sincronizar() {
  if (!cfg) return;
  if (enCurso) { repetir = true; return enCurso; }
  fijar('sync');
  enCurso = (async () => {
    try {
      do { repetir = false; await ciclo(); } while (repetir);
      cfg.ultima = estado.ultima = new Date().toISOString();
      escribir();
      fijar('ok');
    } catch (e) {
      fijar(e.status === 0 ? 'offline' : 'error', e.message);
    } finally {
      enCurso = null;
    }
  })();
  return enCurso;
}

/** Programa una sincronización poco después de un cambio (agrupa varios cambios seguidos). */
export function programar() {
  if (!cfg) return;
  clearTimeout(temporizador);
  fijar('pendiente');
  temporizador = setTimeout(sincronizar, 1200);
}

// ---------- conexión ----------
export function leerCodigo(txt) {
  const t = String(txt || '').trim();
  if (!t.startsWith(PREFIJO_CODIGO)) return null;
  try {
    const { r, t: token } = JSON.parse(atob(t.slice(PREFIJO_CODIGO.length)));
    return r && token ? { repo: r, token } : null;
  } catch { return null; }
}
export function codigoConexion() {
  return cfg ? PREFIJO_CODIGO + btoa(JSON.stringify({ r: cfg.repo, t: cfg.token })) : '';
}

/** Comprueba repo + token y, si todo va bien, guarda la configuración y sincroniza. */
export async function conectar(repoTxt, token) {
  const repo = String(repoTxt || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '');
  token = String(token || '').trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('El repositorio debe tener la forma usuario/nombre.');
  if (!token) throw new Error('Falta el token.');
  const res = await gh('GET', `/repos/${repo}`, { token });
  if (res.status === 404) throw new Error('No encuentro ese repositorio, o el token no tiene acceso a él.');
  if (!res.ok) throw new Error(`GitHub respondió ${res.status}.`);
  const info = await res.json();
  if (!info.private) throw new Error('Ese repositorio es PÚBLICO: cualquiera vería tus datos. Usa un repositorio privado.');
  if (info.permissions && info.permissions.push === false) throw new Error('El token solo puede leer: dale permiso de escritura en "Contents".');
  cfg = { repo, token, ultima: null };
  escribir();
  await sincronizar();
  if (estado.fase === 'error' || estado.fase === 'offline') {
    const msg = estado.msg;
    desconectar();
    throw new Error(msg);
  }
}

export function desconectar() {
  cfg = null;
  escribir();
  fijar('off');
}

// Sincronizar al abrir, al volver a la app y al recuperar la conexión.
if (cfg) setTimeout(sincronizar, 0);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(); });
window.addEventListener('online', () => sincronizar());
S.onCambio(programar);
