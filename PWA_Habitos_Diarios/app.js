"use strict";
/* =========================================================
   Hábitos Diarios · app.js
   Datos en localStorage. Cada hábito:
   { id, nombre, emoji, dias:[0..6] (0 = domingo), historial:["AAAA-MM-DD"], creado:"AAAA-MM-DD",
     meta: veces al día (1 = sí/no), conteo:{ "AAAA-MM-DD": n } (solo si meta > 1), archivado: bool }
   ========================================================= */

const KEY = "habitos-diarios-v2";
const KEY_V1 = "habitos-diarios-v1";
const KEY_TEMA = "habitos-tema";
const KEY_RECORDATORIO = "habitos-recordatorio";
const KEY_IOS = "habitos-ios-visto";

const $ = id => document.getElementById(id);
const EMOJIS = ["🌱","💧","📚","🏃","🧘","🍎","🥗","💤","🦷","💊","✍️","🎸","🎨","🧹","🚶","🚴","💪","🧠","☀️","📵","🙏","💰","🐶","🌿","🗣️","💻","🎯","❤️"];
const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0];               // Lunes primero
const LETRA_DIA = ["D", "L", "M", "X", "J", "V", "S"];
const NOMBRE_DIA = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
const PRESETS = { todos: [0,1,2,3,4,5,6], semana: [1,2,3,4,5], finde: [0,6] };

let filtro = "hoy";
let deferredPrompt = null;
let ultimoBorrado = null;
let fechaRender = "";

/* ---------- Utilidades de fecha ---------- */
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hoy = () => ymd(new Date());
const diasAtras = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; };
const fromYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };

/* ---------- Almacenamiento ---------- */
// Si el navegador bloquea localStorage (vistas previas, iframes, modo privado estricto),
// la app sigue funcionando con una copia en memoria y muestra un aviso.
const memoria = {};
const almacenamientoOK = (() => {
  try { const t = "__prueba__"; localStorage.setItem(t, t); localStorage.removeItem(t); return true; } catch { return false; }
})();
function storageGet(k) {
  if (!almacenamientoOK) return k in memoria ? memoria[k] : null;
  try { return localStorage.getItem(k); } catch { return k in memoria ? memoria[k] : null; }
}
function storageSet(k, v) {
  memoria[k] = v;
  if (!almacenamientoOK) return true;
  try { localStorage.setItem(k, v); return true; }
  catch { toast("Almacenamiento lleno: los cambios se mantienen solo hasta cerrar la app."); return true; }
}
function storageRemove(k) {
  delete memoria[k];
  if (almacenamientoOK) try { localStorage.removeItem(k); } catch {}
}

function uid() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)); }

function normalizar(h) {
  return {
    id: h.id || uid(),
    nombre: String(h.nombre || "Hábito").slice(0, 65),
    emoji: h.emoji || "🌱",
    dias: Array.isArray(h.dias) && h.dias.length ? [...new Set(h.dias.map(Number).filter(n => n >= 0 && n <= 6))] : PRESETS.todos,
    historial: Array.isArray(h.historial) ? [...new Set(h.historial.filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)))].sort() : [],
    creado: /^\d{4}-\d{2}-\d{2}$/.test(h.creado) ? h.creado : hoy(),
    meta: Math.min(99, Math.max(1, parseInt(h.meta, 10) || 1)),
    conteo: Object.fromEntries(Object.entries(h.conteo && typeof h.conteo === "object" ? h.conteo : {})
      .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Number(v) > 0).map(([k, v]) => [k, Math.floor(Number(v))])),
    archivado: !!h.archivado
  };
}

// Migra los datos de la versión anterior (frecuencia en texto y un solo campo "completado").
function migrarV1() {
  const viejo = storageGet(KEY_V1);
  if (!viejo || storageGet(KEY)) return;
  try {
    const mapa = { "Diario": PRESETS.todos, "Entre semana": PRESETS.semana, "Fines de semana": PRESETS.finde };
    const nuevos = JSON.parse(viejo).map(x => normalizar({
      nombre: x.nombre, dias: mapa[x.frecuencia] || PRESETS.todos,
      historial: x.completado ? [x.completado] : [], creado: x.completado || hoy()
    }));
    if (storageSet(KEY, JSON.stringify(nuevos))) storageRemove(KEY_V1);
  } catch { /* datos dañados: se ignoran */ }
}

const read = () => { try { return (JSON.parse(storageGet(KEY) || "[]")).map(normalizar); } catch { return []; } };
const save = d => storageSet(KEY, JSON.stringify(d));

/* ---------- Cálculos ---------- */
const tocaEl = (h, fecha) => h.dias.includes(fecha.getDay());
const hecho = (h, k) => h.historial.includes(k);

function racha(h) {
  const set = new Set(h.historial);
  let n = 0;
  for (let i = 0; i < 1000; i++) {
    const d = diasAtras(i), k = ymd(d);
    if (k < h.creado && !set.has(k)) break;
    if (!tocaEl(h, d)) continue;
    if (set.has(k)) n++;
    else if (i === 0) continue;  // hoy aún se puede completar: no rompe la racha
    else break;
  }
  return n;
}

function estadisticas(h) {
  const set = new Set(h.historial), hoyK = hoy();
  let mejor = 0, actual = 0, debidos = 0, cumplidos = 0;
  const inicio = h.historial[0] && h.historial[0] < h.creado ? h.historial[0] : h.creado;
  const d = fromYmd(inicio < hoyK ? inicio : hoyK);
  for (; ymd(d) <= hoyK; d.setDate(d.getDate() + 1)) {
    const k = ymd(d);
    if (!tocaEl(h, d)) continue;
    if (set.has(k)) { actual++; mejor = Math.max(mejor, actual); }
    else if (k !== hoyK) actual = 0;
    if (k !== hoyK || set.has(k)) { debidos++; if (set.has(k)) cumplidos++; }
  }
  return { mejor, total: h.historial.length, tasa: debidos ? Math.round(cumplidos / debidos * 100) : 0 };
}

function tasaDia(data, d) {
  const k = ymd(d);
  const debidos = data.filter(h => !h.archivado && tocaEl(h, d) && k >= h.creado);
  if (!debidos.length) return null;
  return debidos.filter(h => hecho(h, k)).length / debidos.length;
}

function tasa30(data) {
  let due = 0, done = 0;
  for (let i = 0; i < 30; i++) {
    const d = diasAtras(i), k = ymd(d);
    data.forEach(h => { if (!h.archivado && tocaEl(h, d) && k >= h.creado) { due++; if (hecho(h, k)) done++; } });
  }
  return due ? Math.round(done / due * 100) : 0;
}

function textoDias(dias) {
  const s = [...dias].sort().join();
  if (s === PRESETS.todos.join()) return "Todos los días";
  if (s === PRESETS.semana.join()) return "Entre semana";
  if (s === [0, 6].join()) return "Fines de semana";
  return ORDEN_DIAS.filter(d => dias.includes(d)).map(d => LETRA_DIA[d]).join(" · ");
}

/* ---------- Render ---------- */
function render() {
  const todos = read();
  const data = todos.filter(h => !h.archivado);
  const pausados = todos.filter(h => h.archivado);
  const ahora = new Date(), k = hoy();
  fechaRender = k;

  // Resumen de hoy
  const deHoy = data.filter(h => tocaEl(h, ahora));
  const done = deHoy.filter(h => hecho(h, k)).length;
  const pct = deHoy.length ? Math.round(done / deHoy.length * 100) : 0;
  $("totalHoy").textContent = deHoy.length;
  $("completados").textContent = done;
  $("porcentaje").textContent = pct + "%";
  $("mejorRacha").textContent = data.length ? Math.max(...data.map(racha)) + " 🔥" : "0";
  $("tasa30").textContent = tasa30(data) + "%";
  const anillo = $("anillo");
  anillo.style.strokeDashoffset = String(326.73 * (1 - pct / 100));
  anillo.classList.toggle("full", pct === 100 && deHoy.length > 0);
  const fechaTxt = ahora.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
  $("fechaHoy").textContent = fechaTxt.charAt(0).toUpperCase() + fechaTxt.slice(1) +
    (deHoy.length ? (done === deHoy.length ? " · ¡Todo listo! 🎉" : ` · Te faltan ${deHoy.length - done}`) : "");

  // Lista
  let visibles = [...data, ...pausados];
  if (filtro === "hoy") visibles = deHoy;
  if (filtro === "pendientes") visibles = deHoy.filter(h => !hecho(h, k));
  const ul = $("lista");
  ul.replaceChildren(...visibles.map(h => itemHabito(h, ahora, k)));

  const vacio = $("vacio");
  vacio.hidden = visibles.length > 0;
  vacio.querySelector("p").textContent = !todos.length ? "Todavía no has creado hábitos."
    : filtro === "pendientes" ? (deHoy.length ? "¡Nada pendiente! Completaste todo por hoy. 🎉" : "Hoy no tienes hábitos programados.")
    : filtro === "hoy" ? "Hoy no tienes hábitos programados. Mira la pestaña «Todos»." : "";
  $("btnEjemplos").hidden = todos.length > 0;
  if ($("dlgDetalle").open) pintarDetalle();

  renderHeatmap(data);
  actualizarBadge(deHoy.length - done);
}

function itemHabito(h, ahora, k) {
  const li = document.createElement("li");
  const pausado = h.archivado;
  const toca = tocaEl(h, ahora) && !pausado, esHecho = hecho(h, k), r = pausado ? 0 : racha(h);
  const cuenta = h.meta > 1 ? Math.min(h.conteo[k] || 0, h.meta) : 0;
  li.className = "habit" + (esHecho ? " done" : "") + (!toca ? " off-day" : "") + (pausado ? " paused" : "");

  const check = document.createElement("button");
  check.className = "check";
  check.type = "button";
  check.textContent = h.emoji;
  check.disabled = !toca;
  check.setAttribute("aria-pressed", String(esHecho));
  const accion = h.meta > 1 ? (esHecho ? "Reiniciar contador de" : "Sumar uno a") : (esHecho ? "Desmarcar" : "Completar");
  check.setAttribute("aria-label", pausado ? `${h.nombre}: pausado` : toca ? `${accion} ${h.nombre}` : `${h.nombre}: hoy no toca`);
  check.title = pausado ? "Pausado" : toca ? accion.replace(/ (de|a)$/, "") : "Hoy no toca";
  if (h.meta > 1 && toca && !esHecho && cuenta > 0) {
    check.style.setProperty("--p", (cuenta / h.meta * 100) + "%");
    check.classList.add("partial");
  }
  check.addEventListener("click", () => alternar(h.id, k, { incrementar: true }));

  const body = document.createElement("div");
  body.className = "habit-body";
  const name = document.createElement("button");
  name.type = "button";
  name.className = "habit-name";
  name.textContent = h.nombre;
  name.title = "Ver detalle y calendario";
  name.addEventListener("click", () => abrirDetalle(h.id));
  const meta = document.createElement("div");
  meta.className = "habit-meta";
  const freq = document.createElement("span");
  freq.textContent = pausado ? "⏸️ Pausado" : textoDias(h.dias);
  meta.append(freq);
  if (h.meta > 1 && !pausado) {
    const c = document.createElement("span");
    c.className = "count";
    c.textContent = `${cuenta}/${h.meta} hoy`;
    meta.append(c);
  }
  if (r > 0) {
    const s = document.createElement("span");
    s.className = "streak";
    s.textContent = `🔥 ${r} ${r === 1 ? "día" : "días"}`;
    meta.append(s);
  }

  // Últimos 7 días (se pueden tocar para corregir días pasados)
  const week = document.createElement("div");
  week.className = "week";
  for (let i = 6; i >= 0; i--) {
    const d = diasAtras(i), dk = ymd(d), aplica = tocaEl(h, d);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "dot" + (hecho(h, dk) ? " done" : "") + (!aplica ? " na" : "") + (i === 0 ? " today" : "");
    b.textContent = LETRA_DIA[d.getDay()];
    b.disabled = !aplica;
    b.title = `${NOMBRE_DIA[d.getDay()]} ${d.getDate()}: ${!aplica ? "no toca" : hecho(h, dk) ? "hecho" : "sin hacer"}`;
    b.setAttribute("aria-label", b.title);
    if (aplica) b.addEventListener("click", () => alternar(h.id, dk));
    week.append(b);
  }
  body.append(name, meta);
  if (h.meta > 1 && toca) {
    const bar = document.createElement("div"); bar.className = "mini-bar";
    const fill = document.createElement("i"); fill.style.width = (cuenta / h.meta * 100) + "%";
    bar.append(fill); body.append(bar);
  }
  if (!pausado) body.append(week);

  const menu = document.createElement("div");
  menu.className = "menu";
  const edit = document.createElement("button");
  if (pausado) {
    edit.type = "button"; edit.textContent = "▶️"; edit.title = "Reactivar"; edit.setAttribute("aria-label", `Reactivar ${h.nombre}`);
    edit.addEventListener("click", () => pausar(h.id));
  } else {
    edit.type = "button"; edit.textContent = "✏️"; edit.title = "Editar"; edit.setAttribute("aria-label", `Editar ${h.nombre}`);
    edit.addEventListener("click", () => abrirEditar(h.id));
  }
  const del = document.createElement("button");
  del.type = "button"; del.textContent = "🗑️"; del.title = "Eliminar"; del.setAttribute("aria-label", `Eliminar ${h.nombre}`);
  del.addEventListener("click", () => eliminar(h.id));
  menu.append(edit, del);

  li.append(check, body, menu);
  return li;
}

function renderHeatmap(data) {
  const cont = $("heatmap");
  const semanas = 15;
  const inicio = new Date(); inicio.setHours(12, 0, 0, 0);
  const lunesOffset = (inicio.getDay() + 6) % 7;           // días desde el lunes
  inicio.setDate(inicio.getDate() - lunesOffset - (semanas - 1) * 7);
  const hoyK = hoy();
  const celdas = [];
  for (let i = 0; i < semanas * 7; i++) {
    const d = new Date(inicio); d.setDate(inicio.getDate() + i);
    const k = ymd(d), c = document.createElement("i");
    if (k > hoyK) { c.className = "fut"; celdas.push(c); continue; }
    const t = tasaDia(data, d);
    const nivel = t === null || t === 0 ? 0 : t < .34 ? 1 : t < .67 ? 2 : t < 1 ? 3 : 4;
    c.className = "l" + nivel;
    c.title = `${d.toLocaleDateString("es", { day: "numeric", month: "short" })}: ${t === null ? "sin hábitos" : Math.round(t * 100) + "%"}`;
    celdas.push(c);
  }
  cont.replaceChildren(...celdas);
  const sc = cont.parentElement; sc.scrollLeft = sc.scrollWidth;
}

// Número de pendientes sobre el icono de la app instalada (Chrome/Edge escritorio, Android en algunos casos).
function actualizarBadge(n) {
  if (!("setAppBadge" in navigator)) return;
  (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

/* ---------- Acciones ---------- */
const poner = (h, k) => { if (!h.historial.includes(k)) { h.historial.push(k); h.historial.sort(); } };
const quitar = (h, k) => { h.historial = h.historial.filter(x => x !== k); };

// incrementar: en hábitos con contador suma 1 (y reinicia si ya estaba completo). delta: ajuste manual (+1 / -1).
function alternar(id, k, { incrementar = false, delta = 0 } = {}) {
  const d = read(), h = d.find(x => x.id === id);
  if (!h) return;
  const antes = tasaDia(d, new Date());
  if (h.meta > 1 && (incrementar || delta)) {
    let n = h.conteo[k] || 0;
    if (delta) n = Math.max(0, Math.min(h.meta, n + delta));
    else n = n >= h.meta ? 0 : n + 1;
    if (n) h.conteo[k] = n; else delete h.conteo[k];
    if (n >= h.meta) poner(h, k); else quitar(h, k);
    if (n && (delta > 0 || incrementar)) navigator.vibrate?.(n >= h.meta ? [15, 40, 15] : 10);
    if (incrementar && n === 0) toast(`Contador de «${h.nombre}» reiniciado.`);
  } else if (hecho(h, k)) {
    quitar(h, k); delete h.conteo[k];
  } else {
    poner(h, k); if (h.meta > 1) h.conteo[k] = h.meta; navigator.vibrate?.(15);
  }
  save(d);
  render();
  const despues = tasaDia(d, new Date());
  if (k === hoy() && despues === 1 && antes !== 1) { confeti(); toast("🎉 ¡Completaste todos tus hábitos de hoy!"); }
}

function eliminar(id) {
  const d = read(), i = d.findIndex(x => x.id === id);
  if (i < 0) return;
  ultimoBorrado = { item: d[i], index: i };
  d.splice(i, 1); save(d); render();
  toast(`«${ultimoBorrado.item.nombre}» eliminado.`, "Deshacer", () => {
    const dd = read(); dd.splice(ultimoBorrado.index, 0, ultimoBorrado.item); save(dd); render(); toast("Restaurado.");
  });
}

function pausar(id) {
  const d = read(), h = d.find(x => x.id === id); if (!h) return;
  h.archivado = !h.archivado; save(d); render();
  toast(h.archivado
    ? `«${h.nombre}» en pausa: no cuenta en tus estadísticas${filtro === "todos" ? "" : " (lo verás en «Todos»)"}.`
    : `«${h.nombre}» reactivado.`);
}

function mover(id, dir) {
  const d = read(), i = d.findIndex(x => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= d.length) { toast(dir < 0 ? "Ya es el primero." : "Ya es el último."); return; }
  [d[i], d[j]] = [d[j], d[i]]; save(d); render();
  toast(dir < 0 ? "Movido arriba." : "Movido abajo.");
}

function diasSeleccionados(cont) { return [...cont.querySelectorAll("input:checked")].map(x => Number(x.value)); }
function marcarDias(cont, dias) { cont.querySelectorAll("input").forEach(x => { x.checked = dias.includes(Number(x.value)); }); }

function construirSelectores() {
  ["emoji", "editEmoji"].forEach(id => { $(id).replaceChildren(...EMOJIS.map(e => new Option(e, e))); });
  ["dias", "editDias"].forEach(id => {
    $(id).replaceChildren(...ORDEN_DIAS.map(n => {
      const l = document.createElement("label"); l.className = "day"; l.title = NOMBRE_DIA[n];
      const inp = document.createElement("input"); inp.type = "checkbox"; inp.value = n; inp.checked = true;
      inp.setAttribute("aria-label", NOMBRE_DIA[n]);
      const s = document.createElement("span"); s.textContent = LETRA_DIA[n];
      l.append(inp, s); return l;
    }));
  });
  document.querySelectorAll("[data-preset]").forEach(b => b.addEventListener("click", () => marcarDias($("dias"), PRESETS[b.dataset.preset])));
}

// Los botones no dependen del envío de formularios (algunas vistas previas lo bloquean).
function crearHabito() {
  const form = $("formHabito");
  if (!form.reportValidity()) return;
  const nombre = $("nombreHabito").value.trim();
  const dias = diasSeleccionados($("dias"));
  if (!nombre) return;
  if (!dias.length) { toast("Elige al menos un día."); return; }
  const d = read();
  if (d.some(x => x.nombre.toLowerCase() === nombre.toLowerCase())) { toast("Ya tienes un hábito con ese nombre."); return; }
  d.push(normalizar({ nombre, emoji: $("emoji").value, dias, meta: $("meta").value, historial: [], creado: hoy() }));
  save(d);
  form.reset(); marcarDias($("dias"), PRESETS.todos); $("meta").value = 1;
  if (filtro === "pendientes" && !dias.includes(new Date().getDay())) setFiltro("todos");
  render();
  toast(`«${nombre}» agregado.`);
  pedirPersistencia();
}
$("formHabito").addEventListener("submit", e => { e.preventDefault(); crearHabito(); });
$("btnAgregar").addEventListener("click", e => { e.preventDefault(); crearHabito(); });

$("btnEjemplos").addEventListener("click", () => {
  const d = read();
  [["💧", "Beber un vaso de agua", PRESETS.todos, 8], ["📚", "Leer 15 minutos", PRESETS.todos, 1], ["🚶", "Caminar 30 minutos", PRESETS.semana, 1], ["🧘", "Meditar 5 minutos", PRESETS.todos, 1]]
    .forEach(([emoji, nombre, dias, meta]) => { if (!d.some(x => x.nombre.toLowerCase() === nombre.toLowerCase())) d.push(normalizar({ emoji, nombre, dias, meta, creado: hoy() })); });
  save(d); render(); toast("Se agregaron hábitos de ejemplo.");
});

$("btnBorrar").addEventListener("click", () => {
  const d = read();
  if (!d.length) { toast("No hay hábitos que borrar."); return; }
  const copia = storageGet(KEY);
  storageRemove(KEY); render();
  toast(`Se borraron ${d.length} hábitos.`, "Deshacer", () => { storageSet(KEY, copia); render(); toast("Restaurado."); });
});

/* Editar */
let editId = null;
function abrirEditar(id) {
  const h = read().find(x => x.id === id); if (!h) return;
  editId = id;
  $("editNombre").value = h.nombre; $("editEmoji").value = h.emoji; $("editMeta").value = h.meta; marcarDias($("editDias"), h.dias);
  $("dlgEditar").showModal();
}
$("btnCancelarEdit").addEventListener("click", e => { e.preventDefault(); editId = null; $("dlgEditar").close(); });
$("formEditar").addEventListener("submit", e => { e.preventDefault(); guardarEdicion(); });
$("btnGuardarEdit").addEventListener("click", e => { e.preventDefault(); guardarEdicion(); });
function guardarEdicion() {
  if (!editId) return;
  const nombre = $("editNombre").value.trim(), dias = diasSeleccionados($("editDias"));
  if (!nombre) { $("editNombre").focus(); toast("Escribe un nombre."); return; }
  if (!dias.length) { toast("Elige al menos un día."); return; }
  $("dlgEditar").close();
  const d = read(), h = d.find(x => x.id === editId);
  if (h) {
    h.nombre = nombre; h.emoji = $("editEmoji").value; h.dias = dias;
    const meta = Math.min(99, Math.max(1, parseInt($("editMeta").value, 10) || 1));
    if (meta !== h.meta) {
      // Recalcula el estado de hoy con la nueva meta
      const k = hoy(), n = h.conteo[k] || (hecho(h, k) ? h.meta : 0);
      h.meta = meta;
      if (meta > 1) { if (n) h.conteo[k] = Math.min(n, meta); if (Math.min(n, meta) >= meta) poner(h, k); else quitar(h, k); }
    }
    save(d); render(); toast("Cambios guardados.");
  }
  editId = null;
}

/* Filtros */
function setFiltro(f) {
  filtro = f;
  document.querySelectorAll(".tab").forEach(t => t.setAttribute("aria-selected", String(t.dataset.filtro === f)));
  render();
}
document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => setFiltro(t.dataset.filtro)));

/* Exportar / importar */
$("btnExportar").addEventListener("click", () => {
  const json = JSON.stringify({ app: "habitos-diarios", version: 2, exportado: new Date().toISOString(), habitos: read() }, null, 2);
  // Copia también al portapapeles: algunos entornos (vistas previas, páginas incrustadas) bloquean las descargas.
  const copia = navigator.clipboard?.writeText(json).then(() => true, () => false) ?? Promise.resolve(false);
  const blob = new Blob([json], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `habitos-${hoy()}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  copia.then(ok => toast(ok ? "Copia exportada (archivo .json y portapapeles)." : "Copia exportada como archivo .json."));
});
$("archivoImportar").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try {
    const json = JSON.parse(await f.text());
    const lista = Array.isArray(json) ? json : json.habitos;
    if (!Array.isArray(lista)) throw new Error();
    const nuevos = lista.map(normalizar);
    const anterior = storageGet(KEY);
    save(nuevos); render();
    toast(`Se importaron ${nuevos.length} hábitos.`, anterior && anterior !== "[]" ? "Deshacer" : null, () => { storageSet(KEY, anterior); render(); toast("Restaurado."); });
  } catch { toast("El archivo no es una copia válida."); }
});

/* ---------- Ficha del hábito ---------- */
let detalleId = null, mesCal = null;
function abrirDetalle(id) {
  detalleId = id;
  const n = new Date(); mesCal = new Date(n.getFullYear(), n.getMonth(), 1, 12);
  pintarDetalle();
  if (!$("dlgDetalle").open) $("dlgDetalle").showModal();
}
function pintarDetalle() {
  const h = read().find(x => x.id === detalleId);
  if (!h) { $("dlgDetalle").close(); return; }
  const k = hoy(), est = estadisticas(h), r = h.archivado ? 0 : racha(h);
  $("detEmoji").textContent = h.emoji;
  $("detNombre").textContent = h.nombre;
  $("detDias").textContent = (h.archivado ? "⏸️ Pausado · " : "") + textoDias(h.dias) + (h.meta > 1 ? ` · ${h.meta} veces al día` : "");
  $("detRacha").textContent = r + (r ? " 🔥" : "");
  $("detMejor").textContent = est.mejor + (est.mejor === 1 ? " día" : " días");
  $("detTotal").textContent = est.total;
  $("detTasa").textContent = est.tasa + "%";
  const conContador = h.meta > 1 && !h.archivado && tocaEl(h, new Date());
  $("detContador").hidden = !conContador;
  if (conContador) $("detCuenta").textContent = `${Math.min(h.conteo[k] || 0, h.meta)}/${h.meta}`;
  $("detPausar").textContent = h.archivado ? "▶️ Reactivar" : "⏸️ Pausar";

  // Calendario mensual (lunes primero)
  const y = mesCal.getFullYear(), m = mesCal.getMonth();
  const titulo = mesCal.toLocaleDateString("es", { month: "long", year: "numeric" });
  $("calTitulo").textContent = titulo.charAt(0).toUpperCase() + titulo.slice(1);
  const ahora = new Date();
  $("calNext").disabled = y > ahora.getFullYear() || (y === ahora.getFullYear() && m >= ahora.getMonth());
  const celdas = ORDEN_DIAS.map(n => { const s = document.createElement("span"); s.className = "cal-dow"; s.textContent = LETRA_DIA[n]; return s; });
  const vacias = (new Date(y, m, 1).getDay() + 6) % 7;
  for (let i = 0; i < vacias; i++) celdas.push(document.createElement("span"));
  const diasMes = new Date(y, m + 1, 0).getDate();
  for (let dia = 1; dia <= diasMes; dia++) {
    const d = new Date(y, m, dia, 12), dk = ymd(d), aplica = tocaEl(h, d), futuro = dk > k;
    const b = document.createElement("button");
    b.type = "button"; b.textContent = dia;
    b.className = "cal-day" + (hecho(h, dk) ? " done" : "") + (!aplica ? " na" : "") + (futuro ? " fut" : "") + (dk === k ? " today" : "")
      + (h.meta > 1 && !hecho(h, dk) && h.conteo[dk] ? " partial" : "");
    b.disabled = futuro || !aplica || h.archivado;
    b.setAttribute("aria-label", `${dia}: ${futuro ? "futuro" : !aplica ? "no toca" : hecho(h, dk) ? "hecho" : "sin hacer"}`);
    if (!b.disabled) b.addEventListener("click", () => alternar(h.id, dk));
    celdas.push(b);
  }
  $("calendario").replaceChildren(...celdas);
}
$("detCerrar").addEventListener("click", () => $("dlgDetalle").close());
$("dlgDetalle").addEventListener("click", e => { if (e.target === $("dlgDetalle")) $("dlgDetalle").close(); });  // clic fuera
$("calPrev").addEventListener("click", () => { mesCal.setMonth(mesCal.getMonth() - 1); pintarDetalle(); });
$("calNext").addEventListener("click", () => { mesCal.setMonth(mesCal.getMonth() + 1); pintarDetalle(); });
$("detMas").addEventListener("click", () => alternar(detalleId, hoy(), { delta: 1 }));
$("detMenos").addEventListener("click", () => alternar(detalleId, hoy(), { delta: -1 }));
$("detEditar").addEventListener("click", () => { const id = detalleId; $("dlgDetalle").close(); abrirEditar(id); });
$("detPausar").addEventListener("click", () => pausar(detalleId));
$("detSubir").addEventListener("click", () => mover(detalleId, -1));
$("detBajar").addEventListener("click", () => mover(detalleId, 1));

/* ---------- Compartir ---------- */
$("btnCompartir").addEventListener("click", async () => {
  const data = read().filter(h => !h.archivado), ahora = new Date(), k = hoy();
  const deHoy = data.filter(h => tocaEl(h, ahora)), done = deHoy.filter(h => hecho(h, k)).length;
  const mejor = data.length ? Math.max(...data.map(racha)) : 0;
  const texto = deHoy.length
    ? `🌱 Hoy completé ${done} de ${deHoy.length} hábitos${done === deHoy.length ? " 🎉" : ""}.` + (mejor ? ` Mi mejor racha activa: ${mejor} ${mejor === 1 ? "día" : "días"} 🔥.` : "")
    : "🌱 Estoy construyendo mis hábitos diarios.";
  const url = location.origin + location.pathname;
  if (navigator.share) {
    try { await navigator.share({ title: "Hábitos Diarios", text: texto, url }); return; }
    catch (e) { if (e?.name === "AbortError") return; }   // cancelado por el usuario
  }
  try { await navigator.clipboard.writeText(`${texto} ${url}`); toast("Texto copiado. Pégalo donde quieras compartirlo."); }
  catch { toast(texto); }
});

/* ---------- Tema ---------- */
function temaActual() {
  return document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
}
function aplicarThemeColor() {
  const color = temaActual() === "light" ? "#f5f3ff" : "#0b1020";
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.setAttribute("content", color); m.removeAttribute("media"); });
}
$("btnTema").addEventListener("click", () => {
  const t = temaActual() === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = t; storageSet(KEY_TEMA, t); aplicarThemeColor();
});
if (storageGet(KEY_TEMA)) aplicarThemeColor();

/* ---------- Toast y confeti ---------- */
let toastTimer;
function toast(texto, accion, fn) {
  const t = $("toast"), btn = $("toastAction");
  $("toastText").textContent = texto;
  btn.hidden = !accion;
  btn.onclick = accion ? () => { t.hidden = true; fn(); } : null;
  btn.textContent = accion || "";
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, accion ? 6000 : 2800);
}
function confeti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = $("confeti"), colores = ["#a78bfa", "#22d3ee", "#f472b6", "#34d399", "#fbbf24"];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement("i");
    p.style.left = Math.random() * 100 + "vw";
    p.style.background = colores[i % colores.length];
    p.style.animationDelay = Math.random() * .4 + "s";
    p.style.animationDuration = 1.2 + Math.random() * 1 + "s";
    c.append(p);
  }
  setTimeout(() => c.replaceChildren(), 2600);
}

/* ---------- Conexión ---------- */
function estadoConexion() {
  const b = $("estadoConexion");
  b.textContent = navigator.onLine ? "● En línea" : "● Sin conexión (funciona igual)";
  b.classList.toggle("ok", navigator.onLine); b.classList.toggle("off", !navigator.onLine);
}
window.addEventListener("online", estadoConexion);
window.addEventListener("offline", estadoConexion);

/* ---------- Instalación ---------- */
const enStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();               // guardamos el evento para mostrar nuestro propio botón
  deferredPrompt = e;
  $("btnInstalar").hidden = false;
});
$("btnInstalar").addEventListener("click", async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  $("btnInstalar").hidden = true;
  if (outcome === "dismissed") toast("Puedes instalarla más tarde desde el menú del navegador.");
});
window.addEventListener("appinstalled", () => {
  deferredPrompt = null; $("btnInstalar").hidden = true; $("estadoInstalada").hidden = false;
  toast("📲 ¡App instalada! Ábrela desde tu pantalla de inicio.");
});
function prepararInstalacion() {
  if (enStandalone()) { $("estadoInstalada").hidden = false; return; }
  const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (esIOS && !storageGet(KEY_IOS)) $("avisoIOS").hidden = false;
}
$("cerrarIOS").addEventListener("click", () => { $("avisoIOS").hidden = true; storageSet(KEY_IOS, "1"); });

/* ---------- Service Worker y actualizaciones ---------- */
let registro = null;
function registrarSW() {
  if (!("serviceWorker" in navigator)) { $("estadoSW").textContent = "Service Worker no soportado"; return; }
  navigator.serviceWorker.register("./sw.js").then(reg => {
    registro = reg;
    $("estadoSW").textContent = "✓ Disponible sin conexión";
    $("estadoSW").classList.add("ok");
    if (reg.waiting && navigator.serviceWorker.controller) avisarActualizacion(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const nuevo = reg.installing;
      nuevo?.addEventListener("statechange", () => {
        if (nuevo.state === "installed" && navigator.serviceWorker.controller) avisarActualizacion(nuevo);
      });
    });
    // Busca actualizaciones al volver a la app
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    infoPWA();
  }).catch(() => { $("estadoSW").textContent = "Versión web (sin modo offline aquí)"; infoPWA(); });

  let recargado = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!recargado) { recargado = true; location.reload(); } });
}
function avisarActualizacion(worker) {
  toast("Hay una nueva versión disponible.", "Actualizar", () => worker.postMessage("SKIP_WAITING"));
  clearTimeout(toastTimer);  // que no desaparezca sola
}

async function infoPWA() {
  const items = [];
  const ok = (c, t) => items.push(`${c ? "✅" : "⚠️"} ${t}`);
  ok(window.isSecureContext, window.isSecureContext ? "Contexto seguro (HTTPS o localhost)" : "Se necesita HTTPS o localhost para instalar");
  ok(!!document.querySelector('link[rel="manifest"]'), "Manifest enlazado con iconos 192 y 512 px");
  ok(!!navigator.serviceWorker?.controller, navigator.serviceWorker?.controller ? "Service Worker controla la página" : "Service Worker activo tras recargar la página");
  ok(true, "Modo de visualización: " + (enStandalone() ? "app instalada" : "pestaña del navegador"));
  if (window.caches) { const k = await caches.keys(); ok(k.length > 0, "Caché: " + (k.join(", ") || "vacía")); }
  if (navigator.storage?.persisted) ok(await navigator.storage.persisted(), (await navigator.storage.persisted()) ? "Almacenamiento persistente concedido" : "Almacenamiento no persistente (el navegador podría borrarlo si falta espacio)");
  $("infoPWA").replaceChildren(...items.map(t => { const li = document.createElement("li"); li.textContent = t; return li; }));
}

function pedirPersistencia() { navigator.storage?.persist?.().then(() => infoPWA()).catch(() => {}); }

/* ---------- Recordatorio ---------- */
function leerRecordatorio() { try { return JSON.parse(storageGet(KEY_RECORDATORIO)) || { activo: false, hora: "20:00", ultimo: "" }; } catch { return { activo: false, hora: "20:00", ultimo: "" }; } }
function pintarRecordatorio() {
  const r = leerRecordatorio();
  $("horaRecordatorio").value = r.hora;
  $("btnRecordatorio").textContent = r.activo ? "Desactivar" : "Activar";
}
$("btnRecordatorio").addEventListener("click", async () => {
  const r = leerRecordatorio();
  if (r.activo) { r.activo = false; storageSet(KEY_RECORDATORIO, JSON.stringify(r)); pintarRecordatorio(); toast("Recordatorio desactivado."); return; }
  if (!("Notification" in window)) { toast("Este navegador no admite notificaciones."); return; }
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") { toast("Necesitas permitir las notificaciones."); return; }
  r.activo = true; r.hora = $("horaRecordatorio").value || "20:00";
  storageSet(KEY_RECORDATORIO, JSON.stringify(r)); pintarRecordatorio();
  toast(`Te avisaremos a las ${r.hora} si tienes pendientes.`);
});
$("horaRecordatorio").addEventListener("change", () => {
  const r = leerRecordatorio(); r.hora = $("horaRecordatorio").value; r.ultimo = ""; storageSet(KEY_RECORDATORIO, JSON.stringify(r));
});
function revisarRecordatorio() {
  const r = leerRecordatorio();
  if (!r.activo || typeof Notification === "undefined" || Notification.permission !== "granted" || r.ultimo === hoy()) return;
  const ahora = new Date(), [hh, mm] = r.hora.split(":").map(Number);
  if (ahora.getHours() * 60 + ahora.getMinutes() < hh * 60 + mm) return;
  const pend = read().filter(h => !h.archivado && tocaEl(h, ahora) && !hecho(h, hoy()));
  r.ultimo = hoy(); storageSet(KEY_RECORDATORIO, JSON.stringify(r));
  if (!pend.length) return;
  const opts = { body: pend.slice(0, 4).map(h => `${h.emoji} ${h.nombre}`).join("\n") + (pend.length > 4 ? `\n…y ${pend.length - 4} más` : ""), icon: "./icons/icon-192.png", badge: "./icons/icon-192.png", tag: "recordatorio" };
  const titulo = `Te faltan ${pend.length} ${pend.length === 1 ? "hábito" : "hábitos"} hoy`;
  (registro?.showNotification ? registro.showNotification(titulo, opts) : Promise.resolve(new Notification(titulo, opts))).catch(() => {});
}

/* ---------- Saludo, cambio de día y arranque ---------- */
function saludo() {
  const h = new Date().getHours();
  $("saludo").textContent = (h < 12 ? "¡Buenos días! " : h < 19 ? "¡Buenas tardes! " : "¡Buenas noches! ") + "Cada pequeño paso cuenta.";
}

setInterval(() => {
  if (hoy() !== fechaRender) { saludo(); render(); }  // pasó la medianoche
  revisarRecordatorio();
}, 30000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { if (hoy() !== fechaRender) render(); revisarRecordatorio(); } });

// Accesos directos del manifest: ?accion=nuevo o ?filtro=pendientes
function leerParametros() {
  const p = new URLSearchParams(location.search);
  if (["hoy", "pendientes", "todos"].includes(p.get("filtro"))) filtro = p.get("filtro");
  document.querySelectorAll(".tab").forEach(t => t.setAttribute("aria-selected", String(t.dataset.filtro === filtro)));
  if (p.get("accion") === "nuevo") setTimeout(() => { $("crear").scrollIntoView(); $("nombreHabito").focus(); }, 50);
}

migrarV1();
if (!almacenamientoOK) {
  const b = $("estadoAlmacen");
  b.hidden = false;
  b.title = "Este entorno bloquea el almacenamiento. Abre la app en su propia pestaña (o con Live Server) para que tus datos se guarden.";
}
construirSelectores();
leerParametros();
estadoConexion();
saludo();
pintarRecordatorio();
prepararInstalacion();
render();
window.addEventListener("load", registrarSW);
setTimeout(revisarRecordatorio, 2000);
