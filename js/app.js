import * as G from "./graficos.js";

const { fmtN, compacto } = G;
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...hijos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e[k] = v;
    else if (v != null) e.setAttribute(k, v);
  }
  hijos.flat().forEach((h) => h != null && e.append(h));
  return e;
};
const titulo = (s) => String(s || "").toLowerCase().replace(/(^|[\s\-(])([a-záéíóúñü])/g, (m, a, b) => a + b.toUpperCase())
  .replace(/\b(De|Del|La|Las|Los|Y|El)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase());
const nrm = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ============================================================ datos
const D = {};
const archivos = ["col", "municipios", "indicadores", "valores_municipio", "valores_etc", "etc", "nacional", "brechas"];
await Promise.all(archivos.map(async (a) => { D[a] = await (await fetch(`datos/${a}.json`)).json(); }));

const IND = {};
D.indicadores.municipio.forEach((m) => (IND[m.id] = m));
D.indicadores.etc.forEach((m) => (IND[m.id] = m));
const VAL = { municipio: D.valores_municipio, etc: D.valores_etc };
const munis = topojson.feature(D.col, D.col.objects.mpio).features;
const deps = topojson.feature(D.col, D.col.objects.dpto).features;
const MUN = {};
munis.forEach((f) => {
  const p = f.properties;
  MUN[p.c] = { cod: p.c, nombre: titulo(p.n), depto: titulo(p.dn), dep: p.d, f, ...(D.municipios[p.c] || {}) };
});
const ETC = D.etc;
const munDeEtc = {};
Object.values(MUN).forEach((m) => (munDeEtc[m.etc] ||= []).push(m.cod));
const ultimoAnio = (id) => IND[id].anios.at(-1);
const valor = (id, anio, k) => VAL[IND[id].nivel]?.[id]?.[anio]?.[k] ?? null;
const unidadCorta = (m) => (m.unidad.startsWith("%") ? "%" : m.unidad.startsWith("puntos") ? "" : "");
const fmtM = (m, v) => {
  if (v == null) return "sin dato";
  if (m.categorias) return m.categorias[String(v)] ?? String(v);
  const s = m.decimales === 0 ? (Math.abs(v) >= 1e4 ? compacto(v) : fmtN(v)) : fmtN(v, m.decimales);
  return s + (m.unidad?.startsWith("%") ? " %" : "");
};
const fmtInd = (id, v) => {
  const m = IND[id];
  if (v == null) return "sin dato";
  if (m.categorias) return m.categorias[String(v)] ?? String(v);
  const s = m.decimales === 0 ? (v >= 1e4 ? compacto(v) : fmtN(v)) : fmtN(v, m.decimales);
  return s + (m.unidad.startsWith("%") ? " %" : "");
};
const ordenados = {};
function distribucion(id, anio) {
  const k = `${id}|${anio}`;
  return (ordenados[k] ||= Object.values(VAL[IND[id].nivel][id]?.[anio] || {}).sort((a, b) => a - b));
}
const cuantil = (arr, q) => (arr.length ? d3.quantileSorted(arr, q) : null);
const percentil = (id, anio, v) => { const a = distribucion(id, anio); return a.length && v != null ? (100 * d3.bisectRight(a, v)) / a.length : null; };

// series nacionales de referencia
const NAC = D.nacional;
const s11NacA = Object.fromEntries((NAC.s11_sector || []).filter((r) => r[1] === "A" && r[2] === "total").map((r) => [r[0], r[3]]));
const menCols = NAC.men_columnas || [];
const menNac = (col) => Object.fromEntries((NAC.men || []).map((r) => [r[0], r[menCols.indexOf(col)]]));
const REF_NAC = {
  s11_promedio: s11NacA, men_cobertura_neta: menNac("cobertura_neta"), men_cobertura_neta_media: menNac("cobertura_neta_media"),
  men_desercion: menNac("desercion"), men_aprobacion: menNac("aprobacion"), men_repitencia: menNac("repitencia"),
};
const FUENTE_NAC = "Fuente: ICFES, cuadros de salida oficiales Saber 11 2025 (calendario A). Cálculos del observatorio.";

// ============================================================ estado y navegación
const estado = { vista: "mapa", nivel: "municipio", ind: "s11_promedio", anio: null, sel: null, explorar: { x: "ipm_2018", y: "s11_promedio", color: "pdet", dep: "" }, etcAnio: null,
  mundo: { ind: null, anio: null, comp: "CHL", area: "MAT", rind: null, ranio: null }, latam: { ind: null, anio: "u", pais: "COL" }, pais: { c: "chl", ind: null, anio: null, x: null } };
const VISTAS = ["mapa", "nacional", "brechas", "secretarias", "explorar", "mundo", "latam", "paises", "investigar", "datos"];
const renderizadas = {};

function leerHash() {
  const [v, q] = location.hash.slice(1).split("?");
  const p = new URLSearchParams(q || "");
  estado.vista = VISTAS.includes(v) ? v : "mapa";
  if (estado.vista === "mapa") {
    if (p.get("ind") && IND[p.get("ind")]) { estado.ind = p.get("ind"); estado.nivel = IND[estado.ind].nivel; estado.anio = null; }
    if (p.get("mun") && MUN[p.get("mun")]) {
      estado.sel = { tipo: "mun", id: p.get("mun") };
      if (estado.nivel !== "municipio") { estado.nivel = "municipio"; if (IND[estado.ind]?.nivel !== "municipio") estado.ind = "s11_promedio"; estado.anio = null; }
    }
    if (p.get("etc") && ETC[p.get("etc")]) {
      estado.sel = { tipo: "etc", id: p.get("etc") };
      if (estado.nivel !== "etc") { estado.nivel = "etc"; if (IND[estado.ind]?.nivel !== "etc") estado.ind = "etc_s11_oficial"; estado.anio = null; }
    }
  }
  if (estado.vista === "paises" && p.get("c")) estado.pais.c = p.get("c");
  if (estado.vista === "latam") { if (p.get("pais")) estado.latam.pais = p.get("pais").toUpperCase(); if (p.get("ind")) { estado.latam.ind = p.get("ind"); estado.latam.anio = "u"; } }
  if (estado.vista === "explorar") {
    if (p.get("x") && IND[p.get("x")]) estado.explorar.x = p.get("x");
    if (p.get("y") && IND[p.get("y")]) estado.explorar.y = p.get("y");
  }
}
function mostrarVista() {
  document.querySelectorAll(".vista").forEach((s) => s.classList.toggle("activa", s.id === "v-" + estado.vista));
  document.querySelectorAll("nav a").forEach((a) => a.setAttribute("aria-current", a.getAttribute("href") === "#" + estado.vista ? "page" : null));
  G.ocultarTip();
  if (estado.vista === "mapa") { if (!renderizadas.mapa) iniciarMapa(); else { sincronizarFiltros(); pintar(); renderPanel(); dibujarSel(); if (estado.sel) acercarA(codsSel()); } }
  else { RENDER[estado.vista](); renderizadas[estado.vista] = true; }
}
window.addEventListener("hashchange", () => { leerHash(); mostrarVista(); });
let tRes;
window.addEventListener("resize", () => { clearTimeout(tRes); tRes = setTimeout(() => { if (estado.vista !== "mapa") RENDER[estado.vista](); else renderPanel(); }, 200); });
$("#tema").onclick = () => {
  const h = document.documentElement, t = h.dataset.theme;
  h.dataset.theme = t === "dark" ? "light" : t === "light" ? "" : "dark";
  if (!h.dataset.theme) delete h.dataset.theme;
  if (renderizadas.mapa) pintar();
  mostrarVista();
};
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (renderizadas.mapa) pintar(); mostrarVista(); });

// ============================================================ MAPA
const svg = d3.select("#mapa"), wrap = $("#mapa-wrap");
const gRaiz = svg.append("g"), gM = gRaiz.append("g"), gD = gRaiz.append("g"), gS = gRaiz.append("g"), gIn = svg.append("g");
const continente = munis.filter((f) => f.properties.d !== "88"), sai = munis.filter((f) => f.properties.d === "88");
const proy = d3.geoMercator(), ruta = d3.geoPath(proy), proyI = d3.geoMercator(), rutaI = d3.geoPath(proyI);
let mPaths, iPaths, escala = null;

function opcionesIndicador() {
  const sel = $("#f-ind");
  sel.replaceChildren();
  const lista = D.indicadores[estado.nivel];
  const temas = [...new Set(lista.map((m) => m.tema))];
  temas.forEach((t) => {
    const og = el("optgroup", { label: t });
    lista.filter((m) => m.tema === t).forEach((m) => og.append(el("option", { value: m.id, text: m.nombre })));
    sel.append(og);
  });
  if (!IND[estado.ind] || IND[estado.ind].nivel !== estado.nivel) estado.ind = lista[0].id;
  sel.value = estado.ind;
}
function opcionesAnio() {
  const sel = $("#f-anio"), anios = IND[estado.ind].anios;
  if (!anios.includes(+estado.anio)) estado.anio = anios.at(-1);
  sel.replaceChildren(...[...anios].reverse().map((a) => el("option", { value: a, text: a })));
  sel.value = estado.anio;
  sel.disabled = anios.length < 2;
}
function sincronizarFiltros() {
  document.querySelectorAll("[data-nivel]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.nivel === estado.nivel)));
  opcionesIndicador();
  opcionesAnio();
}
function valorMapa(cod) {
  if (estado.nivel === "etc") return valor(estado.ind, estado.anio, MUN[cod].etc);
  return valor(estado.ind, estado.anio, cod);
}
function construirEscala() {
  const T = G.tokens();
  const vals = Object.values(VAL[estado.nivel][estado.ind][estado.anio] || {}).filter((v) => v != null);
  const unicos = new Set(vals).size;
  if (unicos < 8) {  // categorías u ordinales: tonos bien separados de la rampa
    const dom = [...new Set(vals)].sort((a, b) => a - b);
    const rango = dom.map((_, i) => T.seq[dom.length === 1 ? T.seq.length - 1 : Math.round((i * (T.seq.length - 1)) / (dom.length - 1))]);
    escala = { f: d3.scaleOrdinal().domain(dom).range(rango), tipo: "pocos", T }; return;
  }
  const s = d3.scaleQuantile().domain(vals).range(T.seq);
  escala = { f: s, tipo: "cuantil", T };
}
const relleno = (f) => { const v = valorMapa(f.properties.c); return v == null ? escala.T.nodata : escala.f(v); };
function pintar() { construirEscala(); mPaths.attr("fill", relleno); iPaths.attr("fill", relleno); dibujarLeyendaMapa(); }
function dibujarLeyendaMapa() {
  const L = $("#ley-mapa"), m = IND[estado.ind];
  L.replaceChildren(el("h4", { text: `${m.nombre} · ${estado.anio}` }));
  if (escala.tipo === "cuantil") {
    const cortes = escala.f.quantiles(), pasos = escala.T.seq;
    const fila = el("div", { style: "display:grid;grid-template-columns:repeat(7,1fr);gap:2px" });
    pasos.forEach((c) => fila.append(el("i", { style: `display:block;height:10px;border-radius:2px;background:${c}` })));
    const lbl = el("div", { style: "display:flex;justify-content:space-between;font-variant-numeric:tabular-nums;color:var(--text-secondary);margin-top:3px" },
      el("span", { text: fmtInd(estado.ind, d3.min(escala.f.domain())) }), el("span", { text: fmtInd(estado.ind, cortes[3]) }),
      el("span", { text: fmtInd(estado.ind, d3.max(escala.f.domain())) }));
    L.append(fila, lbl, el("div", { class: "nota", text: `Siete grupos con igual número de ${estado.nivel === "etc" ? "secretarías" : "municipios"} (${OSC()} = valor más alto).` }));
  } else {
    escala.f.domain().forEach((v) => L.append(el("div", { style: "display:flex;gap:6px;align-items:center" },
      el("i", { style: `width:12px;height:12px;border-radius:2px;background:${escala.f(v)}` }), el("span", { text: fmtInd(estado.ind, v) }))));
  }
  L.append(el("div", { style: "display:flex;gap:6px;align-items:center;margin-top:4px" }, el("i", { style: `width:12px;height:12px;border-radius:2px;background:${escala.T.nodata}` }), el("span", { class: "nota", text: "Sin dato" })));
}
function maquetar() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  svg.attr("viewBox", `0 0 ${w} ${h}`);
  proy.fitExtent([[16, 16], [w - 16, h - 16]], { type: "FeatureCollection", features: continente });
  const bw = Math.min(80, w * 0.12), bh = bw * 1.3;
  proyI.fitExtent([[18, 18], [18 + bw, 18 + bh]], { type: "FeatureCollection", features: sai });
  gIn.selectAll("*").remove();
  gIn.append("rect").attr("x", 12).attr("y", 12).attr("width", bw + 12).attr("height", bh + 22).attr("fill", "none").attr("stroke", "var(--axis)");
  gIn.append("text").attr("x", 16).attr("y", bh + 30).attr("class", "eje").text("San Andrés y Prov.");
  iPaths = gIn.selectAll("path.mpio").data(sai).join("path").attr("class", "mpio").attr("d", rutaI);
  mPaths = gM.selectAll("path").data(continente).join("path").attr("class", "mpio").attr("d", ruta);
  gD.selectAll("path").data(deps.filter((d) => d.properties.d !== "88")).join("path").attr("class", "dpto").attr("d", ruta);
  [mPaths, iPaths].forEach((p) => p.on("pointermove", alPasar).on("pointerleave", G.ocultarTip).on("click", (ev, f) => alClic(f.properties.c)));
  pintar();
  dibujarSel();
}
const zoom = d3.zoom().scaleExtent([1, 40]).on("zoom", (ev) => {
  gRaiz.attr("transform", ev.transform);
  gM.selectAll("path").style("stroke-width", 0.3 / ev.transform.k + "px");
  gD.selectAll("path").style("stroke-width", 0.7 / ev.transform.k + "px");
  gS.selectAll("path").style("stroke-width", 2.4 / ev.transform.k + "px");
});
svg.call(zoom).on("dblclick.zoom", null);
$("#zin").onclick = () => svg.transition().call(zoom.scaleBy, 1.6);
$("#zout").onclick = () => svg.transition().call(zoom.scaleBy, 1 / 1.6);
$("#zreset").onclick = () => svg.transition().call(zoom.transform, d3.zoomIdentity);
function acercarA(cods) {
  const fs = cods.map((c) => MUN[c]?.f).filter((f) => f && f.properties.d !== "88");
  if (!fs.length) return;
  const [[x0, y0], [x1, y1]] = ruta.bounds({ type: "FeatureCollection", features: fs });
  const w = wrap.clientWidth, h = wrap.clientHeight, k = Math.min(7, 0.4 / Math.max((x1 - x0) / w, (y1 - y0) / h));
  if (k < 1.3) { svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity); return; }
  svg.transition().duration(700).call(zoom.transform, d3.zoomIdentity.translate(w / 2, h / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2));
}
function codsSel() { if (!estado.sel) return []; return estado.sel.tipo === "etc" ? munDeEtc[estado.sel.id] || [] : [estado.sel.id]; }
function dibujarSel() {
  const cs = new Set(codsSel());
  const geoms = D.col.objects.mpio.geometries.filter((g) => cs.has(g.properties.c) && g.properties.d !== "88");
  gS.selectAll("path").data(geoms.length ? [topojson.merge(D.col, geoms)] : []).join("path").attr("class", "sel").attr("d", ruta);
  iPaths && iPaths.style("stroke", (f) => (cs.has(f.properties.c) ? "var(--select)" : null)).style("stroke-width", (f) => (cs.has(f.properties.c) ? "2px" : null));
}
function alPasar(ev, f) {
  const m = MUN[f.properties.c], v = valorMapa(m.cod);
  const titulo2 = estado.nivel === "etc" ? `${m.nombre} · ${ETC[m.etc]?.nombre || ""}` : `${m.nombre} (${m.depto})`;
  G.mostrarTip(ev, titulo2, [{ valor: fmtInd(estado.ind, v), nombre: `${estado.anio}` }]);
}
function alClic(cod) {
  estado.sel = estado.nivel === "etc" ? { tipo: "etc", id: MUN[cod].etc } : { tipo: "mun", id: cod };
  dibujarSel(); renderPanel(); $("#panel").scrollTop = 0;
}
function seleccionar(sel, acercar = true) {
  estado.sel = sel;
  if (sel && sel.tipo === "etc" && estado.nivel !== "etc") { estado.nivel = "etc"; sincronizarFiltros(); pintar(); }
  dibujarSel(); renderPanel(); if (acercar && sel) acercarA(codsSel()); $("#panel").scrollTop = 0;
}
function iniciarMapa() {
  renderizadas.mapa = true;
  sincronizarFiltros();
  document.querySelectorAll("[data-nivel]").forEach((b) => (b.onclick = () => {
    estado.nivel = b.dataset.nivel; estado.anio = null;
    if (estado.sel?.tipo === "mun" && estado.nivel === "etc") estado.sel = { tipo: "etc", id: MUN[estado.sel.id].etc };
    sincronizarFiltros(); pintar(); renderPanel(); dibujarSel();
  }));
  $("#f-ind").onchange = (ev) => { estado.ind = ev.target.value; estado.anio = null; opcionesAnio(); pintar(); renderPanel(); };
  $("#f-anio").onchange = (ev) => { estado.anio = +ev.target.value; pintar(); renderPanel(); };
  iniciarBusqueda();
  maquetar();
  renderPanel();
  if (estado.sel) acercarA(codsSel());
  new ResizeObserver(() => maquetar()).observe(wrap);
}
function iniciarBusqueda() {
  const q = $("#q"), sug = $("#sug");
  const idx = [...Object.entries(ETC).map(([id, e]) => ({ t: "Secretaría de " + e.nombre, s: nrm(e.nombre), k: e.tipo, go: () => seleccionar({ tipo: "etc", id }) })),
    ...Object.values(MUN).map((m) => ({ t: m.nombre, s: nrm(m.nombre), k: m.depto, go: () => { if (estado.nivel === "etc") { estado.nivel = "municipio"; sincronizarFiltros(); pintar(); } seleccionar({ tipo: "mun", id: m.cod }); } }))];
  q.oninput = () => {
    const v = nrm(q.value.trim());
    if (v.length < 2) { sug.style.display = "none"; return; }
    const hits = idx.filter((x) => x.s.startsWith(v)).concat(idx.filter((x) => !x.s.startsWith(v) && x.s.includes(v))).slice(0, 12);
    sug.replaceChildren(...(hits.length ? hits.map((h) => el("button", { role: "option", type: "button", onclick: () => { h.go(); sug.style.display = "none"; q.value = ""; } }, h.t, el("span", { text: h.k })))
      : [el("div", { class: "pad nota", text: "Sin resultados" })]));
    sug.style.display = "block";
  };
  q.onkeydown = (ev) => { if (ev.key === "Enter") sug.querySelector("button")?.click(); if (ev.key === "Escape") sug.style.display = "none"; };
  document.addEventListener("click", (ev) => { if (!ev.target.closest(".buscar")) sug.style.display = "none"; });
}

// ---------- panel lateral
const P = $("#panel");
function tilesDos(...ts) { return el("div", { class: "tiles dos" }, ...ts); }
function deltaVs(v, ref, dec = 1) { return v == null || ref == null ? {} : { delta: v - ref, deltaTexto: `${fmtN(Math.abs(v - ref), dec)} ${v >= ref ? "sobre" : "bajo"} el país` }; }
function renderPanel() {
  P.replaceChildren();
  const pad = el("div", { class: "pad" });
  P.append(pad);
  if (!estado.sel) panelIndicador(pad);
  else if (estado.sel.tipo === "mun") panelMunicipio(pad, estado.sel.id);
  else panelEtc(pad, estado.sel.id);
}
function filaClick(tablaEl, claves, fn) {
  [...tablaEl.tBodies[0].rows].forEach((r, i) => { r.classList.add("click"); r.tabIndex = 0; r.onclick = () => fn(claves[i]); r.onkeydown = (ev) => { if (ev.key === "Enter") fn(claves[i]); }; });
  return tablaEl;
}
function panelIndicador(pad) {
  const m = IND[estado.ind], dat = VAL[estado.nivel][estado.ind][estado.anio] || {};
  const arr = distribucion(estado.ind, estado.anio);
  pad.append(el("h2", { text: m.nombre }), el("p", { class: "nota", text: `${m.descripcion || ""} Unidad: ${m.unidad}.` }),
    el("div", { class: "chips" }, el("span", { class: "chip", text: m.tema }), el("span", { class: "chip", text: `${estado.anio}` }), el("span", { class: "chip", text: `${arr.length} ${estado.nivel === "etc" ? "secretarías" : "municipios"} con dato` })));
  const ref = REF_NAC[estado.ind]?.[estado.anio];
  pad.append(tilesDos(
    G.tile({ etiqueta: "Mediana", valor: fmtInd(estado.ind, cuantil(arr, 0.5)), nota: estado.nivel === "etc" ? "entre secretarías" : "entre municipios" }),
    G.tile({ etiqueta: ref != null ? "Valor nacional" : "Rango típico (10 %–90 %)", valor: ref != null ? fmtInd(estado.ind, ref) : `${fmtInd(estado.ind, cuantil(arr, 0.1))} – ${fmtInd(estado.ind, cuantil(arr, 0.9))}`, nota: ref != null ? "ponderado por estudiantes o población" : "" })));
  const nom = (k) => (estado.nivel === "etc" ? ETC[k]?.nombre : MUN[k] ? `${MUN[k].nombre} (${MUN[k].depto})` : k) || k;
  const filas = Object.entries(dat).sort((a, b) => b[1] - a[1]);
  const mostrar = (titulo2, lista) => {
    pad.append(el("h4", { class: "sec", text: titulo2 }));
    pad.append(filaClick(G.tabla([{ nombre: estado.nivel === "etc" ? "Secretaría" : "Municipio" }, { nombre: m.unidad.startsWith("%") ? "%" : "Valor", num: true }],
      lista.map(([k, v]) => [nom(k), fmtInd(estado.ind, v)])), lista.map(([k]) => k), (k) => seleccionar(estado.nivel === "etc" ? { tipo: "etc", id: k } : { tipo: "mun", id: k })));
  };
  if (estado.nivel === "etc") mostrar("Todas las secretarías", filas);
  else { mostrar("Valores más altos", filas.slice(0, 10)); mostrar("Valores más bajos", filas.slice(-10).reverse()); }
  pad.append(el("p", { class: "nota", style: "margin-top:12px", text: `Fuente: ${m.fuente}.` }));
  pad.append(el("p", { class: "nota", text: "Toque un municipio en el mapa para ver su ficha completa." }));
}
function serieMunicipio(id, cod) { const m = IND[id]; return m.anios.map((a) => ({ x: a, y: valor(id, a, cod) })); }
function minigrafico(pad, titulo2, id, clave, nombreSel) {
  const T = G.tokens(), m = IND[id];
  const ref = REF_NAC[id];
  const series = [{ nombre: nombreSel, color: T.serie[0], puntos: serieMunicipio(id, clave) }];
  if (ref) series.push({ nombre: "Colombia", color: T.deemph, puntos: m.anios.map((a) => ({ x: a, y: ref[a] ?? null })) });
  if (series[0].puntos.every((p) => p.y == null)) return;
  const F = G.figura(pad, { titulo: titulo2, subtitulo: m.unidad });
  G.lineas(F, { series, alto: 170, yFmt: (v) => fmtN(v, m.decimales) });
}
function tablaTodos(pad, clave, nivel) {
  pad.append(el("h4", { class: "sec", text: "Todos los indicadores (último año disponible)" }));
  const lista = D.indicadores[nivel];
  const t = el("table", { class: "tabla" });
  t.append(el("thead", {}, el("tr", {}, el("th", { text: "Indicador" }), el("th", { class: "num", text: "Valor" }), el("th", { text: "Percentil", title: "Posición entre todos los municipios (100 = el más alto)" }))));
  const tb = el("tbody");
  let temaPrev = "";
  lista.forEach((m) => {
    const a = m.anios.at(-1), v = valor(m.id, a, clave);
    if (v == null) return;
    if (m.tema !== temaPrev) { tb.append(el("tr", {}, el("td", { colspan: 3, class: "nota", style: "font-weight:600;padding-top:10px" , text: m.tema }))); temaPrev = m.tema; }
    const p = percentil(m.id, a, v);
    const tr = el("tr", { class: "click", tabindex: 0, title: "Ver en el mapa" },
      el("td", { text: `${m.nombre} (${a})` }), el("td", { class: "num", text: fmtInd(m.id, v) }),
      el("td", {}, el("span", { class: "pct" }, el("s", {}, el("i", { style: `width:${p}%` })), el("span", { class: "nota", text: fmtN(p) }))));
    tr.onclick = () => { estado.ind = m.id; estado.nivel = nivel; estado.anio = null; sincronizarFiltros(); pintar(); };
    tb.append(tr);
  });
  t.append(tb);
  pad.append(t);
}
function descargarCSV(nombre, filas) {
  const csv = "﻿" + filas.map((f) => f.map((v) => (v == null ? "" : /[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(",")).join("\n");
  const a = el("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: nombre });
  document.body.append(a); a.click(); a.remove();
}
function panelMunicipio(pad, cod) {
  const m = MUN[cod], e = ETC[m.etc];
  pad.append(el("button", { class: "volver", type: "button", text: "← Resumen del indicador", onclick: () => seleccionar(null, false) }));
  pad.append(el("h2", { text: m.nombre }));
  pad.append(el("div", { class: "chips" }, el("span", { class: "chip", text: m.depto }), el("span", { class: "chip", text: `DIVIPOLA ${cod}` }),
    e ? el("button", { class: "chip", type: "button", text: `Secretaría: ${e.nombre}`, onclick: () => seleccionar({ tipo: "etc", id: m.etc }) }) : null,
    m.pdet ? el("span", { class: "chip", text: `PDET · ${titulo(m.pdet)}` }) : null, m.res ? el("span", { class: "chip", text: `${m.res} resguardo${m.res > 1 ? "s" : ""}` }) : null));
  const s11 = valor("s11_promedio", 2022, cod), ise = valor("s11_ise_medio", 2022, cod);
  const cob = valor("men_cobertura_neta", 2024, cod), des = valor("men_desercion", 2024, cod);
  pad.append(tilesDos(
    G.tile({ etiqueta: "Saber 11 · 2022 (calendario A)", valor: fmtInd("s11_promedio", s11), ...deltaVs(s11, s11NacA[2022]), nota: `${fmtN(valor("s11_evaluados", 2022, cod))} evaluados` }),
    G.tile({ etiqueta: "Índice socioeconómico medio · 2022", valor: ise == null ? "sin dato" : fmtN(ise, 2), nota: "0 = media nacional de evaluados" }),
    G.tile({ etiqueta: "Cobertura neta · 2024", valor: fmtInd("men_cobertura_neta", cob), ...deltaVs(cob, REF_NAC.men_cobertura_neta[2024]) }),
    G.tile({ etiqueta: "Deserción · 2024", valor: fmtInd("men_desercion", des), ...(des != null ? { delta: des - REF_NAC.men_desercion[2024], deltaTexto: `${fmtN(Math.abs(des - REF_NAC.men_desercion[2024]), 1)} pts ${des >= REF_NAC.men_desercion[2024] ? "sobre" : "bajo"} el país`, mejorSiSube: false } : {}) }),
    G.tile({ etiqueta: "Pobreza multidimensional · 2018", valor: fmtInd("ipm_2018", valor("ipm_2018", 2018, cod)), nota: "IPM censal" }),
    G.tile({ etiqueta: "Población · 2025", valor: compacto(valor("poblacion", 2025, cod)), nota: `${fmtN(valor("pct_rural", 2025, cod), 1)} % rural` })));
  minigrafico(pad, "Saber 11: puntaje global", "s11_promedio", cod, m.nombre);
  minigrafico(pad, "Cobertura neta", "men_cobertura_neta", cod, m.nombre);
  minigrafico(pad, "Deserción intraanual", "men_desercion", cod, m.nombre);
  tablaTodos(pad, cod, "municipio");
  pad.append(el("h4", { class: "sec", text: "Descargar" }), el("button", { class: "boton", type: "button", text: "Datos del municipio (CSV)", onclick: () => {
    const filas = [["indicador", "nombre", "anio", "valor", "unidad", "fuente"]];
    D.indicadores.municipio.forEach((mi) => mi.anios.forEach((a) => { const v = valor(mi.id, a, cod); if (v != null) filas.push([mi.id, mi.nombre, a, v, mi.unidad, mi.fuente]); }));
    descargarCSV(`observatorio_${cod}.csv`, filas);
  } }));
}
function panelEtc(pad, id) {
  const e = ETC[id], cods = munDeEtc[id] || [];
  pad.append(el("button", { class: "volver", type: "button", text: "← Resumen del indicador", onclick: () => seleccionar(null, false) }));
  pad.append(el("h2", { text: `Secretaría de Educación de ${e.nombre}` }));
  pad.append(el("div", { class: "chips" }, el("span", { class: "chip", text: e.tipo }), el("span", { class: "chip", text: `${cods.length} municipio${cods.length > 1 ? "s" : ""}` }),
    e.web ? el("a", { class: "chip", href: e.web.startsWith("http") ? e.web : "https://" + e.web, target: "_blank", rel: "noopener", text: "Sitio web" }) : null));
  const s25 = valor("etc_s11_oficial", 2025, id), s19 = valor("etc_s11_oficial", 2019, id);
  const rank = Object.entries(VAL.etc.etc_s11_oficial?.[2025] || {}).sort((a, b) => b[1] - a[1]).findIndex(([k]) => k === id);
  pad.append(tilesDos(
    G.tile({ etiqueta: "Saber 11 · 2025 (oficial ICFES)", valor: fmtInd("etc_s11_oficial", s25), ...(s25 != null && s19 != null ? { delta: s25 - s19, deltaTexto: `${fmtN(Math.abs(s25 - s19), 1)} frente a 2019` } : {}), nota: rank >= 0 ? `puesto ${rank + 1} de 97` : "" }),
    G.tile({ etiqueta: "SGP por estudiante oficial · 2026", valor: e.sgp && e.matO ? `$${fmtN(e.sgp / e.matO / 1e6, 2)} M` : "—", nota: "prestación del servicio" }),
    G.tile({ etiqueta: "Matrícula 2025", valor: compacto((e.matO || 0) + (e.matN || 0)), nota: `${fmtN((100 * e.matO) / ((e.matO || 0) + (e.matN || 0)), 1)} % oficial` }),
    G.tile({ etiqueta: "Deserción · 2024", valor: fmtInd("etc_men_desercion", valor("etc_men_desercion", 2024, id)), nota: "ponderada por población 5–16" })));
  const T = G.tokens();
  const anios = IND.etc_s11_oficial.anios;
  const F = G.figura(pad, { titulo: "Saber 11: promedio oficial del ICFES", subtitulo: "calendario A, todos los sectores" });
  G.lineas(F, { alto: 180, series: [{ nombre: e.nombre, color: T.serie[0], puntos: anios.map((a) => ({ x: a, y: valor("etc_s11_oficial", a, id) })) },
    { nombre: "Colombia", color: T.deemph, puntos: anios.map((a) => ({ x: a, y: s11NacA[a] ?? null })) }] });
  if (cods.length > 1) {
    pad.append(el("h4", { class: "sec", text: `Municipios a cargo (${cods.length})` }));
    const filas = cods.map((c) => [c, valor("s11_promedio", 2022, c), valor("men_cobertura_neta", 2024, c)]).sort((a, b) => (b[1] ?? -1) - (a[1] ?? -1));
    pad.append(filaClick(G.tabla([{ nombre: "Municipio" }, { nombre: "Saber 11 2022", num: true }, { nombre: "Cob. neta 2024", num: true }],
      filas.map(([c, s, cn]) => [MUN[c].nombre, fmtN(s, 1), fmtN(cn, 1)])), filas.map((f) => f[0]), (c) => { estado.nivel = "municipio"; sincronizarFiltros(); pintar(); seleccionar({ tipo: "mun", id: c }); }));
  }
}

// ============================================================ MAPAS DE ANÁLISIS (comunes a las vistas)
const nomMun = (c) => (MUN[c] ? `${MUN[c].nombre} (${MUN[c].depto})` : c);
const irMun = (f) => { location.hash = `#mapa?mun=${f.properties.c}`; };
const irEtc = (f) => { location.hash = `#mapa?etc=${f.properties.id}`; };
const esOscuro = () => { const t = document.documentElement.dataset.theme; return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; };
const OSC = () => (esOscuro() ? "más claro" : "más oscuro");  // en modo oscuro la rampa secuencial va de oscuro (bajo) a claro (alto)
const fmtCorte = (v) => (Number.isInteger(v) ? fmtN(v) : fmtN(v, Math.abs(v) < 1 ? 2 : 1));
const conSigno = (v, f = fmtCorte) => (v > 0 ? "+" : v < 0 ? "−" : "") + f(Math.abs(v));
let _geoEtc;
function geoEtc() {  // una geometría por secretaría, uniendo sus municipios
  if (_geoEtc) return _geoEtc;
  const grupos = {};
  D.col.objects.mpio.geometries.forEach((g) => { const e = MUN[g.properties.c]?.etc; if (e) (grupos[e] ||= []).push(g); });
  return (_geoEtc = Object.entries(grupos).map(([id, gs]) => ({ type: "Feature", properties: { id, d: gs.every((g) => g.properties.d === "88") ? "88" : gs[0].properties.d }, geometry: topojson.merge(D.col, gs) })));
}
function escalaSeq(vals) { return d3.scaleQuantile().domain(vals.filter((v) => v != null && isFinite(v))).range(G.tokens().seq); }
function leyendaSeq(cont, esc, fmtV, nota, sinDato = "Sin dato") {
  const q = esc.quantiles(), dom = esc.domain();
  G.leyendaPasos(cont, { colores: esc.range(), izq: fmtV(d3.min(dom)), der: fmtV(d3.max(dom)), cortes: [null, fmtV(q[1]), null, null, fmtV(q[4]), null], sinDato });
  if (nota) cont.append(el("div", { class: "nota", text: nota }));
}
// rampa divergente de 7 clases con cortes simétricos (cuantiles 12/50/85 % del valor absoluto, a 2 cifras);
// la clase central (gris) es "cambio o diferencia pequeña". mejorBajo invierte los colores: azul = mejor.
function escalaDiv(vals, mejorBajo = false) {
  const abs = vals.map(Math.abs).sort(d3.ascending), r2 = (x) => +(+x).toPrecision(2);
  const c = [0.12, 0.5, 0.85].map((p) => r2(d3.quantileSorted(abs, p) || 0));
  if (c[0] <= 0) c[0] = r2(abs.find((v) => v > 0) || 1);
  for (let i = 1; i < 3; i++) if (c[i] <= c[i - 1]) c[i] = r2(c[i - 1] * 1.6);
  const T = G.tokens();
  return d3.scaleThreshold().domain([-c[2], -c[1], -c[0], c[0], c[1], c[2]]).range(mejorBajo ? [...T.div].reverse() : T.div);
}
function leyendaDiv(cont, esc, extremos, sinDato = "Sin dato") {
  G.leyendaPasos(cont, { colores: esc.range(), cortes: esc.domain().map((v) => conSigno(v)), extremos, sinDato });
}
function mapasMultiples(F, paneles, { features, bordes = deps, color, tip, onClick, min = 220 }) {
  F.cuerpo.replaceChildren();
  const grid = el("div", { class: "multiples", style: `--min-celda:${min}px` });
  F.cuerpo.append(grid);
  // primero todas las celdas (para que la rejilla fije su ancho final), luego los mapas
  const lienzos = paneles.map((p) => { const l = el("div"); grid.append(el("div", {}, el("div", { class: "celda-tit", text: p.titulo }), l)); return l; });
  paneles.forEach((p, i) => G.mapa(lienzos[i], { features, bordes, color: (f) => color(f, p), tip: (f) => tip(f, p), onClick, etiqueta: p.titulo }));
}
function residuos(puntos) {  // recta de mínimos cuadrados y ~ x; residuo = observado − esperado
  const mx = d3.mean(puntos, (p) => p.x), my = d3.mean(puntos, (p) => p.y);
  const b = d3.sum(puntos, (p) => (p.x - mx) * (p.y - my)) / d3.sum(puntos, (p) => (p.x - mx) ** 2), a = my - b * mx;
  return { a, b, r2: pearson(puntos) ** 2, por: Object.fromEntries(puntos.map((p) => [p.id, { ...p, esperado: a + b * p.x, res: p.y - (a + b * p.x) }])) };
}
// ---------- autocorrelación espacial local (LISA, Anselin 1995)
// Contigüidad por frontera compartida (topojson.neighbors), pesos estandarizados por fila, permutación condicional
// con semilla fija (resultados reproducibles), alfa = 0,05 sin corrección por comparaciones múltiples.
const _vec = {};
function vecinosDe(clave, topo, objeto, idDe) {  // id → ids de los polígonos con frontera común
  if (_vec[clave]) return _vec[clave];
  const gs = topo.objects[objeto].geometries, nb = topojson.neighbors(gs), V = {};
  gs.forEach((g, i) => (V[idDe(g)] = nb[i].map((j) => idDe(gs[j]))));
  return (_vec[clave] = V);
}
const vecinos = () => vecinosDe("col", D.col, "mpio", (g) => g.properties.c);
function azar(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const _lisa = {};
function lisa(clave, valores, V = vecinos(), perm = 499, alfa = 0.05) {
  if (_lisa[clave]) return _lisa[clave];
  const conDato = Object.keys(valores).filter((c) => valores[c] != null && isFinite(valores[c]));
  const xs = conDato.map((c) => valores[c]), m = d3.mean(xs), sd = Math.sqrt(d3.mean(xs, (x) => (x - m) ** 2)) || 1;
  const z = {}; conDato.forEach((c, i) => (z[c] = (xs[i] - m) / sd));
  const zArr = conDato.map((c) => z[c]), pos = Object.fromEntries(conDato.map((c, i) => [c, i]));
  const nb = {}; conDato.forEach((c) => { const v = (V[c] || []).filter((j) => z[j] != null); if (v.length) nb[c] = v; });
  const cods = Object.keys(nb), n = zArr.length;
  if (cods.length < 10) return null;
  const rnd = azar(20261129), res = {};
  let num = 0, den = 0;
  for (const c of cods) {
    const k = nb[c].length, lag = d3.mean(nb[c], (j) => z[j]), I = z[c] * lag;
    num += I; den += z[c] ** 2;
    let mayores = 0;
    const usados = new Array(k + 1);
    for (let p = 0; p < perm; p++) {
      usados[0] = pos[c]; let s = 0;
      for (let t = 1; t <= k; t++) { let r, rep; do { r = (rnd() * n) | 0; rep = false; for (let u = 0; u < t; u++) if (usados[u] === r) { rep = true; break; } } while (rep); usados[t] = r; s += zArr[r]; }
      if (z[c] * (s / k) >= I) mayores++;
    }
    const pval = (Math.min(mayores, perm - mayores) + 1) / (perm + 1);
    res[c] = { z: z[c], lag, p: pval, tipo: pval > alfa ? "ns" : z[c] > 0 ? (lag > 0 ? "AA" : "AB") : lag < 0 ? "BB" : "BA" };
  }
  const Ig = num / den, zz = zArr.slice(), permG = 199;
  let mayG = 0;
  for (let p = 0; p < permG; p++) {
    for (let i = zz.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [zz[i], zz[j]] = [zz[j], zz[i]]; }
    let s = 0, d = 0;
    for (const c of cods) { const zc = zz[pos[c]]; s += zc * d3.mean(nb[c], (j) => zz[pos[j]]); d += zc * zc; }
    if (s / d >= Ig) mayG++;
  }
  return (_lisa[clave] = { res, I: Ig, p: (mayG + 1) / (permG + 1), n: cods.length });
}
const LISA_NOMBRES = { AA: "Alto rodeado de altos", BB: "Bajo rodeado de bajos", AB: "Alto rodeado de bajos", BA: "Bajo rodeado de altos", ns: "Sin patrón significativo" };
function coloresLisa(mejor) {
  const T = G.tokens(), altoBueno = mejor !== "bajo";
  const alto = altoBueno ? [T.div[6], T.div[4]] : [T.div[0], T.div[2]], bajo = altoBueno ? [T.div[0], T.div[2]] : [T.div[6], T.div[4]];
  return { AA: alto[0], AB: alto[1], BB: bajo[0], BA: bajo[1], ns: T.div[3] };
}
// figura de LISA genérica: m = metadatos del indicador; valores = {id: v}; V = vecinos; idDe(f) y nombreDe(id)
function figuraLisaGen(cont, { m, anio, features, bordes = [], valores, V, idDe, nombreDe, unidades = "unidades", onClick, proyeccion, titulo2, ancho = "" }) {
  const L = lisa(`${m.id}|${anio}|${features.length}|${idDe(features[0] || { properties: {} })}`, valores, V);
  if (!L) return null;
  const col = coloresLisa(m.mejor), cuenta = d3.rollup(Object.values(L.res), (v) => v.length, (r) => r.tipo);
  const F = G.figura(cont, { titulo: titulo2 || `Dónde se agrupan los valores altos y bajos de «${m.nombre}» · ${anio}`,
    subtitulo: `Autocorrelación espacial local (LISA) · I de Moran global = ${fmtN(L.I, 2)} (p ${L.p < 0.01 ? "< 0,01" : "= " + fmtN(L.p, 2)}), ${fmtN(L.n)} ${unidades} · ${m.mejor ? (m.mejor === "alto" ? "azul = valores altos (mejor)" : "azul = valores bajos (mejor)") : "azul = valores altos"}`,
    fuente: `Método: vecinos = ${unidades} con frontera común; pesos estandarizados por fila; 499 permutaciones condicionales; p < 0,05 sin corregir por comparaciones múltiples (con ${fmtN(L.n)} pruebas se esperan unos ${fmtN(L.n * 0.05)} falsos positivos). Fuente del dato: ${m.fuente}.`, ancho });
  G.leyendaCategorias(F.leyenda, ["AA", "BB", "AB", "BA", "ns"].map((t) => ({ nombre: `${LISA_NOMBRES[t]} (${fmtN(cuenta.get(t) || 0)})`, color: col[t] })), "Sin dato o sin vecinos con dato");
  G.mapa(F.cuerpo, { features, bordes, proyeccion, etiqueta: F.fig.querySelector("h3").textContent,
    color: (f) => { const r = L.res[idDe(f)]; return r ? col[r.tipo] : null; },
    tip: (f) => { const c = idDe(f), r = L.res[c]; return [nombreDe(c), [{ valor: fmtM(m, valores[c]), nombre: `${anio}` }, ...(r ? [{ valor: LISA_NOMBRES[r.tipo], nombre: `p = ${fmtN(r.p, 3)}` }] : [{ valor: "sin dato o sin vecinos" }])]]; },
    onClick });
  const filas = Object.entries(L.res).filter(([, r]) => r.tipo !== "ns").sort((a, b) => a[1].tipo.localeCompare(b[1].tipo) || a[1].p - b[1].p);
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Unidad" }, { nombre: "Tipo" }, { nombre: "Valor", num: true }, { nombre: "p", num: true }],
    filas.map(([c, r]) => [nombreDe(c), LISA_NOMBRES[r.tipo], fmtM(m, valores[c]), fmtN(r.p, 3)])));
  return { F, L };
}
// versión para los municipios de Colombia
function figuraLisa(cont, { id, anio, features, bordes = deps, titulo2, ancho = "" }) {
  const valores = Object.fromEntries(features.map((f) => [f.properties.c, valor(id, anio, f.properties.c)]));
  return figuraLisaGen(cont, { m: IND[id], anio, features, bordes, valores, V: vecinos(), idDe: (f) => f.properties.c, nombreDe: nomMun, unidades: "municipios", onClick: irMun, titulo2, ancho });
}

// ============================================================ PANORAMA NACIONAL
function cabecera(cont, t, lead) { cont.replaceChildren(el("h2", { text: t }), el("p", { class: "lead", text: lead })); }
function serieDe(rows, filtro, xi, yi) { return rows.filter(filtro).map((r) => ({ x: r[xi], y: r[yi] })); }
function vistaNacional() {
  const c = $("#c-nacional"), T = G.tokens();
  cabecera(c, "Panorama nacional", "Cifras oficiales del ICFES y del Ministerio de Educación. Saber 11 se muestra para el calendario A, que concentra a más del 95 % de los evaluados.");
  const s = NAC.s11_sector.filter((r) => r[1] === "A");
  const tot = s.filter((r) => r[2] === "total");
  const ult = tot.at(-1), pen = tot.at(-2);
  const men = NAC.men || [], mU = men.at(-1), mP = men.at(-2), ix = (k) => menCols.indexOf(k);
  const pro = (NAC.pro_sector || []).filter((r) => r[1] === "0_TOTAL");
  const cab = NAC.cabecera;
  c.append(el("div", { class: "tiles" },
    G.tile({ etiqueta: `Saber 11 · ${ult[0]} (calendario A)`, valor: fmtN(ult[3], 1), delta: ult[3] - pen[3], deltaTexto: `${fmtN(Math.abs(ult[3] - pen[3]), 1)} frente a ${pen[0]}`, serie: tot.map((r) => r[3]) }),
    G.tile({ etiqueta: "Matrícula 2025", valor: compacto(cab.matricula_2025), nota: `${fmtN((100 * cab.matricula_oficial_2025) / cab.matricula_2025, 1)} % en el sector oficial` }),
    G.tile({ etiqueta: `Cobertura neta · ${mU[0]}`, valor: `${fmtN(mU[ix("cobertura_neta")], 1)} %`, delta: mU[ix("cobertura_neta")] - mP[ix("cobertura_neta")], deltaTexto: `${fmtN(Math.abs(mU[ix("cobertura_neta")] - mP[ix("cobertura_neta")]), 1)} pts frente a ${mP[0]}`, serie: men.map((r) => r[ix("cobertura_neta")]) }),
    G.tile({ etiqueta: `Deserción · ${mU[0]}`, valor: `${fmtN(mU[ix("desercion")], 2)} %`, delta: mU[ix("desercion")] - mP[ix("desercion")], deltaTexto: `${fmtN(Math.abs(mU[ix("desercion")] - mP[ix("desercion")]), 2)} pts frente a ${mP[0]}`, mejorSiSube: false, serie: men.map((r) => r[ix("desercion")]) }),
    pro.length ? G.tile({ etiqueta: `Saber Pro · ${pro.at(-1)[0]}`, valor: fmtN(pro.at(-1)[2], 1), delta: pro.at(-1)[2] - pro.at(-2)[2], deltaTexto: `${fmtN(Math.abs(pro.at(-1)[2] - pro.at(-2)[2]), 1)} frente a ${pro.at(-2)[0]}`, serie: pro.map((r) => r[2]) }) : null,
    G.tile({ etiqueta: "Sisbén IV: grupo A (pobreza extrema)", valor: `${fmtN(cab.sisben_pct_a, 1)} %`, nota: "de las personas registradas, corte 2022" })));
  const g = el("div", { class: "grid2", style: "margin-top:14px" });
  c.append(g);
  let F = G.figura(g, { titulo: "Saber 11 por sector", subtitulo: "Puntaje global promedio (0–500), calendario A", fuente: FUENTE_NAC });
  G.lineas(F, { series: [["total", "Total"], ["oficial", "Oficial"], ["no oficial", "No oficial"]].map(([k, n], i) => ({ nombre: n, color: T.serie[i], puntos: serieDe(s, (r) => r[2] === k, 0, 3) })) });
  const nse = NAC.s11_nse.filter((r) => r[1] === "A");
  const ordC = [T.ord[0], T.ord[1], T.ord[3], T.ord[4]];
  F = G.figura(g, { titulo: "Saber 11 por nivel socioeconómico (NSE del ICFES)", subtitulo: "Puntaje global promedio, calendario A · NSE 1 = más bajo", fuente: FUENTE_NAC });
  G.lineas(F, { series: [1, 2, 3, 4].map((k, i) => ({ nombre: `NSE ${k}`, color: ordC[i], puntos: serieDe(nse, (r) => r[2] === k, 0, 3) })) });
  const sz = NAC.s11_sector_zona.filter((r) => r[1] === "A");
  F = G.figura(g, { titulo: "Saber 11 por sector y zona del colegio", subtitulo: "Puntaje global promedio, calendario A", fuente: FUENTE_NAC });
  G.lineas(F, { series: [["No Oficial", "No oficial"], ["Oficial-Urbano", "Oficial urbano"], ["Oficial-Rural", "Oficial rural"]].map(([k, n], i) => ({ nombre: n, color: T.serie[i], puntos: serieDe(sz, (r) => r[2] === k, 0, 3) })) });
  const gen = NAC.s11_genero.filter((r) => r[1] === "A");
  F = G.figura(g, { titulo: "Saber 11 por género", subtitulo: "Puntaje global promedio, calendario A", fuente: FUENTE_NAC });
  G.lineas(F, { series: [["Femenino", "Mujeres"], ["Masculino", "Hombres"]].map(([k, n], i) => ({ nombre: n, color: T.serie[i], puntos: serieDe(gen, (r) => r[2] === k, 0, 3) })) });
  // pruebas: múltiplos pequeños
  const pr = NAC.s11_pruebas.filter((r) => r[1] === "A");
  const nombresP = ["Matemáticas", "Lectura crítica", "Ciencias naturales", "Sociales y ciudadanas", "Inglés"];
  const mult = G.figura(g, { titulo: "Saber 11 por prueba", subtitulo: "Puntaje promedio de cada prueba (0–100), calendario A", fuente: FUENTE_NAC, ancho: "ancho" });
  mult.cuerpo.style.display = "grid";
  mult.cuerpo.style.gridTemplateColumns = "repeat(auto-fit,minmax(200px,1fr))";
  mult.cuerpo.style.gap = "10px";
  const yDom = d3.extent(pr.flatMap((r) => r.slice(2)));
  nombresP.forEach((n, i) => {
    const caja = el("div");
    mult.cuerpo.append(caja);
    caja.append(el("div", { class: "nota", style: "font-weight:600", text: n }));
    const cuerpo = el("div"), ley = el("div"), vt = el("div");
    caja.append(cuerpo);
    G.lineas({ cuerpo, leyenda: ley, vistaTabla: vt }, { alto: 130, series: [{ nombre: n, color: T.serie[0], puntos: pr.map((r) => ({ x: r[0], y: r[2 + i] })) }] });
  });
  mult.vistaTabla.replaceChildren(G.tabla([{ nombre: "Año" }, ...nombresP.map((n) => ({ nombre: n, num: true }))], pr.map((r) => [r[0], ...r.slice(2).map((v) => fmtN(v, 1))])));
  // MEN
  F = G.figura(g, { titulo: "Cobertura neta", subtitulo: "% de la población en edad escolar matriculada en el nivel que le corresponde · media = grados 10 y 11", fuente: "Fuente: MEN (datos.gov.co nudc-7mev); promedio municipal ponderado por población de 5 a 16 años." });
  G.lineas(F, { series: [["cobertura_neta", "Total"], ["cobertura_neta_media", "Media"]].map(([k, n], i) => ({ nombre: n, color: T.serie[i], puntos: men.map((r) => ({ x: r[0], y: r[ix(k)] })) })) });
  F = G.figura(g, { titulo: "Deserción y repitencia", subtitulo: "% de los matriculados", fuente: "Fuente: MEN (datos.gov.co nudc-7mev); ponderado por población de 5 a 16 años." });
  G.lineas(F, { yFmt: (v) => fmtN(v, 1), series: [["desercion", "Deserción"], ["repitencia", "Repitencia"]].map(([k, n], i) => ({ nombre: n, color: T.serie[i], puntos: men.map((r) => ({ x: r[0], y: r[ix(k)] })) })) });
  for (const [k, n, pub] of [["pro_sector", "Saber Pro", "PUBLICO"], ["tyt_sector", "Saber TyT", "PÚBLICO"]]) {
    const rows = NAC[k] || [];
    if (!rows.length) continue;
    F = G.figura(g, { titulo: `${n} por naturaleza de la institución`, subtitulo: "Puntaje global promedio", fuente: "Fuente: ICFES, cuadros de salida 2025." });
    G.lineas(F, { series: [["0_TOTAL", "Total"], [pub, "Pública"], ["PRIVADO", "Privada"]].map(([kk, nn], i) => ({ nombre: nn, color: T.serie[i], puntos: serieDe(rows, (r) => r[1] === kk, 0, 2) })) });
  }
  // ---- mapas
  const FUENTE_MICRO = "Fuente: ICFES, microdatos Saber 11 (datos.gov.co). Cálculos del observatorio. Municipio de ubicación del colegio.";
  const aniosS = IND.s11_promedio.anios;
  const eS = escalaSeq(aniosS.flatMap((a) => Object.values(VAL.municipio.s11_promedio[a] || {})));
  F = G.figura(g, { titulo: "El mapa de Saber 11, año por año", subtitulo: `Puntaje global promedio por municipio, calendario A · la misma escala en los ${aniosS.length} mapas: un cambio de color es un cambio real · 2021 no está en los datos abiertos`, fuente: FUENTE_MICRO, ancho: "ancho" });
  leyendaSeq(F.leyenda, eS, (v) => fmtN(v), `Siete grupos con igual número de municipios-año (todos los años juntos) · ${OSC()} = puntaje más alto.`);
  mapasMultiples(F, aniosS.map((a) => ({ titulo: String(a), anio: a })), {
    features: munis, color: (f, p) => { const v = valor("s11_promedio", p.anio, f.properties.c); return v == null ? null : eS(v); },
    tip: (f, p) => [nomMun(f.properties.c), [{ valor: fmtInd("s11_promedio", valor("s11_promedio", p.anio, f.properties.c)), nombre: `Saber 11 ${p.anio}` }, { valor: fmtN(valor("s11_evaluados", p.anio, f.properties.c)), nombre: "evaluados" }]],
    onClick: irMun });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Municipio" }, ...aniosS.map((a) => ({ nombre: String(a), num: true }))],
    Object.values(MUN).sort((a, b) => a.depto.localeCompare(b.depto, "es") || a.nombre.localeCompare(b.nombre, "es")).map((m) => [nomMun(m.cod), ...aniosS.map((a) => fmtN(valor("s11_promedio", a, m.cod), 1))])));
  // cambio 2019 → último año con microdatos
  const [aI, aF] = [aniosS[0], aniosS.at(-1)], nMin = 30, camb = {};
  Object.keys(MUN).forEach((c) => {
    const a = valor("s11_promedio", aI, c), b = valor("s11_promedio", aF, c);
    if (a != null && b != null && valor("s11_evaluados", aI, c) >= nMin && valor("s11_evaluados", aF, c) >= nMin) camb[c] = b - a;
  });
  const vc = Object.values(camb), eC = escalaDiv(vc);
  F = G.figura(g, { titulo: `Cambio en Saber 11 entre ${aI} y ${aF}, por municipio`, subtitulo: `Diferencia del puntaje global promedio (puntos), calendario A · ${fmtN(vc.length)} municipios con ${nMin} o más evaluados en ambos años · ${fmtN((100 * vc.filter((v) => v > 0).length) / vc.length)} % subió`, fuente: FUENTE_MICRO });
  leyendaDiv(F.leyenda, eC, ["← bajó", "subió →"], `Sin dato o menos de ${nMin} evaluados`);
  G.mapa(F.cuerpo, { features: munis, bordes: deps, etiqueta: `Cambio en Saber 11 entre ${aI} y ${aF}`, onClick: irMun,
    color: (f) => (camb[f.properties.c] != null ? eC(camb[f.properties.c]) : null),
    tip: (f) => { const c = f.properties.c; return [nomMun(c), camb[c] != null ? [{ valor: conSigno(camb[c], (v) => fmtN(v, 1)) + " puntos", nombre: `${aI} → ${aF}` }, { valor: `${fmtN(valor("s11_promedio", aI, c), 1)} → ${fmtN(valor("s11_promedio", aF, c), 1)}`, nombre: "puntaje" }] : [{ valor: `sin dato o menos de ${nMin} evaluados` }]]; } });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Municipio" }, { nombre: String(aI), num: true }, { nombre: String(aF), num: true }, { nombre: "Cambio", num: true }],
    Object.entries(camb).sort((a, b) => b[1] - a[1]).map(([c, v]) => [nomMun(c), fmtN(valor("s11_promedio", aI, c), 1), fmtN(valor("s11_promedio", aF, c), 1), conSigno(v, (x) => fmtN(x, 1))])));
  // departamentos: mapa + barras
  const dep = NAC.s11_departamento.filter((r) => r[1] === "A");
  const ud = d3.max(dep, (r) => r[0]);
  const claveDep = (s) => nrm(s).replace(/[^a-z]/g, "").slice(0, 8);
  const codDep = Object.fromEntries(deps.map((f) => [claveDep(f.properties.dn), f.properties.d]));
  const depUlt = dep.filter((r) => r[0] === ud).sort((a, b) => b[3] - a[3]);
  const valDep = Object.fromEntries(depUlt.map((r) => [codDep[claveDep(r[2])], r[3]]));
  const eD = escalaSeq(Object.values(valDep));
  F = G.figura(g, { titulo: `Saber 11 por departamento · ${ud}`, subtitulo: `Puntaje global promedio oficial, calendario A, todos los sectores · ${OSC()} = más alto`, fuente: FUENTE_NAC });
  leyendaSeq(F.leyenda, eD, (v) => fmtN(v, 1), "Siete grupos con igual número de departamentos.");
  G.mapa(F.cuerpo, { features: deps, etiqueta: `Saber 11 por departamento ${ud}`, color: (f) => (valDep[f.properties.d] != null ? eD(valDep[f.properties.d]) : null),
    tip: (f) => [titulo(f.properties.dn), [{ valor: fmtN(valDep[f.properties.d], 1), nombre: `Saber 11 ${ud}` }]] });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Departamento" }, { nombre: "Puntaje", num: true }], depUlt.map((r) => [r[2], fmtN(r[3], 1)])));
  // cobertura neta en media: tres cortes con la misma escala
  const aniosM = [2015, 2019, IND.men_cobertura_neta_media.anios.at(-1)].filter((a) => IND.men_cobertura_neta_media.anios.includes(a));
  const eM = escalaSeq(aniosM.flatMap((a) => Object.values(VAL.municipio.men_cobertura_neta_media[a] || {})));
  F = G.figura(g, { titulo: "Cobertura neta en educación media por municipio", subtitulo: `% de jóvenes de 15 y 16 años matriculados en grados 10 y 11 · ${aniosM.join(", ")} con la misma escala`, fuente: "Fuente: MEN, estadísticas en educación por municipio (datos.gov.co nudc-7mev). Las tasas dependen de las proyecciones de población del DANE y pueden superar 100 %.", ancho: "ancho" });
  leyendaSeq(F.leyenda, eM, (v) => fmtN(v) + " %", `Siete grupos con igual número de municipios-año · ${OSC()} = mayor cobertura.`);
  mapasMultiples(F, aniosM.map((a) => ({ titulo: String(a), anio: a })), {
    features: munis, color: (f, p) => { const v = valor("men_cobertura_neta_media", p.anio, f.properties.c); return v == null ? null : eM(v); },
    tip: (f, p) => [nomMun(f.properties.c), [{ valor: fmtInd("men_cobertura_neta_media", valor("men_cobertura_neta_media", p.anio, f.properties.c)), nombre: `cobertura neta en media ${p.anio}` }]], onClick: irMun });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Municipio" }, ...aniosM.map((a) => ({ nombre: String(a), num: true }))],
    Object.values(MUN).sort((a, b) => a.depto.localeCompare(b.depto, "es") || a.nombre.localeCompare(b.nombre, "es")).map((m) => [nomMun(m.cod), ...aniosM.map((a) => fmtN(valor("men_cobertura_neta_media", a, m.cod), 1))])));
  F = G.figura(g, { titulo: `Saber 11 por departamento · ${ud} (ordenado)`, subtitulo: "Puntaje global promedio, calendario A, todos los sectores", fuente: FUENTE_NAC, ancho: "ancho" });
  G.barras(F, { datos: depUlt.map((r) => ({ nombre: r[2], valor: r[3] })), anchoEtq: 190 });
  seccionSaber359(c);
}
// Saber 3.º, 5.º y 9.º (paquete saber359.json, script 42): se agrega al final del panorama cuando está disponible
let _tokNac = 0;
const GRUPOS359 = { todos: "Todos", oficial: "Oficial", no_oficial: "No oficial", urbano: "Urbano", rural: "Rural", mujer: "Mujeres", hombre: "Hombres", nse_1: "NSE 1 (más bajo)", nse_2: "NSE 2", nse_3: "NSE 3", nse_4: "NSE 4 (más alto)" };
async function seccionSaber359(c) {
  const tok = ++_tokNac, S = await cargar("saber359.json");
  if (tok !== _tokNac || estado.vista !== "nacional" || !S?.nacional?.length) return;
  const T = G.tokens(), Q = (estado.s359 ||= {});
  const anios = [...new Set(S.nacional.map((r) => r[0]))].sort((a, b) => a - b);
  if (!anios.includes(Q.anio)) Q.anio = anios.at(-1);
  const grados = [...new Set(S.nacional.filter((r) => r[0] === Q.anio).map((r) => r[1]))];
  if (!grados.includes(Q.grado)) Q.grado = grados[0];
  const areas = [...new Set(S.nacional.filter((r) => r[0] === Q.anio && r[1] === Q.grado).map((r) => r[2]))];
  if (!areas.includes(Q.area)) Q.area = areas.includes("MAT") ? "MAT" : areas[0];
  const nomA = (a) => S.areas?.[a] || a;
  const rer = () => { const sc = $("#s359"); if (sc) sc.remove(); seccionSaber359(c); };
  const sec = el("section", { id: "s359" });
  c.append(sec);
  sec.append(el("h4", { class: "sec", text: "Saber 3.º, 5.º y 9.º (ICFES)" }),
    el("p", { class: "nota", text: "Resultados de primaria y secundaria básica. Su escala no es la de Saber 11: compare dentro del mismo grado, área y año." }),
    el("div", { class: "filtros caja" },
      el("label", {}, "Año ", (() => { const x = el("select", { onchange: (ev) => { Q.anio = +ev.target.value; rer(); } }, ...[...anios].reverse().map((a) => el("option", { value: a, text: a }))); x.value = Q.anio; return x; })()),
      el("label", {}, "Grado ", (() => { const x = el("select", { onchange: (ev) => { Q.grado = ev.target.value; rer(); } }, ...grados.map((g2) => el("option", { value: g2, text: `${g2}.º` }))); x.value = Q.grado; return x; })()),
      el("label", {}, "Área ", (() => { const x = el("select", { onchange: (ev) => { Q.area = ev.target.value; rer(); } }, ...areas.map((a) => el("option", { value: a, text: nomA(a) }))); x.value = Q.area; return x; })())));
  const g = el("div", { class: "grid2" });
  sec.append(g);
  const fuente = S.fuente || "Fuente: ICFES, Saber 3.º, 5.º y 9.º.";
  const sel = (r) => r[0] === Q.anio && r[1] === Q.grado && r[2] === Q.area;
  const niv = (S.niveles || []).filter((r) => sel(r) && r[3] === "todos").sort((a, b) => a[4] - b[4]);
  if (niv.length) {
    const F = G.figura(g, { titulo: `Niveles de desempeño · ${Q.grado}.º grado, ${nomA(Q.area).toLowerCase()} · ${Q.anio}`, subtitulo: "% de estudiantes en cada nivel (1 = más bajo)", fuente });
    G.barras(F, { datos: niv.map((r) => ({ nombre: `Nivel ${r[4]}`, valor: r[5] })), fmtV: (x) => fmtCorte(x) + " %", anchoEtq: 90 });
  }
  const grp = S.nacional.filter((r) => sel(r)).map(([, , , gr, m, ee, n]) => ({ nombre: GRUPOS359[gr] || gr, valor: m, destacado: gr === "todos", nota: `${n != null ? fmtN(n) + " estudiantes" : ""}${ee != null ? ` · error estándar ${fmtN(ee, 1)}` : ""}` }));
  if (grp.length) {
    const F = G.figura(g, { titulo: `Puntaje promedio por grupo · ${Q.grado}.º grado, ${nomA(Q.area).toLowerCase()} · ${Q.anio}`, subtitulo: "Escala de Saber 3.º, 5.º y 9.º · NSE = nivel socioeconómico del ICFES", fuente });
    G.barras(F, { datos: grp, fmtV: (x) => fmtCorte(x), anchoEtq: 130 });
  }
  if (anios.length > 1) {
    const F = G.figura(g, { titulo: `Puntaje nacional por grado · ${nomA(Q.area).toLowerCase()}`, subtitulo: "Todos los estudiantes evaluados", fuente });
    const series = [...new Set(S.nacional.filter((r) => r[2] === Q.area && r[3] === "todos").map((r) => r[1]))].slice(0, 3)
      .map((gr, i) => ({ nombre: `${gr}.º`, color: T.serie[i], puntos: S.nacional.filter((r) => r[1] === gr && r[2] === Q.area && r[3] === "todos").map((r) => ({ x: r[0], y: r[4] })).sort((a, b) => a.x - b.x) }));
    G.lineas(F, { series, xFmt: (x) => String(x), yFmt: (x) => fmtN(x) });
  }
  listaNotas(sec, "Notas de Saber 3.º, 5.º y 9.º", S.notas);
}

// ============================================================ BRECHAS
function vistaBrechas() {
  const c = $("#c-brechas"), T = G.tokens(), B = D.brechas;
  cabecera(c, "Brechas", "Cómo cambian los resultados según la situación socioeconómica del estudiante, la pobreza de su municipio, la zona y el sector del colegio. Calculado con los microdatos de Saber 11 (calendario A) y el índice socioeconómico propio del observatorio.");
  const hm = B.ise_x_ipm_2022 || [];
  const val = [1, 2, 3, 4, 5].map((qi) => [1, 2, 3, 4, 5].map((qe) => hm.find((r) => r[0] === qi && r[1] === qe)?.[2] ?? null));
  const nn = [1, 2, 3, 4, 5].map((qi) => [1, 2, 3, 4, 5].map((qe) => hm.find((r) => r[0] === qi && r[1] === qe)?.[3] ?? null));
  const a11 = val[0][0], a15 = val[0][4], a51 = val[4][0], a55 = val[4][4];
  c.append(el("div", { class: "hallazgo" }, el("strong", { text: "Hallazgo. " }),
    `Entre estudiantes del mismo quintil socioeconómico, los de los municipios más pobres obtienen menos: ${fmtN(a11 - a51, 1)} puntos menos en el quintil más bajo y ${fmtN(a15 - a55, 1)} menos en el más alto. La brecha por nivel socioeconómico es de ${fmtN(a15 - a11, 1)} puntos en los municipios menos pobres y de ${fmtN(a55 - a51, 1)} en los más pobres (Saber 11 2022, calendario A).`));
  const g = el("div", { class: "grid2" });
  c.append(g);
  let F = G.figura(g, { titulo: "Saber 11 según el nivel socioeconómico del estudiante y la pobreza del municipio", subtitulo: "Puntaje global promedio · 2022, calendario A · filas: quintil de IPM municipal; columnas: quintil del índice socioeconómico del estudiante", fuente: "Fuente: ICFES (microdatos), DANE (IPM censal 2018). Cálculos del observatorio." });
  G.mapaCalor(F, { filas: ["IPM Q1 (menos pobres)", "IPM Q2", "IPM Q3", "IPM Q4", "IPM Q5 (más pobres)"], columnas: ["ISE Q1", "Q2", "Q3", "Q4", "ISE Q5"], valores: val, n: nn, tituloFilas: "Pobreza del municipio", tituloColumnas: "Índice socioeconómico del estudiante (quintil)" });
  const pa = B.ise_por_anio || [];
  F = G.figura(g, { titulo: "Saber 11 por quintil socioeconómico del estudiante", subtitulo: "Puntaje global promedio, calendario A", fuente: "Fuente: ICFES (microdatos 2019, 2020 y 2022). Cálculos del observatorio." });
  G.lineas(F, { series: [1, 2, 3, 4, 5].map((q, i) => ({ nombre: `Quintil ${q}`, color: T.ord[i], puntos: pa.filter((r) => r[1] === q).map((r) => ({ x: r[0], y: r[2] })) })) });
  // ---- mapa: rendimiento frente a lo esperado por el nivel socioeconómico de los evaluados
  const aB = IND.s11_promedio.anios.at(-1), nMin = 30;
  const ptsB = Object.keys(MUN).map((c) => ({ id: c, x: valor("s11_ise_medio", aB, c), y: valor("s11_promedio", aB, c), n: valor("s11_evaluados", aB, c) }))
    .filter((p) => p.x != null && p.y != null && p.n >= nMin);
  const RB = residuos(ptsB), eR = escalaDiv(Object.values(RB.por).map((p) => p.res));
  const sobre = Object.values(RB.por).filter((p) => p.res > 0);
  F = G.figura(g, { titulo: "¿Rinde cada municipio lo esperado para el nivel socioeconómico de sus estudiantes?",
    subtitulo: `Saber 11 observado menos el que predice el índice socioeconómico medio de los evaluados (recta de mínimos cuadrados, R² = ${fmtN(RB.r2, 2)}) · ${aB}, calendario A · ${fmtN(ptsB.length)} municipios con ${nMin} o más evaluados`,
    fuente: "Fuente: ICFES (microdatos) e índice socioeconómico del observatorio. No es valor agregado: no hay medición previa de los mismos estudiantes." });
  leyendaDiv(F.leyenda, eR, ["← por debajo de lo esperado", "por encima →"], `Sin dato o menos de ${nMin} evaluados`);
  G.mapa(F.cuerpo, { features: munis, bordes: deps, etiqueta: "Saber 11 frente a lo esperado por nivel socioeconómico", onClick: irMun,
    color: (f) => (RB.por[f.properties.c] ? eR(RB.por[f.properties.c].res) : null),
    tip: (f) => { const p = RB.por[f.properties.c]; return [nomMun(f.properties.c), p ? [{ valor: conSigno(p.res, (v) => fmtN(v, 1)) + " puntos", nombre: "frente a lo esperado" }, { valor: fmtN(p.y, 1), nombre: "observado" }, { valor: fmtN(p.esperado, 1), nombre: `esperado con ISE medio ${fmtN(p.x, 2)}` }, { valor: fmtN(p.n), nombre: "evaluados" }] : [{ valor: `sin dato o menos de ${nMin} evaluados` }]]; } });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Municipio" }, { nombre: "Observado", num: true }, { nombre: "Esperado", num: true }, { nombre: "Diferencia", num: true }, { nombre: "Evaluados", num: true }],
    Object.values(RB.por).sort((a, b) => b.res - a.res).map((p) => [nomMun(p.id), fmtN(p.y, 1), fmtN(p.esperado, 1), conSigno(p.res, (v) => fmtN(v, 1)), fmtN(p.n)])));
  // ---- mapa: brecha socioeconómica por secretaría
  const be = B.brecha_ise_etc_2022 || [];
  const valBe = Object.fromEntries(be.map((r) => [r[0], r]));
  const eBe = escalaSeq(be.map((r) => r[1]));
  F = G.figura(g, { titulo: "Brecha socioeconómica por secretaría", subtitulo: `Puntos de diferencia entre el quintil socioeconómico más alto y el más bajo · 2022, calendario A · ${OSC()} = brecha mayor`, fuente: "Fuente: ICFES (microdatos). Cálculos del observatorio. Solo secretarías con 30 o más estudiantes en cada quintil." });
  leyendaSeq(F.leyenda, eBe, (v) => fmtN(v) + " pts", "Siete grupos con igual número de secretarías.", "Menos de 30 estudiantes en algún quintil");
  G.mapa(F.cuerpo, { features: geoEtc(), bordes: deps, etiqueta: "Brecha socioeconómica por secretaría", onClick: irEtc,
    color: (f) => (valBe[f.properties.id] ? eBe(valBe[f.properties.id][1]) : null),
    tip: (f) => { const r = valBe[f.properties.id]; return [ETC[f.properties.id]?.nombre || f.properties.id, r ? [{ valor: fmtN(r[1], 1) + " puntos", nombre: "brecha Q5 − Q1" }, { valor: `${fmtN(r[2])} y ${fmtN(r[3])}`, nombre: "estudiantes en Q1 y Q5" }] : [{ valor: "menos de 30 estudiantes en algún quintil" }]]; } });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Secretaría" }, { nombre: "Brecha (pts)", num: true }, { nombre: "Estudiantes Q1", num: true }, { nombre: "Estudiantes Q5", num: true }],
    be.map((r) => [ETC[r[0]]?.nombre || r[0], fmtN(r[1], 1), fmtN(r[2]), fmtN(r[3])])));
  F = G.figura(g, { titulo: "Brecha socioeconómica dentro de cada secretaría", subtitulo: "Diferencia de puntaje entre el quintil socioeconómico más alto y el más bajo · 2022, calendario A · solo secretarías con 30 o más estudiantes en cada quintil", fuente: "Fuente: ICFES (microdatos). Cálculos del observatorio.", ancho: "ancho" });
  G.barras(F, { datos: be.map((r) => ({ id: r[0], nombre: ETC[r[0]]?.nombre || r[0], valor: r[1], nota: `${fmtN(r[2])} y ${fmtN(r[3])} estudiantes en Q1 y Q5` })), fmtV: (v) => fmtN(v, 1) + " pts", alFila: 17, onClick: (d) => { location.hash = `#mapa?etc=${d.id}`; } });
  const rs = B.rural_sector_2022 || [];
  F = G.figura(g, { titulo: "Saber 11 por zona y sector del colegio · 2022", subtitulo: "Puntaje global promedio, calendario A", fuente: "Fuente: ICFES (microdatos). Cálculos del observatorio." });
  G.barras(F, { datos: rs.map((r) => ({ nombre: `${titulo(r[1])} · ${titulo(r[0])}`, valor: r[2], nota: `${fmtN(r[3])} estudiantes` })).sort((a, b) => b.valor - a.valor) });
  // ---- mapa: concentración de estudiantes del quintil socioeconómico más bajo
  const q1 = {};
  Object.keys(MUN).forEach((c) => { const v = valor("s11_pct_ise_q1", aB, c); if (v != null && valor("s11_evaluados", aB, c) >= nMin) q1[c] = v; });
  const eQ = escalaSeq(Object.values(q1));
  F = G.figura(g, { titulo: "Dónde se concentran los estudiantes de menor nivel socioeconómico", subtitulo: `% de evaluados del municipio que están en el 20 % de menor índice socioeconómico del país · ${aB}, calendario A · ${OSC()} = mayor concentración`, fuente: "Fuente: ICFES (microdatos) e índice socioeconómico del observatorio." });
  leyendaSeq(F.leyenda, eQ, (v) => fmtN(v) + " %", "Siete grupos con igual número de municipios.", `Sin dato o menos de ${nMin} evaluados`);
  G.mapa(F.cuerpo, { features: munis, bordes: deps, etiqueta: "Concentración de estudiantes del quintil socioeconómico más bajo", onClick: irMun,
    color: (f) => (q1[f.properties.c] != null ? eQ(q1[f.properties.c]) : null),
    tip: (f) => { const c = f.properties.c; return [nomMun(c), q1[c] != null ? [{ valor: fmtN(q1[c], 1) + " %", nombre: "en el quintil más bajo" }, { valor: fmtN(valor("s11_evaluados", aB, c)), nombre: "evaluados" }] : [{ valor: `sin dato o menos de ${nMin} evaluados` }]]; } });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Municipio" }, { nombre: "% en quintil más bajo", num: true }, { nombre: "Evaluados", num: true }],
    Object.entries(q1).sort((a, b) => b[1] - a[1]).map(([c, v]) => [nomMun(c), fmtN(v, 1), fmtN(valor("s11_evaluados", aB, c))])));
}

// ============================================================ SECRETARÍAS
function vistaSecretarias() {
  const c = $("#c-secretarias"), T = G.tokens();
  cabecera(c, "Secretarías de educación (ETC)", "Las 97 entidades territoriales certificadas administran la educación oficial. Saber 11 según las cifras oficiales del ICFES por secretaría (calendario A, todos los sectores).");
  const anios = IND.etc_s11_oficial.anios;
  estado.etcAnio ||= anios.at(-1);
  const filtros = el("div", { class: "filtros", style: "border:1px solid var(--border);border-radius:10px;margin-bottom:12px" },
    el("label", {}, "Año ", (() => { const s = el("select", { onchange: (ev) => { estado.etcAnio = +ev.target.value; vistaSecretarias(); } }, ...[...anios].reverse().map((a) => el("option", { value: a, text: a }))); s.value = estado.etcAnio; return s; })()));
  c.append(filtros);
  const g = el("div", { class: "grid2" });
  c.append(g);
  const datos = Object.entries(VAL.etc.etc_s11_oficial[estado.etcAnio] || {}).map(([id, v]) => ({ id, nombre: ETC[id]?.nombre || id, valor: v, nota: ETC[id]?.tipo })).sort((a, b) => b.valor - a.valor);
  const base = anios.includes(2019) ? 2019 : anios[0];
  const camb = Object.keys(ETC).map((id) => ({ id, nombre: ETC[id].nombre, a: valor("etc_s11_oficial", estado.etcAnio, id), b: valor("etc_s11_oficial", base, id) }))
    .filter((d) => d.a != null && d.b != null).map((d) => ({ ...d, valor: d.a - d.b })).sort((a, b) => b.valor - a.valor);
  const gE = geoEtc(), nomE = (f) => ETC[f.properties.id]?.nombre || f.properties.id;
  // ---- mapas: puntaje del año y cambio
  const vA = VAL.etc.etc_s11_oficial[estado.etcAnio] || {}, eA = escalaSeq(Object.values(vA));
  let F = G.figura(g, { titulo: `Mapa de Saber 11 por secretaría · ${estado.etcAnio}`, subtitulo: `Puntaje global promedio oficial del ICFES · ${OSC()} = más alto · toque una secretaría para abrir su ficha`, fuente: FUENTE_NAC });
  leyendaSeq(F.leyenda, eA, (v) => fmtN(v, 1), "Siete grupos con igual número de secretarías.");
  G.mapa(F.cuerpo, { features: gE, bordes: deps, etiqueta: `Saber 11 por secretaría ${estado.etcAnio}`, onClick: irEtc,
    color: (f) => (vA[f.properties.id] != null ? eA(vA[f.properties.id]) : null),
    tip: (f) => [nomE(f), [{ valor: fmtN(vA[f.properties.id], 1), nombre: `Saber 11 ${estado.etcAnio}` }, { valor: ETC[f.properties.id]?.tipo || "" }]] });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Secretaría" }, { nombre: "Puntaje", num: true }], datos.map((d) => [d.nombre, fmtN(d.valor, 1)])));
  const vCa = Object.fromEntries(camb.map((d) => [d.id, d])), eCa = escalaDiv(camb.map((d) => d.valor));
  F = G.figura(g, { titulo: `Mapa del cambio entre ${base} y ${estado.etcAnio}`, subtitulo: `Diferencia en el puntaje global promedio (puntos) · ${fmtN(camb.filter((d) => d.valor > 0).length)} de ${fmtN(camb.length)} secretarías subieron`, fuente: FUENTE_NAC });
  leyendaDiv(F.leyenda, eCa, ["← bajó", "subió →"]);
  G.mapa(F.cuerpo, { features: gE, bordes: deps, etiqueta: `Cambio en Saber 11 por secretaría entre ${base} y ${estado.etcAnio}`, onClick: irEtc,
    color: (f) => (vCa[f.properties.id] ? eCa(vCa[f.properties.id].valor) : null),
    tip: (f) => { const d = vCa[f.properties.id]; return [nomE(f), d ? [{ valor: conSigno(d.valor, (v) => fmtN(v, 1)) + " puntos", nombre: `${base} → ${estado.etcAnio}` }, { valor: `${fmtN(d.b, 1)} → ${fmtN(d.a, 1)}`, nombre: "puntaje" }] : [{ valor: "sin dato" }]]; } });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Secretaría" }, { nombre: String(base), num: true }, { nombre: String(estado.etcAnio), num: true }, { nombre: "Cambio", num: true }],
    camb.map((d) => [d.nombre, fmtN(d.b, 1), fmtN(d.a, 1), conSigno(d.valor, (v) => fmtN(v, 1))])));
  // ---- múltiplos: todos los años con la misma escala
  const eT = escalaSeq(anios.flatMap((a) => Object.values(VAL.etc.etc_s11_oficial[a] || {})));
  F = G.figura(g, { titulo: `Saber 11 por secretaría, ${anios[0]}–${anios.at(-1)}`, subtitulo: "Puntaje global promedio oficial, calendario A · la misma escala en todos los años: un cambio de color es un cambio real", fuente: FUENTE_NAC, ancho: "ancho" });
  leyendaSeq(F.leyenda, eT, (v) => fmtN(v), `Siete grupos con igual número de secretarías-año (todos los años juntos) · ${OSC()} = más alto.`);
  mapasMultiples(F, anios.map((a) => ({ titulo: String(a), anio: a })), { features: gE, min: 150, onClick: irEtc,
    color: (f, p) => { const v = valor("etc_s11_oficial", p.anio, f.properties.id); return v == null ? null : eT(v); },
    tip: (f, p) => [nomE(f), [{ valor: fmtN(valor("etc_s11_oficial", p.anio, f.properties.id), 1), nombre: `Saber 11 ${p.anio}` }]] });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Secretaría" }, ...anios.map((a) => ({ nombre: String(a), num: true }))],
    Object.keys(ETC).sort((a, b) => ETC[a].nombre.localeCompare(ETC[b].nombre, "es")).map((id) => [ETC[id].nombre, ...anios.map((a) => fmtN(valor("etc_s11_oficial", a, id), 1))])));
  // ---- barras (detalle ordenado)
  F = G.figura(g, { titulo: `Saber 11 por secretaría · ${estado.etcAnio}`, subtitulo: "Puntaje global promedio oficial del ICFES · toque una barra para verla en el mapa", fuente: FUENTE_NAC });
  G.barras(F, { datos, alFila: 17, onClick: (d) => { location.hash = `#mapa?etc=${d.id}`; } });
  F = G.figura(g, { titulo: `Cambio entre ${base} y ${estado.etcAnio}`, subtitulo: "Diferencia en el puntaje global promedio (puntos) · azul: mejora, rojo: caída", fuente: FUENTE_NAC });
  G.barras(F, { datos: camb, divergente: true, alFila: 17, fmtV: (v) => (v > 0 ? "+" : "") + fmtN(v, 1), onClick: (d) => { location.hash = `#mapa?etc=${d.id}`; } });
  const pts = Object.keys(ETC).map((id) => ({ id, nombre: ETC[id].nombre, x: valor("etc_sgp_por_estudiante", 2026, id), y: valor("etc_s11_oficial", anios.at(-1), id), grupo: ETC[id].tipo === "Departamento" ? "dep" : "mun" }))
    .filter((p) => p.x != null && p.y != null);
  F = G.figura(g, { titulo: `Recursos por estudiante y resultados`, subtitulo: `SGP 2026 por estudiante oficial (millones de pesos) frente a Saber 11 ${anios.at(-1)} · correlación r = ${fmtN(pearson(pts), 2)}`, fuente: "Fuente: MEN (SGP-105-2026, matrícula 2025), ICFES. El SGP de prestación paga sobre todo nómina: no mide el gasto total por estudiante.", ancho: "ancho" });
  G.dispersion(F, { puntos: pts, grupos: [{ id: "dep", nombre: "Secretaría departamental", color: T.serie[0] }, { id: "mun", nombre: "Municipio o distrito certificado", color: T.serie[1] }], xEt: "SGP por estudiante oficial (millones de pesos)", yEt: `Saber 11 ${anios.at(-1)}`, xFmt: (v) => fmtN(v, 1), onClick: (p) => { location.hash = `#mapa?etc=${p.id}`; } });
}

// ============================================================ EXPLORADOR
function pearson(p) {
  const mx = d3.mean(p, (d) => d.x), my = d3.mean(p, (d) => d.y);
  return d3.sum(p, (d) => (d.x - mx) * (d.y - my)) / Math.sqrt(d3.sum(p, (d) => (d.x - mx) ** 2) * d3.sum(p, (d) => (d.y - my) ** 2));
}
function spearman(p) {
  const rango = (arr) => { const o = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]); const r = []; o.forEach(([, i], k) => (r[i] = k)); return r; };
  const rx = rango(p.map((d) => d.x)), ry = rango(p.map((d) => d.y));
  return pearson(rx.map((x, i) => ({ x, y: ry[i] })));
}
function vistaExplorar() {
  const c = $("#c-explorar"), T = G.tokens(), E = estado.explorar;
  cabecera(c, "Explorador de relaciones", "Elija dos indicadores municipales y vea cómo se relacionan en los 1.122 municipios. Cada punto es un municipio, con el último año disponible de cada indicador. Una correlación no prueba causalidad: es un punto de partida para investigar.");
  const lista = D.indicadores.municipio.filter((m) => !m.categorias);
  const selInd = (val, fn) => {
    const s = el("select", { onchange: (ev) => fn(ev.target.value) });
    [...new Set(lista.map((m) => m.tema))].forEach((t) => { const og = el("optgroup", { label: t }); lista.filter((m) => m.tema === t).forEach((m) => og.append(el("option", { value: m.id, text: `${m.nombre} (${m.anios.at(-1)})` }))); s.append(og); });
    s.value = val; return s;
  };
  const depsL = [...new Map(Object.values(MUN).map((m) => [m.dep, m.depto])).entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  const selDep = el("select", { onchange: (ev) => { E.dep = ev.target.value; vistaExplorar(); } }, el("option", { value: "", text: "Todo el país" }), ...depsL.map(([d, n]) => el("option", { value: d, text: n })));
  selDep.value = E.dep;
  const selColor = el("select", { onchange: (ev) => { E.color = ev.target.value; vistaExplorar(); } }, el("option", { value: "pdet", text: "PDET frente al resto" }), el("option", { value: "rural", text: "Más de la mitad rural" }), el("option", { value: "ninguno", text: "Un solo color" }));
  selColor.value = E.color;
  const actualizarHash = () => history.replaceState(null, "", `#explorar?x=${E.x}&y=${E.y}`);
  c.append(el("div", { class: "filtros", style: "border:1px solid var(--border);border-radius:10px;margin-bottom:12px" },
    el("label", {}, "Eje vertical ", selInd(E.y, (v) => { E.y = v; actualizarHash(); vistaExplorar(); })),
    el("label", {}, "Eje horizontal ", selInd(E.x, (v) => { E.x = v; actualizarHash(); vistaExplorar(); })),
    el("label", {}, "Color ", selColor), el("label", {}, "Territorio ", selDep),
    el("button", { class: "boton", type: "button", text: "⇄ Intercambiar ejes", onclick: () => { [E.x, E.y] = [E.y, E.x]; actualizarHash(); vistaExplorar(); } })));
  const ax = ultimoAnio(E.x), ay = ultimoAnio(E.y);
  const grupoDe = (m) => E.color === "pdet" ? (m.pdet ? "si" : "no") : E.color === "rural" ? ((valor("pct_rural", 2025, m.cod) ?? 0) > 50 ? "si" : "no") : "no";
  const puntos = Object.values(MUN).filter((m) => !E.dep || m.dep === E.dep).map((m) => ({ id: m.cod, nombre: `${m.nombre} (${m.depto})`, x: valor(E.x, ax, m.cod), y: valor(E.y, ay, m.cod), grupo: grupoDe(m) }))
    .filter((p) => p.x != null && p.y != null);
  const grupos = E.color === "ninguno" ? [{ id: "no", nombre: "Municipios", color: T.serie[0] }]
    : [{ id: "no", nombre: E.color === "pdet" ? "No PDET" : "Mayoría urbana", color: T.serie[0] }, { id: "si", nombre: E.color === "pdet" ? "PDET" : "Mayoría rural", color: T.serie[1] }];
  if (puntos.length < 3) { c.append(el("p", { class: "nota", text: "No hay suficientes municipios con ambos datos." })); return; }
  const r = pearson(puntos), rs = spearman(puntos);
  c.append(el("div", { class: "tiles", style: "margin-bottom:12px" },
    G.tile({ etiqueta: "Correlación de Pearson (r)", valor: fmtN(r, 2), nota: Math.abs(r) >= 0.5 ? "relación fuerte" : Math.abs(r) >= 0.3 ? "relación moderada" : "relación débil" }),
    G.tile({ etiqueta: "Correlación de Spearman", valor: fmtN(rs, 2), nota: "por rangos, robusta a valores extremos" }),
    G.tile({ etiqueta: "Municipios", valor: fmtN(puntos.length), nota: `${IND[E.y].nombre.split(":")[0]} ${ay} · ${IND[E.x].nombre.split(":")[0]} ${ax}` })));
  const F = G.figura(c, { titulo: `${IND[E.y].nombre} (${ay}) frente a ${IND[E.x].nombre} (${ax})`, subtitulo: "Cada punto es un municipio · la línea es la recta de mínimos cuadrados · toque un punto para abrir su ficha", fuente: `Fuentes: ${IND[E.y].fuente}; ${IND[E.x].fuente}.` });
  G.dispersion(F, { puntos, grupos, xEt: `${IND[E.x].nombre} (${IND[E.x].unidad})`, yEt: `${IND[E.y].nombre} (${IND[E.y].unidad})`, xFmt: (v) => fmtN(v, IND[E.x].decimales > 1 ? 1 : IND[E.x].decimales), yFmt: (v) => fmtN(v, IND[E.y].decimales > 1 ? 1 : IND[E.y].decimales), onClick: (p) => { location.hash = `#mapa?mun=${p.id}`; } });
  // ---- mapas del par elegido
  const feats = munis.filter((f) => !E.dep || f.properties.d === E.dep), bord = deps.filter((f) => !E.dep || f.properties.d === E.dep);
  const g = el("div", { class: "grid2", style: "margin-top:14px" });
  c.append(g);
  const R = residuos(puntos), mejorY = IND[E.y].mejor, eR = escalaDiv(Object.values(R.por).map((p) => p.res), mejorY === "bajo");
  const decY = IND[E.y].decimales, fY = (v) => fmtN(v, decY > 1 ? 2 : decY || 1);
  const Fr = G.figura(g, { titulo: `Dónde «${IND[E.y].nombre}» se aparta de lo que predice «${IND[E.x].nombre}»`,
    subtitulo: `Residuo de la recta del gráfico anterior (observado − esperado, en ${IND[E.y].unidad}) · R² = ${fmtN(R.r2, 2)} · ${mejorY ? "azul = mejor de lo esperado, rojo = peor" : "azul = por encima de lo esperado, rojo = por debajo"}`,
    fuente: "Un residuo grande señala municipios que vale la pena estudiar: puede reflejar factores no medidos, errores de medición o poblaciones pequeñas." });
  leyendaDiv(Fr.leyenda, eR, ["← por debajo de lo esperado", "por encima →"], "Sin dato en alguno de los dos indicadores");
  G.mapa(Fr.cuerpo, { features: feats, bordes: bord, etiqueta: Fr.fig.querySelector("h3").textContent, onClick: irMun,
    color: (f) => (R.por[f.properties.c] ? eR(R.por[f.properties.c].res) : null),
    tip: (f) => { const p = R.por[f.properties.c]; return [nomMun(f.properties.c), p ? [{ valor: conSigno(p.res, fY), nombre: "frente a lo esperado" }, { valor: fmtInd(E.y, p.y), nombre: `observado (${ay})` }, { valor: fmtInd(E.y, p.esperado), nombre: "esperado" }, { valor: fmtInd(E.x, p.x), nombre: `${IND[E.x].nombre.split(":")[0]} (${ax})` }] : [{ valor: "sin dato" }]]; } });
  Fr.vistaTabla.replaceChildren(G.tabla([{ nombre: "Municipio" }, { nombre: "Observado", num: true }, { nombre: "Esperado", num: true }, { nombre: "Residuo", num: true }],
    Object.values(R.por).sort((a, b) => b.res - a.res).map((p) => [p.nombre, fmtInd(E.y, p.y), fmtInd(E.y, p.esperado), conSigno(p.res, fY)])));
  const lis = figuraLisa(g, { id: E.y, anio: ay, features: feats, bordes: bord });
  if (!lis) g.append(el("p", { class: "nota", text: "No hay suficientes municipios vecinos con dato para calcular la autocorrelación espacial." }));
}

// ============================================================ INVESTIGACIÓN
const PREGUNTAS = [
  { t: "¿Cuánto pesa el contexto del municipio, además del hogar?", por: "Separar el efecto del nivel socioeconómico del estudiante del de la pobreza territorial orienta la focalización.", datos: "Microdatos Saber 11 con ISE (saber11, saber11_ise), IPM y NBI municipales (ctx_ipm_2018, ctx_nbi_2018).", metodo: "Modelos multinivel (estudiante dentro de colegio dentro de municipio); descomposición de varianza; efectos de composición del colegio.", cautela: "El ISE solo usa variables del hogar comunes a todos los años; el IPM es de 2018.", link: "#brechas" },
  { t: "¿Qué colegios rinden más de lo esperado para su población?", por: "Identificar 'colegios que superan las expectativas' permite estudiar prácticas replicables.", datos: "Saber 11 por colegio (código DANE), ISE medio del colegio, clasificación de planteles 2021–2025, directorio MEN.", metodo: "Residuos de un modelo puntaje ~ ISE individual + ISE medio del colegio + zona; estabilidad entre años.", cautela: "Sin medición previa (Saber 9) no es valor agregado estricto; con DataIcfes se puede cruzar Saber 9 × 11 de 2017.", link: "#explorar?x=s11_ise_medio&y=s11_promedio" },
  { t: "¿Se recuperaron los aprendizajes después de la pandemia?", por: "2020–2021 alteraron la escolaridad; la recuperación puede ser desigual.", datos: "Saber 11 calendario A 2019, 2020, 2022 (microdatos) y series oficiales por secretaría 2016–2025; acceso a internet y computador del hogar.", metodo: "Diferencias en diferencias por acceso a internet, zona y sector; event study con las series por ETC.", cautela: "Falta 2021-A en datos abiertos (está en DataIcfes); cambios en la población evaluada.", link: "#secretarias" },
  { t: "¿Los municipios PDET cierran la brecha?", por: "Los PDET concentran inversión desde 2017; su efecto educativo es una pregunta de política pública.", datos: "Panel municipio-año (v_panel_municipio_anio), lista PDET, series MEN 2011–2024 de cobertura y deserción.", metodo: "Diferencias en diferencias con municipios de control emparejados (IPM, ruralidad, población); controles sintéticos.", cautela: "Asignación PDET no aleatoria (conflicto, pobreza); usar tendencias previas.", link: "#explorar?x=ipm_2018&y=men_desercion" },
  { t: "¿Más recursos por estudiante se traducen en mejores resultados?", por: "Eficiencia del gasto del SGP entre secretarías.", datos: "SGP por ETC, matrícula oficial, Saber 11 oficial por ETC 2016–2025, FUT/CHIP (pendiente de cargar).", metodo: "Fronteras de eficiencia (DEA/SFA) controlando por pobreza y ruralidad; panel con SGP histórico.", cautela: "El SGP de prestación paga nómina; la fórmula asigna más a zonas dispersas: causalidad inversa.", link: "#secretarias" },
  { t: "¿Dónde la deserción y la baja cobertura en media frenan la trayectoria?", por: "Saber 11 solo observa a quienes llegan a grado 11: la cobertura en media condiciona la comparación.", datos: "Estadísticas MEN 2011–2024 (cobertura neta media, deserción, repitencia) y Saber 11 por municipio.", metodo: "Corregir resultados por selección (Heckman o límites de Lee) usando la cobertura en media; trayectorias con DANE EDUC por sede.", cautela: "Las tasas del MEN dependen de proyecciones de población del DANE.", link: "#explorar?x=men_cobertura_neta_media&y=s11_promedio" },
  { t: "¿Las transferencias condicionadas se asocian con permanencia?", por: "Familias en Acción condiciona a asistencia escolar.", datos: "Beneficiarios de Familias en Acción por municipio, deserción y cobertura MEN, Sisbén IV.", metodo: "Variación en intensidad del programa entre municipios y en el tiempo; regresión discontinua con el puntaje Sisbén si se obtienen microdatos.", cautela: "La foto de beneficiarios publicada no tiene serie histórica; alta correlación con pobreza.", link: "#explorar?x=familias_accion_x1000&y=men_desercion" },
  { t: "¿Qué tanto explica la ruralidad la brecha, una vez se controla la pobreza?", por: "Oficial rural obtiene sistemáticamente menos que oficial urbano.", datos: "Microdatos por zona del colegio, % rural municipal, privaciones del IPM (analfabetismo, rezago escolar).", metodo: "Modelos con efectos fijos de municipio para comparar sedes urbanas y rurales del mismo municipio.", cautela: "Zona del colegio ≠ zona de residencia del estudiante.", link: "#nacional" },
];
function vistaInvestigar() {
  const c = $("#c-investigar");
  cabecera(c, "Preguntas de investigación", "Líneas que los datos ya integrados permiten abrir, con el método sugerido y sus cautelas. Cada tarjeta enlaza a la vista del observatorio donde empezar a explorar.");
  const pts = Object.values(MUN).map((m) => ({ x: valor("ipm_2018", 2018, m.cod), y: valor("s11_promedio", 2022, m.cod) })).filter((p) => p.x != null && p.y != null);
  const pc = Object.values(MUN).map((m) => ({ x: valor("men_cobertura_neta_media", 2022, m.cod), y: valor("s11_promedio", 2022, m.cod) })).filter((p) => p.x != null && p.y != null);
  c.append(el("h4", { class: "sec", text: "Primeros hallazgos con los datos integrados" }),
    el("div", { class: "hallazgo", text: `La pobreza multidimensional del municipio se asocia con el puntaje promedio de Saber 11 (r = ${fmtN(pearson(pts), 2)}, ${fmtN(pts.length)} municipios, 2022 calendario A).` }),
    el("div", { class: "hallazgo", text: `Los municipios con mayor cobertura neta en media también tienen mejores resultados (r = ${fmtN(pearson(pc), 2)}). Si la selección dominara, los municipios con baja cobertura, donde solo llegan a grado 11 los estudiantes con más ventajas, tendrían promedios más altos; ocurre lo contrario. Aun así, la selección debe modelarse antes de comparar municipios.` }),
    el("div", { class: "hallazgo", text: "El índice socioeconómico construido con las variables del hogar coincide con el INSE oficial del ICFES (correlación 0,93), y permite comparar 2019, 2020 y 2022 con la misma escala." }));
  // ---- mapa: agrupaciones espaciales de Saber 11
  const aS = IND.s11_promedio.anios.at(-1);
  c.append(el("h4", { class: "sec", text: "La geografía de los resultados" }));
  const g = el("div", { class: "grid2" });
  c.append(g);
  const lis = figuraLisa(g, { id: "s11_promedio", anio: aS, features: munis, titulo2: `Dónde se agrupan los municipios de alto y bajo puntaje en Saber 11 · ${aS}` });
  if (lis) {
    const { L } = lis, porDep = {};
    Object.entries(L.res).forEach(([cod, r]) => { const d = MUN[cod].depto; (porDep[d] ||= { BB: 0, AA: 0, n: 0 }).n++; if (r.tipo === "BB" || r.tipo === "AA") porDep[d][r.tipo]++; });
    const filas = Object.entries(porDep).filter(([, v]) => v.BB > 0).map(([d, v]) => ({ nombre: d, valor: (100 * v.BB) / v.n, nota: `${v.BB} de ${v.n} municipios con dato` })).sort((a, b) => b.valor - a.valor);
    const nBB = d3.sum(Object.values(porDep), (v) => v.BB), nAA = d3.sum(Object.values(porDep), (v) => v.AA);
    const F = G.figura(g, { titulo: "Departamentos con agrupaciones de bajo puntaje", subtitulo: `% de los municipios del departamento clasificados como "bajo rodeado de bajos" · ${aS}, calendario A`, fuente: "Cálculo sobre el mapa de agrupaciones (LISA) de la izquierda." });
    G.barras(F, { datos: filas, fmtV: (v) => fmtN(v) + " %", alFila: 19 });
    c.insertBefore(el("div", { class: "hallazgo", text: `Los resultados no se distribuyen al azar en el territorio: el I de Moran global del puntaje municipal de Saber 11 es ${fmtN(L.I, 2)}. Hay ${fmtN(nBB)} municipios en agrupaciones de bajo puntaje (la mayor proporción, en ${filas.slice(0, 3).map((f) => f.nombre).join(", ")}) y ${fmtN(nAA)} en agrupaciones de alto puntaje. Esto obliga a usar modelos espaciales (o errores estándar robustos a la dependencia espacial) en cualquier regresión municipal.` }), g);
  }
  c.append(el("h4", { class: "sec", text: "Líneas de investigación" }));
  const tj = el("div", { class: "tarjetas" });
  PREGUNTAS.forEach((p) => tj.append(el("article", { class: "tarjeta" }, el("h3", { text: p.t }), el("p", { class: "nota", text: p.por }),
    el("dl", {}, el("dt", { text: "Datos" }), el("dd", { text: p.datos }), el("dt", { text: "Método" }), el("dd", { text: p.metodo }), el("dt", { text: "Cautela" }), el("dd", { text: p.cautela })),
    el("p", {}, el("a", { class: "boton", href: p.link, text: "Explorar →" })))));
  c.append(tj);
}

// ============================================================ MUNDO Y OTROS PAÍSES (capa internacional; docs/paises/CONTRATO.md)
const _json = {};
const cargar = (ruta) => (_json[ruta] ||= fetch(`datos/${ruta}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
const PAISES_ESPEJO = [["arg", "Argentina"], ["bra", "Brasil"], ["chl", "Chile"], ["mex", "México"], ["per", "Perú"], ["pry", "Paraguay"], ["dom", "República Dominicana"], ["fra", "Francia"], ["usa", "Estados Unidos"]];
const METRICAS = {
  brecha_ses_de: ["Brecha socioeconómica", "Diferencia de puntaje entre el quintil socioeconómico más alto y el más bajo, en desviaciones estándar", (v) => fmtN(v, 2) + " DE"],
  r_pobreza_puntaje: ["Pobreza territorial y resultados", "Correlación, entre unidades territoriales, de la pobreza con el puntaje medio", (v) => fmtN(v, 2)],
  pct_varianza_entre_unidades: ["Desigualdad entre territorios", "% de la varianza individual del puntaje que está entre unidades territoriales", (v) => fmtN(v, 1) + " %"],
};
const AREAS = { MAT: "Matemáticas", LEC: "Lectura", CIE: "Ciencias" };
function selectorIndicadores(lista, val, fn) {
  const s = el("select", { onchange: (ev) => fn(ev.target.value) });
  [...new Set(lista.map((m) => m.tema))].forEach((t) => { const og = el("optgroup", { label: t }); lista.filter((m) => m.tema === t).forEach((m) => og.append(el("option", { value: m.id, text: m.nombre }))); s.append(og); });
  s.value = val; return s;
}
function selectorAnios(anios, val, fn) {
  const s = el("select", { onchange: (ev) => fn(+ev.target.value) }, ...[...anios].reverse().map((a) => el("option", { value: a, text: a })));
  s.value = val; s.disabled = anios.length < 2; return s;
}
// mapa coroplético genérico: valores {id: v}, nombres {id: nombre}
function figuraCoropleta(cont, { titulo, subtitulo, fuente, ancho = "", features, bordes = [], idDe, nombres, valores, m, unidades = "unidades", proyeccion, onClick, altoMax, sinDato = "Sin dato" }) {
  const F = G.figura(cont, { titulo, subtitulo, fuente, ancho });
  const T = G.tokens(), vals = Object.values(valores).filter((v) => v != null && isFinite(v));
  const unicos = [...new Set(vals)].sort((a, b) => a - b);
  let colorDe;
  if (m.categorias || unicos.length < 8) {
    const esc = d3.scaleOrdinal().domain(unicos).range(unicos.map((_, i) => T.seq[unicos.length === 1 ? T.seq.length - 1 : Math.round((i * (T.seq.length - 1)) / (unicos.length - 1))]));
    colorDe = esc;
    G.leyendaCategorias(F.leyenda, unicos.map((v) => ({ nombre: fmtM(m, v), color: esc(v) })), sinDato);
  } else {
    colorDe = escalaSeq(vals);
    leyendaSeq(F.leyenda, colorDe, (v) => fmtM(m, v), `Siete grupos con igual número de ${unidades} · ${OSC()} = valor más alto.`, sinDato);
  }
  G.mapa(F.cuerpo, { features, bordes, proyeccion, altoMax, etiqueta: titulo, onClick,
    color: (f) => { const v = valores[idDe(f)]; return v == null ? null : colorDe(v); },
    tip: (f) => [nombres[idDe(f)] || f.properties.n || idDe(f), [{ valor: fmtM(m, valores[idDe(f)]), nombre: m.nombre }]] });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Unidad" }, { nombre: m.unidad?.startsWith("%") ? "%" : "Valor", num: true }],
    Object.entries(valores).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1]).map(([k, v]) => [nombres[k] || k, fmtM(m, v)])));
  return F;
}
// figuras de analisis.json: "lineas" o "barras"
function figuraAnalisis(cont, a) {
  const T = G.tokens(), F = G.figura(cont, { titulo: a.titulo, subtitulo: a.subtitulo, fuente: a.fuente });
  if (a.tipo === "lineas") {
    const series = (a.series || []).slice(0, 5);
    const ordenada = series.length > 3 || series.some((s) => /quintil|cuartil|decil|^q\d|nivel/i.test(s.nombre));
    const cols = !ordenada ? T.serie : series.length === 4 ? [T.ord[0], T.ord[1], T.ord[3], T.ord[4]] : series.length === 3 ? [T.ord[0], T.ord[2], T.ord[4]] : T.ord;
    G.lineas(F, { series: series.map((s, i) => ({ nombre: s.nombre, color: cols[i], puntos: s.puntos.map(([x, y]) => ({ x, y })) })) });
  } else {
    const dec = d3.max(a.datos, (d) => Math.abs(d.valor)) < 10 ? 2 : 1;
    G.barras(F, { datos: a.datos.map((d) => ({ nombre: d.nombre, valor: d.valor, nota: d.nota })), divergente: !!a.divergente, alFila: a.datos.length > 25 ? 17 : 20,
      fmtV: (v) => (a.divergente && v > 0 ? "+" : "") + fmtN(v, dec) + (a.unidad === "%" ? " %" : "") });
  }
  return F;
}
function figurasComparables(cont, filas) {  // filas: [{nombre, metricas: [...], destacado}]
  const g = el("div", { class: "comparables" });
  cont.append(g);
  const CORTO = { "Estados Unidos": "EE. UU." };
  const conjuntos = Object.entries(METRICAS).map(([id, [nom, desc, f]]) => {
    const datos = filas.map((p) => ({ ...p, nombre: CORTO[p.nombre] || p.nombre })).flatMap((p) => {
      const mt = (p.metricas || []).find((x) => x.id === id);
      if (!mt || mt.valor == null) return [];
      if (mt.variantes?.length)  // Colombia: la misma brecha agrupando por estudiante, colegio o municipio
        return mt.variantes.map((va) => ({ nombre: `${p.nombre} · por ${va.nivel}`, valor: va.valor, nota: `${mt.anio || ""} · ${va.nota}`, destacado: p.destacado }));
      return [{ nombre: mt.nivel ? `${p.nombre} · por ${mt.nivel}` : p.nombre, valor: mt.valor, nota: `${mt.anio || ""} · ${mt.nota || ""}`, destacado: p.destacado }];
    });
    return { nom, desc, f, datos: datos.sort((a, b) => b.valor - a.valor) };
  }).filter((x) => x.datos.length);
  // primero todas las figuras (para que la rejilla fije su ancho), luego las barras
  const figs = conjuntos.map((x) => G.figura(g, { titulo: x.nom, subtitulo: x.desc, fuente: "Cada país con su prueba nacional y su unidad territorial: ver la nota de cada barra (tooltip o tabla)." }));
  conjuntos.forEach((x, i) => {
    G.barras(figs[i], { datos: x.datos, fmtV: x.f, anchoEtq: 175 });
    figs[i].vistaTabla.replaceChildren(G.tabla([{ nombre: "País" }, { nombre: "Valor", num: true }, { nombre: "Cómo se calculó" }], x.datos.map((d) => [d.nombre, x.f(d.valor), d.nota])));
  });
}
function listaNotas(cont, titulo2, items) {
  if (!items?.length) return;
  cont.append(el("h4", { class: "sec", text: titulo2 }));
  items.forEach((t) => cont.append(el("p", { class: "nota", text: "• " + t })));
}

async function vistaMundo() {
  const c = $("#c-mundo"), E = estado.mundo;
  if (!c.childElementCount) c.replaceChildren(el("p", { class: "cargando", text: "Cargando datos internacionales…" }));
  const [geo, inds, vals, pisa, paises, rGeo, rInds, rVals, rMeta, compCol, erce, ...metas] = await Promise.all([
    cargar("mundo/geo.json"), cargar("mundo/indicadores.json"), cargar("mundo/valores.json"), cargar("mundo/pisa.json"), cargar("mundo/paises.json"),
    cargar("regiones/geo.json"), cargar("regiones/indicadores.json"), cargar("regiones/valores.json"), cargar("regiones/meta.json"),
    cargar("colombia_comparables.json"), cargar("mundo/erce.json"), ...PAISES_ESPEJO.map(([k]) => cargar(`paises/${k}/meta.json`))]);
  if (estado.vista !== "mundo") return;
  const T = G.tokens(), PA = paises || {};
  const ALIAS = { XKO: "XKX", KSV: "XKX" };  // Kosovo: GDL usa XKO; la capa mundial, XKX
  const nomP = (iso) => PA[iso]?.n || PA[ALIAS[iso]]?.n || iso;
  cabecera(c, "Colombia en el mundo", "Resultados de PISA (OCDE) e indicadores internacionales comparables por país, regiones subnacionales del mundo y las mismas métricas de equidad calculadas para Colombia y los países espejo. Solo PISA y las bases armonizadas permiten comparar puntajes entre países; las pruebas nacionales no.");
  // ---------- PISA
  if (pisa?.medias?.length) {
    const med = {};
    pisa.medias.forEach(([iso, ci, ar, m, ee]) => (((med[iso] ||= {})[ci] ||= {})[ar] = { m, ee }));
    const ocde = {};
    (pisa.promedio_ocde || []).forEach(([ci, ar, m]) => ((ocde[ci] ||= {})[ar] = m));
    const ciclosCol = Object.keys(med.COL || {}).map(Number).sort((a, b) => a - b);
    const ult = ciclosCol.at(-1), pen = ciclosCol.at(-2);
    if (!E.comp || E.comp === "COL" || !med[E.comp]) E.comp = med.CHL ? "CHL" : Object.keys(med).find((k) => k !== "COL");
    const b2 = (pisa.bajo_nivel2 || []).find((r) => r[0] === "COL" && r[1] === ult && r[2] === "MAT");
    const part = Object.keys(med).filter((k) => med[k][ult]?.MAT).sort((a, b) => med[b][ult].MAT.m - med[a][ult].MAT.m);
    c.append(el("h4", { class: "sec", text: `PISA · ${ult}` }), el("div", { class: "tiles" },
      ...["MAT", "LEC", "CIE"].map((ar) => { const v = med.COL?.[ult]?.[ar]?.m, p = med.COL?.[pen]?.[ar]?.m; return G.tile({ etiqueta: `Colombia · ${AREAS[ar]}`, valor: fmtN(v), delta: p != null && v != null ? v - p : undefined, deltaTexto: p != null ? `${fmtN(Math.abs(v - p))} frente a ${pen}` : "", nota: ocde[ult]?.[ar] != null ? `promedio OCDE: ${fmtN(ocde[ult][ar])}` : "" }); }),
      b2 ? G.tile({ etiqueta: "Bajo el nivel mínimo en matemáticas", valor: `${fmtN(b2[3])} %`, nota: "de los estudiantes de 15 años (nivel 2)" }) : null,
      part.includes("COL") ? G.tile({ etiqueta: "Puesto en matemáticas", valor: `${part.indexOf("COL") + 1} de ${part.length}`, nota: "países y economías participantes" }) : null));
    // series por área
    const g = el("div", { class: "grid2", style: "margin-top:14px" });
    c.append(g);
    const mult = G.figura(g, { titulo: `PISA: Colombia, el promedio OCDE y ${nomP(E.comp)}`, subtitulo: "Puntaje medio por ciclo (escala PISA, media OCDE inicial ≈ 500); OCDE = promedio de los países miembros publicado por la OCDE · toque un país en el mapa o en el gráfico de equidad para cambiar la comparación", fuente: pisa.fuente || "Fuente: OCDE, PISA.", ancho: "ancho" });
    const ser = [["COL", "Colombia", T.serie[0]], ["OCDE", "OCDE", T.serie[1]], [E.comp, nomP(E.comp), T.serie[2]]];
    G.leyenda(mult.leyenda, ser.map(([, n, col]) => ({ nombre: n, color: col })));
    mult.cuerpo.className = "multiples";
    const filasT = [];
    const cuerpos = ["MAT", "LEC", "CIE"].map((ar) => { const cu = el("div"); mult.cuerpo.append(el("div", {}, el("div", { class: "celda-tit", text: AREAS[ar] }), cu)); return cu; });
    ["MAT", "LEC", "CIE"].forEach((ar, i) => {
      const cuerpo = cuerpos[i];
      const series = ser.map(([k, n, col]) => ({ nombre: n, color: col, puntos: pisa.ciclos.map((ci) => ({ x: ci, y: k === "OCDE" ? ocde[ci]?.[ar] ?? null : med[k]?.[ci]?.[ar]?.m ?? null })).filter((p) => p.y != null) }));
      G.lineas({ cuerpo, leyenda: el("div"), vistaTabla: el("div") }, { alto: 190, series, yFmt: (v) => fmtN(v) });
      pisa.ciclos.forEach((ci) => filasT.push([AREAS[ar], ci, ...ser.map(([k]) => fmtN(k === "OCDE" ? ocde[ci]?.[ar] : med[k]?.[ci]?.[ar]?.m))]));
    });
    mult.vistaTabla.replaceChildren(G.tabla([{ nombre: "Área" }, { nombre: "Ciclo" }, ...ser.map(([, n]) => ({ nombre: n, num: true }))], filasT));
    // equidad y desempeño
    const grad = (pisa.gradiente || []), cg = d3.max(grad, (r) => r[1]);
    if (cg) {
      const pts = grad.filter((r) => r[1] === cg && med[r[0]]?.[cg]?.MAT).map((r) => ({ id: r[0], nombre: nomP(r[0]), x: r[3], y: med[r[0]][cg].MAT.m, grupo: PA[r[0]]?.ocde ? "ocde" : PA[r[0]]?.lac ? "lac" : "otro" }));
      const F = G.figura(g, { titulo: `Desempeño y equidad · PISA ${cg}`, subtitulo: "Matemáticas frente al % de la varianza del puntaje explicado por el índice socioeconómico de PISA (ESCS) · a la derecha, más desigual", fuente: pisa.fuente || "Fuente: OCDE, PISA." });
      G.dispersion(F, { puntos: pts, grupos: [{ id: "ocde", nombre: "OCDE", color: T.serie[0] }, { id: "lac", nombre: "América Latina y el Caribe", color: T.serie[1] }, { id: "otro", nombre: "Otros", color: T.serie[2] }],
        xEt: "% de varianza explicada por el ESCS", yEt: `Matemáticas PISA ${cg}`, xFmt: (v) => fmtN(v, 0), yFmt: (v) => fmtN(v), resaltado: "COL", etiquetaPunto: "País", onClick: (p) => { E.comp = p.id; vistaMundo(); } });
    }
    const cq = d3.max(pisa.cuartiles_escs || [], (r) => r[1]);
    if (cq) {
      const q = {}; pisa.cuartiles_escs.filter((r) => r[1] === cq).forEach(([iso, , k, m]) => ((q[iso] ||= {})[k] = m));
      const brecha = (iso) => (q[iso]?.[4] != null && q[iso]?.[1] != null ? q[iso][4] - q[iso][1] : null);
      const miembros = Object.keys(q).filter((k) => PA[k]?.ocde && brecha(k) != null);
      const datos = Object.keys(q).filter((k) => (PA[k]?.lac || k === E.comp) && brecha(k) != null).map((k) => ({ nombre: nomP(k), valor: brecha(k), destacado: k === "COL", nota: `cuartil 1: ${fmtN(q[k][1])} · cuartil 4: ${fmtN(q[k][4])}` }));
      if (miembros.length) datos.push({ nombre: "Promedio OCDE", valor: d3.mean(miembros, brecha), destacado: true, nota: `media simple de ${miembros.length} países miembros` });
      const F = G.figura(g, { titulo: `Brecha socioeconómica en matemáticas · PISA ${cq}`, subtitulo: "Puntos entre el cuartil más alto y el más bajo del índice socioeconómico de PISA en cada país · América Latina, el país elegido y el promedio OCDE", fuente: pisa.fuente || "Fuente: OCDE, PISA." });
      G.barras(F, { datos: datos.sort((a, b) => b.valor - a.valor), fmtV: (v) => fmtN(v) + " pts", anchoEtq: 150 });
    }
    // ranking del último ciclo
    const ar = E.area || "MAT";
    const rank = part.map((k) => ({ nombre: nomP(k), valor: med[k][ult][ar]?.m, destacado: k === "COL" || k === E.comp, nota: med[k][ult][ar]?.ee != null ? `error estándar ${fmtN(med[k][ult][ar].ee, 1)}` : "" })).filter((d) => d.valor != null);
    if (ocde[ult]?.[ar] != null) rank.push({ nombre: "Promedio OCDE", valor: ocde[ult][ar], destacado: true, nota: "" });
    const Fr = G.figura(g, { titulo: `Ranking PISA ${ult} · ${AREAS[ar]}`, subtitulo: `${part.length} países y economías · resaltados: Colombia, ${nomP(E.comp)} y el promedio OCDE · las diferencias pequeñas no son significativas`, fuente: pisa.fuente || "Fuente: OCDE, PISA.", ancho: "ancho" });
    const selA = el("select", { onchange: (ev) => { E.area = ev.target.value; vistaMundo(); } }, ...Object.entries(AREAS).map(([k, n]) => el("option", { value: k, text: n })));
    selA.value = ar;
    Fr.fig.querySelector(".fig-cab > div").append(el("label", { class: "nota" }, "Área ", selA));
    G.barras(Fr, { datos: rank.sort((a, b) => b.valor - a.valor), fmtV: (v) => fmtN(v), alFila: 15, anchoEtq: 170 });
    // por sexo y clima escolar (2022–2025)
    const g3 = el("div", { class: "grid2", style: "margin-top:14px" });
    c.append(g3);
    const sx = pisa.por_sexo || [], cs = d3.max(sx, (r) => r[1]);
    if (cs) {
      const v = {}; sx.filter((r) => r[1] === cs && r[2] === ar).forEach(([iso, , , s2, m]) => ((v[iso] ||= {})[s2] = m));
      const datos = Object.keys(v).filter((k) => (PA[k]?.lac || k === "COL" || k === E.comp) && v[k].F != null && v[k].M != null)
        .map((k) => ({ nombre: nomP(k), valor: v[k].F - v[k].M, destacado: k === "COL", nota: `mujeres ${fmtN(v[k].F)} · hombres ${fmtN(v[k].M)}` }));
      const oc = Object.keys(v).filter((k) => PA[k]?.ocde && v[k].F != null && v[k].M != null);
      if (oc.length) datos.push({ nombre: "Promedio OCDE", valor: d3.mean(oc, (k) => v[k].F - v[k].M), destacado: true, nota: `media simple de ${oc.length} países miembros` });
      if (datos.length) {
        const F = G.figura(g3, { titulo: `Brecha por sexo en ${AREAS[ar].toLowerCase()} · PISA ${cs}`, subtitulo: "Puntos de las mujeres menos los de los hombres · América Latina, el país elegido y el promedio OCDE · positivo = ventaja de las mujeres", fuente: pisa.fuente || "Fuente: OCDE, PISA." });
        G.barras(F, { datos: datos.sort((a, b) => b.valor - a.valor), divergente: true, fmtV: (x) => conSigno(x, (y) => fmtN(y)), anchoEtq: 150 });
      }
    }
    const ctx = pisa.contexto || [], cc = d3.max(ctx, (r) => r[1]);
    if (cc) {
      const ids = [...new Set(ctx.filter((r) => r[1] === cc).map((r) => r[2]))];
      if (!ids.includes(E.ctx)) E.ctx = ids[0];
      const nom = (id) => pisa.contexto_nombres?.[id] || id;
      const filas = ctx.filter((r) => r[1] === cc && r[2] === E.ctx && (PA[r[0]]?.lac || r[0] === "COL" || r[0] === E.comp || r[0] === "OCDE" || r[0] === "LAC"))
        .map(([iso, , , pct, ee]) => ({ nombre: iso === "OCDE" ? "Promedio OCDE" : iso === "LAC" ? "Promedio América Latina" : nomP(iso), valor: pct, destacado: iso === "COL" || iso === "OCDE" || iso === "LAC", nota: ee != null ? `error estándar ${fmtN(ee, 1)}` : "" }));
      if (filas.length) {
        const F = G.figura(g3, { titulo: `Clima escolar · PISA ${cc}`, subtitulo: `% de estudiantes de 15 años: ${nom(E.ctx).toLowerCase()}`, fuente: pisa.fuente || "Fuente: OCDE, PISA." });
        const selC = el("select", { onchange: (ev) => { E.ctx = ev.target.value; vistaMundo(); } }, ...ids.map((id) => el("option", { value: id, text: nom(id) })));
        selC.value = E.ctx;
        F.fig.querySelector(".fig-cab > div").append(el("label", { class: "nota" }, "Pregunta ", selC));
        G.barras(F, { datos: filas.sort((a, b) => b.valor - a.valor), fmtV: (x) => fmtN(x) + " %", anchoEtq: 150 });
      }
    }
    if (pisa.advertencias && Object.keys(pisa.advertencias).length) listaNotas(c, "Advertencias de PISA", Object.entries(pisa.advertencias).map(([k, t]) => `${nomP(k)}: ${t}`));
    listaNotas(c, "Notas metodológicas de PISA", pisa.notas);
  } else c.append(el("p", { class: "nota", text: "Los datos de PISA aún no se han generado (scripts/10_mundo_pisa.py)." }));
  // ---------- ERCE (UNESCO-LLECE): primaria en América Latina
  if (erce?.medias?.length) {
    const EE = (E.erce ||= {});
    const grados = erce.grados || [...new Set(erce.medias.map((r) => r[2]))];
    if (!grados.includes(EE.grado)) EE.grado = grados.at(-1);
    const areasG = [...new Set(erce.medias.filter((r) => r[2] === EE.grado).map((r) => r[3]))];
    if (!areasG.includes(EE.area)) EE.area = areasG.includes("MAT") ? "MAT" : areasG[0];
    const ciclosE = [...new Set(erce.medias.map((r) => r[1]))].sort((a, b) => a - b);
    if (!ciclosE.includes(EE.ciclo)) EE.ciclo = ciclosE.at(-1);
    const nomA = (a) => erce.areas?.[a] || AREAS[a] || a;
    const sel = (r) => r[1] === EE.ciclo && r[2] === EE.grado && r[3] === EE.area;
    c.append(el("h4", { class: "sec", text: "ERCE · primaria en América Latina (UNESCO-LLECE)" }),
      el("p", { class: "nota", text: "Estudio regional en 3.º y 6.º grado de primaria. Su escala no es la de PISA ni la de Saber: compare solo dentro de ERCE, mismo grado, área y año." }),
      el("div", { class: "filtros caja" },
        el("label", {}, "Grado ", (() => { const x = el("select", { onchange: (ev) => { EE.grado = ev.target.value; vistaMundo(); } }, ...grados.map((gr) => el("option", { value: gr, text: `${gr}.º` }))); x.value = EE.grado; return x; })()),
        el("label", {}, "Área ", (() => { const x = el("select", { onchange: (ev) => { EE.area = ev.target.value; vistaMundo(); } }, ...areasG.map((a) => el("option", { value: a, text: nomA(a) }))); x.value = EE.area; return x; })()),
        el("label", {}, "Año ", (() => { const x = el("select", { onchange: (ev) => { EE.ciclo = +ev.target.value; vistaMundo(); } }, ...[...ciclosE].reverse().map((a) => el("option", { value: a, text: a }))); x.value = EE.ciclo; return x; })())));
    const gE = el("div", { class: "grid2" });
    c.append(gE);
    const fuenteE = erce.fuente || "Fuente: UNESCO-LLECE, ERCE.";
    const reg = (erce.promedio_regional || []).find((r) => r[0] === EE.ciclo && r[1] === EE.grado && r[2] === EE.area);
    const med = erce.medias.filter(sel).map(([iso, , , , m, ee]) => ({ nombre: nomP(iso), valor: m, destacado: iso === "COL", nota: ee != null ? `error estándar ${fmtN(ee, 1)}` : "" }));
    if (reg) med.push({ nombre: "Promedio regional", valor: reg[3], destacado: true, nota: "promedio publicado por el LLECE" });
    let F = G.figura(gE, { titulo: `Puntaje medio · ${EE.grado}.º grado, ${nomA(EE.area).toLowerCase()} · ERCE ${EE.ciclo}`, subtitulo: "Escala ERCE (media regional de referencia ≈ 700) · resaltados: Colombia y el promedio regional", fuente: fuenteE });
    G.barras(F, { datos: med.sort((a, b) => b.valor - a.valor), fmtV: (x) => fmtN(x), anchoEtq: 150 });
    const bm = (erce.bajo_minimo || []).filter(sel).map(([iso, , , , p, ee]) => ({ nombre: nomP(iso), valor: p, destacado: iso === "COL", nota: ee != null ? `error estándar ${fmtN(ee, 1)}` : "" }));
    if (bm.length) {
      F = G.figura(gE, { titulo: `Bajo el nivel mínimo · ${EE.grado}.º grado, ${nomA(EE.area).toLowerCase()} · ERCE ${EE.ciclo}`, subtitulo: "% de estudiantes que no alcanzan el nivel mínimo de competencia (indicador ODS 4.1.1)", fuente: fuenteE });
      G.barras(F, { datos: bm.sort((a, b) => b.valor - a.valor), fmtV: (x) => fmtN(x) + " %", anchoEtq: 150 });
    }
    const br = (erce.brechas || []).filter((r) => sel(r) && /^nse/.test(r[4])).map(([iso, , , , , v, ee]) => ({ nombre: nomP(iso), valor: v, destacado: iso === "COL", nota: ee != null ? `error estándar ${fmtN(ee, 1)}` : "" }));
    if (br.length) {
      F = G.figura(gE, { titulo: `Brecha socioeconómica · ${EE.grado}.º grado, ${nomA(EE.area).toLowerCase()} · ERCE ${EE.ciclo}`, subtitulo: "Puntos entre el grupo socioeconómico más alto y el más bajo dentro de cada país", fuente: fuenteE });
      G.barras(F, { datos: br.sort((a, b) => b.valor - a.valor), fmtV: (x) => fmtN(x) + " pts", anchoEtq: 150 });
    }
    if (ciclosE.length > 1) {
      const [c0, c1] = [ciclosE[0], ciclosE.at(-1)], m0 = {}, m1 = {};
      erce.medias.filter((r) => r[2] === EE.grado && r[3] === EE.area).forEach(([iso, ci, , , m]) => ((ci === c0 ? m0 : ci === c1 ? m1 : {})[iso] = m));
      const camb = Object.keys(m1).filter((k) => m0[k] != null).map((k) => ({ nombre: nomP(k), valor: m1[k] - m0[k], destacado: k === "COL", nota: `${fmtN(m0[k])} → ${fmtN(m1[k])}` }));
      if (camb.length) {
        F = G.figura(gE, { titulo: `Cambio ${c0}–${c1} · ${EE.grado}.º grado, ${nomA(EE.area).toLowerCase()}`, subtitulo: "Diferencia numérica de puntaje medio; la significancia depende del error de cada ciclo (ver notas del LLECE)", fuente: fuenteE });
        G.barras(F, { datos: camb.sort((a, b) => b.valor - a.valor), divergente: true, fmtV: (x) => conSigno(x, (y) => fmtN(y)), anchoEtq: 150 });
      }
    }
    listaNotas(c, "Notas de ERCE", erce.notas);
  }
  // ---------- mapa mundial por indicador
  if (geo && inds?.length && vals) {
    if (!inds.some((m) => m.id === E.ind)) E.ind = (inds.find((m) => /pisa/i.test(m.id) && /mat/i.test(m.id)) || inds[0]).id;
    const m = inds.find((x) => x.id === E.ind);
    if (!m.anios.includes(E.anio)) E.anio = m.anios.at(-1);
    c.append(el("h4", { class: "sec", text: "Indicadores por país" }), el("div", { class: "filtros caja" },
      el("label", {}, "Indicador ", selectorIndicadores(inds, E.ind, (v) => { E.ind = v; E.anio = null; vistaMundo(); })),
      el("label", {}, "Año ", selectorAnios(m.anios, E.anio, (v) => { E.anio = v; vistaMundo(); }))));
    const feats = topojson.feature(geo, geo.objects.paises).features.filter((f) => f.properties.id !== "ATA");
    const nombres = Object.fromEntries(feats.map((f) => [f.properties.id, PA[f.properties.id]?.n || f.properties.n]));
    Object.keys(PA).forEach((k) => (nombres[k] ||= PA[k].n));
    const v = vals[m.id]?.[E.anio] || {};
    figuraCoropleta(c, { titulo: `${m.nombre} · ${E.anio}`, subtitulo: `${m.descripcion || ""} Unidad: ${m.unidad}. ${fmtN(Object.keys(v).length)} países con dato · toque un país para compararlo con Colombia.`, fuente: `Fuente: ${m.fuente}.`, ancho: "ancho",
      features: feats, idDe: (f) => f.properties.id, nombres, valores: v, m, unidades: "países", proyeccion: "equalEarth", altoMax: 560,
      onClick: (f) => { E.comp = f.properties.id; vistaMundo(); } });
    // serie: Colombia, promedio OCDE y promedio de América Latina
    const g2 = el("div", { class: "grid2", style: "margin-top:14px" });
    c.append(g2);
    const prom = (filtro) => m.anios.map((a) => { const xs = Object.entries(vals[m.id]?.[a] || {}).filter(([k]) => filtro(k)).map(([, x]) => x); return { x: a, y: xs.length >= 5 ? d3.mean(xs) : null, n: xs.length }; }).filter((p) => p.y != null);
    if (m.anios.length > 1 && !m.categorias) {
      const F = G.figura(g2, { titulo: `${m.nombre}: Colombia frente a la OCDE y América Latina`, subtitulo: "Promedios simples de los países con dato cada año (al menos 5); la composición puede cambiar entre años", fuente: `Fuente: ${m.fuente}.` });
      G.lineas(F, { series: [{ nombre: "Colombia", color: T.serie[0], puntos: m.anios.map((a) => ({ x: a, y: vals[m.id]?.[a]?.COL ?? null })).filter((p) => p.y != null) },
        { nombre: "OCDE (promedio simple)", color: T.serie[1], puntos: prom((k) => PA[k]?.ocde) }, { nombre: "América Latina (promedio simple)", color: T.serie[2], puntos: prom((k) => PA[k]?.lac) }], yFmt: (x) => fmtM(m, x) });
    }
    const lac = Object.entries(v).filter(([k]) => PA[k]?.lac || k === "COL").map(([k, x]) => ({ nombre: nombres[k] || k, valor: x, destacado: k === "COL" })).sort((a, b) => b.valor - a.valor);
    if (lac.length > 1 && !m.categorias) {
      const F = G.figura(g2, { titulo: `${m.nombre} en América Latina y el Caribe · ${E.anio}`, subtitulo: m.unidad, fuente: `Fuente: ${m.fuente}.` });
      G.barras(F, { datos: lac, fmtV: (x) => fmtM(m, x), alFila: 18, anchoEtq: 150 });
    }
  }
  // ---------- equidad comparada (métricas comunes)
  const filas = [{ nombre: "Colombia", metricas: compCol || [], destacado: true }, ...PAISES_ESPEJO.map(([k, n], i) => metas[i] ? { nombre: n, metricas: metas[i].metricas_comparables || [] } : null).filter(Boolean)];
  if (filas.length > 1) {
    c.append(el("h4", { class: "sec", text: "Equidad: Colombia frente a los países espejo" }),
      el("p", { class: "nota", text: "Las mismas tres métricas calculadas con la prueba nacional de cada país. Los puntajes no son comparables entre países, pero estas relaciones sí lo son de forma aproximada: cada barra explica su prueba, año y unidad territorial." }));
    figurasComparables(c, filas);
  }
  // ---------- regiones del mundo
  if (rGeo && rInds?.length && rVals) {
    if (!rInds.some((m) => m.id === E.rind)) E.rind = rInds[0].id;
    const m = rInds.find((x) => x.id === E.rind);
    if (!m.anios.includes(E.ranio)) E.ranio = m.anios.at(-1);
    c.append(el("h4", { class: "sec", text: "Regiones del mundo" }), el("div", { class: "filtros caja" },
      el("label", {}, "Indicador ", selectorIndicadores(rInds, E.rind, (x) => { E.rind = x; E.ranio = null; vistaMundo(); })),
      el("label", {}, "Año ", selectorAnios(m.anios, E.ranio, (x) => { E.ranio = x; vistaMundo(); }))));
    const feats = topojson.feature(rGeo, rGeo.objects.regiones).features;
    const nombres = Object.fromEntries(feats.map((f) => [f.properties.id, `${f.properties.n} (${nomP(f.properties.iso3)})`]));
    const v = rVals[m.id]?.[E.ranio] || {};
    figuraCoropleta(c, { titulo: `${m.nombre} · ${E.ranio}`, subtitulo: `${m.descripcion || ""} ${fmtN(Object.keys(v).length)} regiones con dato.`, fuente: `Fuente: ${m.fuente}.`, ancho: "ancho",
      features: feats, idDe: (f) => f.properties.id, nombres, valores: v, m, unidades: "regiones", proyeccion: "equalEarth", altoMax: 560 });
    const orden = Object.values(v).filter((x) => x != null).sort((a, b) => a - b);
    const col = feats.filter((f) => f.properties.iso3 === "COL" && v[f.properties.id] != null)
      .map((f) => { const x = v[f.properties.id]; return { nombre: f.properties.n, valor: x, nota: `percentil ${fmtN((100 * d3.bisectRight(orden, x)) / orden.length)} entre ${fmtN(orden.length)} regiones del mundo` }; }).sort((a, b) => b.valor - a.valor);
    if (col.length) {
      const F = G.figura(c, { titulo: `Departamentos de Colombia frente a las regiones del mundo · ${m.nombre}`, subtitulo: `${E.ranio} · el tooltip muestra el percentil de cada departamento entre todas las regiones con dato`, fuente: `Fuente: ${m.fuente}.` });
      G.barras(F, { datos: col, fmtV: (x) => fmtM(m, x), alFila: 17, anchoEtq: 170 });
    }
    listaNotas(c, "Advertencias de la capa regional", rMeta?.advertencias);
  }
}

// ============================================================ AMÉRICA LATINA (datos/latam/: Banco Mundial, PISA y ERCE; scripts/12)
const LATAM_CLAVE = ["SE.LPV.PRIM", "pisa_mat", "SE.SEC.CMPT.LO.ZS", "SE.SEC.UNER.LO.ZS", "SE.TER.ENRR", "SE.XPD.TOTL.GD.ZS", "SL.UEM.NEET.ZS", "HD.HCI.OVRL"];
async function vistaLatam() {
  const c = $("#c-latam"), E = estado.latam;
  if (!c.childElementCount) c.replaceChildren(el("p", { class: "cargando", text: "Cargando datos de América Latina…" }));
  const [inds0, vals0, meta, geo, R] = await Promise.all([cargar("latam/indicadores.json"), cargar("latam/valores.json"), cargar("latam/meta.json"), cargar("mundo/geo.json"),
    cargar("latam/regional.json")]);
  if (estado.vista !== "latam") return;
  if (!inds0?.length || !vals0 || !meta) { c.replaceChildren(el("p", { class: "nota", text: "Los datos de América Latina aún no se han generado (scripts/12_bm_latam.py)." })); return; }
  // capa regional (scripts/14): indicadores nacionales del UIS que se suman al selector (copias: no tocar los objetos en caché)
  const inds = [...inds0, ...(R?.nacional?.indicadores || [])], vals = { ...vals0, ...(R?.nacional?.valores || {}) };
  const T = G.tokens(), PAI = meta.paises, AG = { ...(meta.agregados || {}), ...(R?.agregados || {}) };
  const IDX = Object.fromEntries(inds.map((x) => [x.id, x])), vis = inds.filter((x) => !x.variante);
  if (!IDX[E.ind] || IDX[E.ind].variante) E.ind = IDX["SE.LPV.PRIM"] ? "SE.LPV.PRIM" : vis[0].id;
  if (!PAI[E.pais]) E.pais = "COL";
  const nom = (k) => PAI[k] || AG[k] || k;
  const porNombre = Object.keys(PAI).sort((a, b) => PAI[a].localeCompare(PAI[b], "es"));
  // valores de un indicador: último dato de cada unidad (desde 2015, o 5 años antes del último año de la serie) o un año fijo
  const datos = (id, anio) => {
    const S = vals[id] || {}, out = {};
    const ans = Object.keys(S).map(Number).sort((a, b) => a - b);
    if (anio !== "u") { Object.entries(S[anio] || {}).forEach(([k, x]) => (out[k] = { v: x, a: +anio })); return out; }
    const desde = Math.min(2015, (ans.at(-1) ?? 2015) - 5);
    ans.filter((a) => a >= desde).forEach((a) => Object.entries(S[a]).forEach(([k, x]) => (out[k] = { v: x, a })));
    return out;
  };
  const puesto = (m, d, k) => {
    if (!m.mejor || !d[k]) return null;
    const xs = Object.keys(PAI).filter((p) => d[p]).sort((a, b) => (m.mejor === "alto" ? d[b].v - d[a].v : d[a].v - d[b].v));
    return [xs.indexOf(k) + 1, xs.length];
  };
  cabecera(c, "América Latina", "Educación en los 20 países de América Latina con los datos abiertos del Banco Mundial (Indicadores del Desarrollo Mundial, Índice de Capital Humano y EdStats) y del Instituto de Estadística de la UNESCO (UIS: brechas internas, finalización por encuestas, infraestructura escolar), junto con PISA y ERCE calculados por el observatorio y PISA para el Desarrollo 2017 (BID-CIMA). Por defecto se usa el último dato de cada país desde 2015 y se muestra su año: los países no reportan todos los años.");
  // ---------- panorama del país
  const selP = el("select", { onchange: (ev) => { E.pais = ev.target.value; vistaLatam(); } }, ...porNombre.map((k) => el("option", { value: k, text: PAI[k] })));
  selP.value = E.pais;
  c.append(el("div", { class: "filtros caja" }, el("label", {}, "País ", selP)), el("h4", { class: "sec", text: `Panorama de ${nom(E.pais)}` }));
  const tiles = el("div", { class: "tiles" });
  LATAM_CLAVE.filter((id) => IDX[id]).forEach((id) => {
    const m = IDX[id], d = datos(id, "u"), x = d[E.pais], p = puesto(m, d, E.pais), reg = d.LCN || d.REG;
    const t = G.tile({ etiqueta: m.nombre, valor: x ? fmtM(m, x.v) : "sin dato",
      nota: x ? `${x.a}${p ? ` · puesto ${p[0]} de ${p[1]}` : ""}${reg ? ` · región: ${fmtM(m, reg.v)}` : ""}` : "sin dato reciente" });
    t.style.cursor = "pointer"; t.title = "Ver este indicador en detalle";
    t.onclick = () => { E.ind = id; E.anio = "u"; E.bajar = true; vistaLatam(); };
    tiles.append(t);
  });
  c.append(tiles, el("p", { class: "nota", text: "Puesto entre los países de la región con dato (1 = mejor); región = promedio de América Latina y el Caribe del Banco Mundial o, en ERCE, de los países participantes. Toque un recuadro para ver el indicador." }));
  // ---------- explorador por indicador
  const m = IDX[E.ind];
  if (E.anio !== "u" && !m.anios.includes(+E.anio)) E.anio = "u";
  const selA = el("select", { onchange: (ev) => { E.anio = ev.target.value === "u" ? "u" : +ev.target.value; vistaLatam(); } },
    el("option", { value: "u", text: "Último dato de cada país" }), ...[...m.anios].reverse().map((a) => el("option", { value: a, text: a })));
  selA.value = String(E.anio);
  const hInd = el("h4", { class: "sec", text: "Indicadores por país" });
  c.append(hInd, el("div", { class: "filtros caja" },
    el("label", {}, "Indicador ", selectorIndicadores(vis, E.ind, (v) => { E.ind = v; E.anio = "u"; vistaLatam(); })), el("label", {}, "Año ", selA)));
  const d = datos(m.id, E.anio), conDato = porNombre.filter((k) => d[k]);
  const anioTxt = E.anio === "u" ? "último dato de cada país" : String(E.anio), fuenteTxt = `Fuente: ${m.fuente}.`;
  const g = el("div", { class: "grid2" });
  c.append(g);
  const feats = geo ? topojson.feature(geo, geo.objects.paises).features.filter((f) => PAI[f.properties.id]) : [];
  if (feats.length)
    figuraCoropleta(g, { titulo: `${m.nombre} · ${anioTxt}`, subtitulo: `${m.descripcion ? m.descripcion + " " : ""}Unidad: ${m.unidad}. ${conDato.length} de 20 países con dato · toque un país para ver su panorama.`,
      fuente: fuenteTxt, features: feats, idDe: (f) => f.properties.id, nombres: Object.fromEntries(porNombre.map((k) => [k, d[k] ? `${PAI[k]} (${d[k].a})` : PAI[k]])),
      valores: Object.fromEntries(conDato.map((k) => [k, d[k].v])), m, unidades: "países", proyeccion: "mercator", altoMax: 520,
      onClick: (f) => { E.pais = f.properties.id; vistaLatam(); } });
  const filas = [...conDato.map((k) => ({ id: k, nombre: PAI[k], valor: d[k].v, destacado: k === E.pais, nota: String(d[k].a) })),
    ...Object.keys(AG).filter((k) => d[k]).map((k) => ({ id: k, nombre: AG[k], valor: d[k].v, destacado: true, nota: `${d[k].a} · agregado` }))];
  if (filas.length) {
    const F = G.figura(g, { titulo: `Ranking · ${m.nombre}`, subtitulo: `${anioTxt} · resaltados: ${nom(E.pais)} y los agregados${m.agregacion ? ` (${m.agregacion})` : ""} · el año de cada país está en el tooltip y en la tabla`, fuente: fuenteTxt });
    G.barras(F, { datos: filas.sort((a, b) => b.valor - a.valor), fmtV: (x) => fmtM(m, x), alFila: 18, anchoEtq: 190, onClick: (x) => { if (PAI[x.id]) { E.pais = x.id; vistaLatam(); } } });
    F.vistaTabla.replaceChildren(G.tabla([{ nombre: "País o agregado" }, { nombre: "Valor", num: true }, { nombre: "Año" }], filas.map((x) => [x.nombre, fmtM(m, x.valor), x.nota])));
  }
  // serie del país frente a los agregados y brecha por sexo
  const g2 = el("div", { class: "grid2", style: "margin-top:14px" });
  c.append(g2);
  const S = vals[m.id] || {};
  if (m.anios.length > 1) {
    const ser = [[E.pais, nom(E.pais)], ...["LCN", "ALC", "REG", "OED"].filter((k) => AG[k] && Object.values(S).some((x) => x[k] != null)).map((k) => [k, AG[k]])].slice(0, 3);  // 3 colores de serie
    const series = ser.map(([k, n], i) => ({ nombre: n, color: T.serie[i], puntos: m.anios.map((a) => ({ x: a, y: S[a]?.[k] ?? null })).filter((p) => p.y != null) })).filter((s) => s.puntos.length);
    if (series.length) {
      const deUIS = m.id.startsWith("UIS.");
      const F = G.figura(g2, { titulo: `${m.nombre}: ${nom(E.pais)} y los agregados`, subtitulo: `Serie anual${series[0].nombre !== nom(E.pais) ? ` · ${nom(E.pais)} no tiene dato en esta serie` : ""} · ${deUIS ? "agregado regional publicado por el UIS (agrupación ODS, incluye el Caribe)" : `agregados publicados por el Banco Mundial${m.agregacion ? ` (${m.agregacion})` : ""} o, en ERCE, promedio de los países participantes`}`, fuente: fuenteTxt });
      G.lineas(F, { series, yFmt: (x) => fmtM(m, x) });
    }
  }
  if (m.sexo) {
    const dF = datos(m.sexo.F, E.anio), dM = datos(m.sexo.M, E.anio);
    const filasS = [...porNombre, ...Object.keys(AG)].filter((k) => dF[k] && dM[k] && dF[k].a === dM[k].a)
      .map((k) => ({ id: k, nombre: nom(k), valor: dF[k].v - dM[k].v, destacado: k === E.pais || !!AG[k], nota: `${dF[k].a} · mujeres ${fmtM(m, dF[k].v)} · hombres ${fmtM(m, dM[k].v)}` }));
    if (filasS.length) {
      const F = G.figura(g2, { titulo: `Brecha por sexo · ${m.nombre}`, subtitulo: `Mujeres menos hombres (${m.unidad.startsWith("%") ? "puntos porcentuales" : m.unidad}) · ${anioTxt} · positivo = valor más alto en las mujeres`, fuente: fuenteTxt });
      G.barras(F, { datos: filasS.sort((a, b) => b.valor - a.valor), divergente: true, fmtV: (x) => conSigno(x, (y) => fmtN(y, Math.max(1, m.decimales))), alFila: 18, anchoEtq: 190 });
      F.vistaTabla.replaceChildren(G.tabla([{ nombre: "País o agregado" }, { nombre: "Mujeres − hombres", num: true }, { nombre: "Año y valores" }], filasS.map((x) => [x.nombre, conSigno(x.valor, (y) => fmtN(y, Math.max(1, m.decimales))), x.nota])));
    }
  }
  // disponibilidad: países × años
  const colsA = m.anios.filter((a) => a >= m.anios.at(-1) - 15);
  if (colsA.length > 1) {
    const F = G.figura(c, { titulo: `Qué países y años tienen dato · ${m.nombre}`, subtitulo: "Cada celda es un país y un año; gris = sin dato. Pase el cursor por una celda para ver el valor; se rotulan el mínimo y el máximo.", fuente: fuenteTxt, ancho: "ancho" });
    G.mapaCalor(F, { filas: porNombre.map((k) => PAI[k]), columnas: colsA.map(String), valores: porNombre.map((k) => colsA.map((a) => S[a]?.[k] ?? null)), fmtV: (x) => fmtM(m, x), tituloFilas: "País", tituloColumnas: "Año" });
    const svgC = F.cuerpo.querySelector("svg"); if (svgC) svgC.style.maxWidth = "720px";  // el gráfico se dibuja a ≤ 640 px: no estirarlo
  }
  // ---------- capa regional: brechas internas (UIS) y PISA para el Desarrollo 2017 (BID-CIMA)
  if (R) {
    const ctx = { E, R, T, PAI, nom, porNombre, vals };
    seccionBrechasLatam(c, ctx);
    seccionPisaD(c, ctx);
  }
  listaNotas(c, "Notas sobre los datos de América Latina", meta.notas);
  if (R) listaNotas(c, "Notas de la capa regional (UIS y BID-CIMA)", R.notas);
  if (E.bajar) { E.bajar = false; hInd.scrollIntoView({ behavior: "smooth", block: "start" }); }
}

// Brechas dentro de cada país (latam/regional.json → brechas; UIS, CC BY-SA 3.0 IGO)
function seccionBrechasLatam(c, { E, R, T, PAI, nom, porNombre }) {
  const B = R.brechas;
  if (!B?.series?.length) return;
  const S = (E.br ||= {}), SI = Object.fromEntries(B.series.map((s) => [s.id, s]));
  if (!SI[S.serie]) S.serie = SI["CR.3"] ? "CR.3" : B.series[0].id;
  const s = SI[S.serie], V = B.valores[s.id] || {};
  if (!s.desagregaciones.includes(S.desag)) S.desag = s.desagregaciones.includes("quintil") ? "quintil" : s.desagregaciones[0];
  const DZ = B.desagregaciones[S.desag], [ga, gb] = DZ.brecha, nG = (g) => (g === "T" ? "Total" : DZ.grupos[g] || g);
  const aniosPar = Object.keys(V[ga] || {}).filter((a) => Object.keys(V[ga][a]).some((k) => V[gb]?.[a]?.[k] != null)).map(Number).sort((a, b) => a - b);
  if (S.anio !== "u" && !aniosPar.includes(+S.anio)) S.anio = "u";
  const desde = Math.min(2015, (aniosPar.at(-1) ?? 2015) - 5);
  const anioTxt = S.anio === "u" ? `último dato de cada país desde ${desde}` : String(S.anio);
  const org = (k, a) => B.textos?.[B.origen?.[s.id]?.[k]?.[a]] || "";
  const baja = (g, k, a) => !!B.baja_confiabilidad?.[s.id]?.[g]?.[k]?.includes(+a);
  const fV = (v) => fmtM(s, v), fB = (v) => conSigno(v, (y) => fmtN(y, 1)) + " pp";
  const parDe = (k) => {  // último año (o el elegido) con los dos grupos de la brecha
    const cands = S.anio === "u" ? aniosPar.filter((a) => a >= desde) : [+S.anio];
    for (const a of [...cands].reverse()) { const va = V[ga]?.[a]?.[k], vb = V[gb]?.[a]?.[k]; if (va != null && vb != null) return { a, va, vb }; }
    return null;
  };
  const fuenteTxt = `Fuente: UNESCO-UIS, descarga masiva ODS 4 (nov-2026), serie ${s.id} y sus desagregaciones; licencia CC BY-SA 3.0 IGO (las cifras derivadas se comparten con la misma licencia). Cálculo de las brechas: observatorio.`;
  const selD = el("select", { onchange: (ev) => { S.desag = ev.target.value; S.anio = "u"; vistaLatam(); } }, ...s.desagregaciones.map((k) => el("option", { value: k, text: B.desagregaciones[k].nombre })));
  selD.value = S.desag;
  const selA = el("select", { onchange: (ev) => { S.anio = ev.target.value === "u" ? "u" : +ev.target.value; vistaLatam(); } },
    el("option", { value: "u", text: "Último dato de cada país" }), ...[...aniosPar].reverse().map((a) => el("option", { value: a, text: a })));
  selA.value = String(S.anio);
  c.append(el("h4", { class: "sec", text: "Brechas dentro de cada país" }),
    el("p", { class: "nota", text: "Diferencias entre grupos de un mismo país (quintil de riqueza, zona, sexo, nivel socioeconómico, lengua, origen migrante, discapacidad) en las series del UIS: competencia mínima (ODS 4.1.1), finalización (4.1.2), fuera de la escuela y otras. Las de encuestas de hogares pueden venir de una encuesta distinta cada año: el tooltip y la tabla muestran el año y la fuente de cada dato. Toque una barra para elegir el país." }),
    el("div", { class: "filtros caja" },
      el("label", {}, "Serie ", selectorIndicadores(B.series, S.serie, (v) => { S.serie = v; S.anio = "u"; vistaLatam(); })),
      el("label", {}, "Grupos ", selD), el("label", {}, "Año ", selA)));
  const g = el("div", { class: "grid2" });
  c.append(g);
  // (1) brecha por país, con el país elegido resaltado
  const filas = porNombre.map((k) => {
    const p = parDe(k);
    if (!p) return null;
    const f = org(k, p.a), bj = baja(ga, k, p.a) || baja(gb, k, p.a);
    return { id: k, nombre: PAI[k], valor: p.va - p.vb, destacado: k === E.pais, a: p.a, va: p.va, vb: p.vb, f, bj,
      nota: `${p.a} · ${nG(ga)}: ${fV(p.va)} · ${nG(gb)}: ${fV(p.vb)}${f ? ` · ${f}` : ""}${bj ? " · baja confiabilidad (25–49 observaciones)" : ""}` };
  }).filter(Boolean).sort((a, b) => b.valor - a.valor);
  const sinPais = !filas.some((x) => x.id === E.pais);
  let F = G.figura(g, { titulo: `Brecha ${DZ.brecha_texto} · ${s.nombre}`,
    subtitulo: `Puntos porcentuales (pp) · ${anioTxt} · ${filas.length} de 20 países con los dos grupos el mismo año · positivo = valor más alto en «${nG(ga)}»${s.mejor === "bajo" ? " (en esta serie, menos es mejor)" : ""} · resaltado: ${nom(E.pais)}${sinPais ? " (sin dato)" : ""} · año y fuente de cada país en el tooltip y en la tabla`, fuente: fuenteTxt });
  if (filas.length) {
    G.barras(F, { datos: filas, divergente: true, fmtV: fB, alFila: 18, anchoEtq: 150, onClick: (x) => { E.pais = x.id; vistaLatam(); } });
    F.vistaTabla.replaceChildren(G.tabla([{ nombre: "País" }, { nombre: "Brecha (pp)", num: true }, { nombre: "Año" }, { nombre: nG(ga), num: true }, { nombre: nG(gb), num: true }, { nombre: "Fuente del dato" }],
      filas.map((x) => [x.nombre, fB(x.valor), x.a, fV(x.va), fV(x.vb), (x.f || "—") + (x.bj ? " (baja confiabilidad)" : "")])));
  } else F.cuerpo.append(el("p", { class: "nota", text: "Ningún país tiene los dos grupos en el periodo elegido." }));
  // (2) el país elegido con todos sus grupos
  const grupos = ["T", ...Object.keys(DZ.grupos)];
  const p0 = parDe(E.pais);
  const anioP = p0?.a ?? (S.anio !== "u" ? +S.anio : Math.max(-Infinity, ...grupos.slice(1).flatMap((gr) => Object.keys(V[gr] || {}).filter((a) => V[gr][a][E.pais] != null).map(Number))));
  const datosP = isFinite(anioP) ? grupos.filter((gr) => V[gr]?.[anioP]?.[E.pais] != null)
    .map((gr) => ({ nombre: nG(gr), valor: V[gr][anioP][E.pais], destacado: gr === ga || gr === gb, nota: `${anioP}${baja(gr, E.pais, anioP) ? " · baja confiabilidad (25–49 observaciones)" : ""}` })) : [];
  const fP = isFinite(anioP) ? org(E.pais, anioP) : "";
  F = G.figura(g, { titulo: `${nom(E.pais)}: ${s.nombre.toLowerCase()} por ${DZ.nombre.toLowerCase()}${isFinite(anioP) ? ` · ${anioP}` : ""}`,
    subtitulo: datosP.length ? `${s.unidad} · todos los grupos publicados para ese año; resaltados, los dos de la brecha${fP ? ` · fuente del dato: ${fP}` : ""} · el UIS no publica el tamaño de muestra` : `${nom(E.pais)} no tiene datos de esta serie por ${DZ.nombre.toLowerCase()}; elija otro país en el gráfico de la izquierda o en el selector de arriba.`,
    fuente: fuenteTxt });
  if (datosP.length) {
    G.barras(F, { datos: datosP, fmtV: fV, alFila: 22, anchoEtq: 170 });
    F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Grupo" }, { nombre: s.unidad.startsWith("%") ? "%" : "Valor", num: true }, { nombre: "Año" }, { nombre: "Fuente del dato" }],
      datosP.map((x) => [x.nombre, fV(x.valor), x.nota, fP || "—"])));
  }
  // (3) evolución en el país elegido: los dos grupos de la brecha y el total (3 colores de serie)
  const trio = [[ga, T.serie[0]], ["T", T.serie[1]], [gb, T.serie[2]]].filter(([gr]) => V[gr]);
  const aniosP = [...new Set(trio.flatMap(([gr]) => Object.keys(V[gr]).filter((a) => V[gr][a][E.pais] != null).map(Number)))].sort((a, b) => a - b);
  if (aniosP.length > 1) {
    F = G.figura(g, { titulo: `${nom(E.pais)}: evolución por ${DZ.nombre.toLowerCase()} · ${s.nombre}`,
      subtitulo: `${s.unidad} · ${aniosP[0]}–${aniosP.at(-1)}, ${aniosP.length} años con dato${S.desag === "quintil" ? " · quintil 1 = 20 % más pobre, quintil 5 = 20 % más rico" : ""} · cada año puede venir de una encuesta o prueba distinta (ver la tabla): los saltos pueden reflejar cambios de fuente`, fuente: fuenteTxt });
    G.lineas(F, { series: trio.map(([gr, col]) => ({ nombre: nG(gr).replace(/ \(.*\)$/, ""), color: col, puntos: aniosP.map((a) => ({ x: a, y: V[gr][a]?.[E.pais] ?? null })).filter((p) => p.y != null) })), yFmt: fV, yCero: true });
    F.vistaTabla.replaceChildren(G.tabla([{ nombre: "Año" }, ...trio.map(([gr]) => ({ nombre: nG(gr), num: true })), { nombre: "Fuente del dato" }],
      aniosP.map((a) => [a, ...trio.map(([gr]) => fV(V[gr][a]?.[E.pais] ?? null)), org(E.pais, a) || "—"])));
  }
  c.append(el("p", { class: "nota", text: `${s.nombre}: ${s.descripcion}` }));
}

// PISA para el Desarrollo 2017 (latam/regional.json → pisad; BID-CIMA, CC BY 4.0) y PISA de los mismos países (latam/valores.json)
function seccionPisaD(c, { E, R, PAI, nom, vals }) {
  const P = R.pisad;
  if (!P?.medias?.length) return;
  const S = (E.pd ||= {});
  if (!P.areas[S.area]) S.area = "MAT";
  if (!P.desagregaciones[S.desag]) S.desag = "quintil";
  const A = S.area, nA = P.areas[A].toLowerCase(), D = P.desagregaciones[S.desag], [ga, gb] = D.brecha;
  const nP = (k) => PAI[k] || P.agregados?.[k] || k, nG = (g) => P.grupos[g] || g;
  const med = {}, bajo = {};
  P.medias.forEach(([k, a, g, m, ee]) => (((med[k] ||= {})[a] ||= {})[g] = { m, ee }));
  P.bajo_nivel2.forEach(([k, a, g, p, ee]) => (((bajo[k] ||= {})[a] ||= {})[g] = { p, ee }));
  const enPD = P.paises.includes(E.pais), claves = [...P.paises, ...Object.keys(P.agregados || {})];
  const dest = (k) => enPD && (k === E.pais || !!P.agregados?.[k]);
  const fuenteTxt = `Fuente: ${P.fuente}; licencia CC BY 4.0. Validado contra la OCDE (matemáticas: Guatemala 334, Honduras 343, Paraguay 326, Ecuador 377).`;
  const ee = (x) => (x?.ee != null ? `error estándar ${fmtN(x.ee, 1)}` : "");
  const selAr = el("select", { onchange: (ev) => { S.area = ev.target.value; vistaLatam(); } }, ...Object.entries(P.areas).map(([k, n]) => el("option", { value: k, text: n })));
  selAr.value = A;
  const selG = el("select", { onchange: (ev) => { S.desag = ev.target.value; vistaLatam(); } }, ...Object.entries(P.desagregaciones).map(([k, x]) => el("option", { value: k, text: x.nombre })));
  selG.value = S.desag;
  c.append(el("h4", { class: "sec", text: `PISA para el Desarrollo ${P.ciclo}` }),
    el("p", { class: "nota", text: `Ecuador, Guatemala, Honduras y Paraguay aplicaron en ${P.ciclo} la versión de PISA para países de ingreso medio (estudiantes de 15 años en 7.º grado o más), en la escala de PISA. Panamá solo participó en el componente fuera de la escuela, que no es comparable y no se incluye.` }),
    el("div", { class: "filtros caja" }, el("label", {}, "Área ", selAr), el("label", {}, "Grupos ", selG)));
  const g = el("div", { class: "grid2" });
  c.append(g);
  const resaltado = enPD ? `resaltados: ${nom(E.pais)} y el promedio simple de los cuatro países` : `${nom(E.pais)} no participó en PISA-D`;
  // (1) medias y (2) % bajo el nivel 2
  const fil1 = claves.filter((k) => med[k]?.[A]?.T).map((k) => ({ id: k, nombre: nP(k), valor: med[k][A].T.m, destacado: dest(k), nota: [ee(med[k][A].T), bajo[k]?.[A]?.T ? `bajo el nivel 2: ${fmtN(bajo[k][A].T.p, 1)} %` : ""].filter(Boolean).join(" · ") }))
    .sort((a, b) => b.valor - a.valor);
  let F = G.figura(g, { titulo: `Puntaje medio en ${nA} · PISA-D ${P.ciclo}`, subtitulo: `Escala PISA (media OCDE ≈ 500) · ${P.paises.length} países · ${resaltado} · CIMA no publica el n de estudiantes`, fuente: fuenteTxt });
  G.barras(F, { datos: fil1, fmtV: (x) => fmtN(x, 0), anchoEtq: 190, onClick: (x) => { if (PAI[x.id]) { E.pais = x.id; vistaLatam(); } } });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "País" }, { nombre: "Puntaje", num: true }, { nombre: "Error estándar", num: true }, { nombre: "% bajo el nivel 2", num: true }],
    fil1.map((x) => [x.nombre, fmtN(x.valor, 1), fmtN(med[x.id][A].T.ee, 1), fmtN(bajo[x.id]?.[A]?.T?.p, 1)])));
  const fil2 = claves.filter((k) => bajo[k]?.[A]?.T).map((k) => ({ id: k, nombre: nP(k), valor: bajo[k][A].T.p, destacado: dest(k), nota: ee(bajo[k][A].T) })).sort((a, b) => b.valor - a.valor);
  F = G.figura(g, { titulo: `Bajo el nivel 2 en ${nA} · PISA-D ${P.ciclo}`, subtitulo: `% de estudiantes que no alcanzan el nivel mínimo de competencia de PISA (ODS 4.1.1) · ${resaltado}`, fuente: fuenteTxt });
  G.barras(F, { datos: fil2, fmtV: (x) => fmtN(x, 1) + " %", anchoEtq: 190, onClick: (x) => { if (PAI[x.id]) { E.pais = x.id; vistaLatam(); } } });
  F.vistaTabla.replaceChildren(G.tabla([{ nombre: "País" }, { nombre: "% bajo el nivel 2", num: true }, { nombre: "Error estándar", num: true }], fil2.map((x) => [x.nombre, fmtN(x.valor, 1), fmtN(bajo[x.id][A].T.ee, 1)])));
  // (3) brecha por grupo y (4) todos los grupos de cada país
  const fil3 = P.paises.filter((k) => med[k]?.[A]?.[ga] && med[k]?.[A]?.[gb]).map((k) => {
    const a = med[k][A][ga], b = med[k][A][gb];
    return { id: k, nombre: nP(k), valor: a.m - b.m, destacado: k === E.pais, nota: `${nG(ga)}: ${fmtN(a.m)} · ${nG(gb)}: ${fmtN(b.m)}`, a, b };
  }).sort((x, y) => y.valor - x.valor);
  if (fil3.length) {
    F = G.figura(g, { titulo: `Brecha ${D.brecha_texto} · ${nA} · PISA-D ${P.ciclo}`, subtitulo: `Puntos de la escala PISA · positivo = puntaje más alto en «${nG(ga)}» · ${fil3.length} países${enPD ? ` · resaltado: ${nom(E.pais)}` : ""}`, fuente: fuenteTxt });
    G.barras(F, { datos: fil3, divergente: true, fmtV: (x) => conSigno(x, (y) => fmtN(y)) + " pts", anchoEtq: 150, onClick: (x) => { E.pais = x.id; vistaLatam(); } });
    F.vistaTabla.replaceChildren(G.tabla([{ nombre: "País" }, { nombre: "Brecha (puntos)", num: true }, { nombre: nG(ga), num: true }, { nombre: nG(gb), num: true }, { nombre: `% bajo el nivel 2 · ${nG(ga)}`, num: true }, { nombre: `% bajo el nivel 2 · ${nG(gb)}`, num: true }],
      fil3.map((x) => [x.nombre, conSigno(x.valor, (y) => fmtN(y, 1)), fmtN(x.a.m, 1), fmtN(x.b.m, 1), fmtN(bajo[x.id]?.[A]?.[ga]?.p, 1), fmtN(bajo[x.id]?.[A]?.[gb]?.p, 1)])));
  }
  const gruposD = Object.keys(P.grupos).filter((gr) => gr !== "T" && P.paises.some((k) => med[k]?.[A]?.[gr]) && (S.desag === "quintil" ? /^Q/.test(gr) : D.brecha.includes(gr)));
  if (gruposD.length > 1) {
    F = G.figura(g, { titulo: `Puntaje en ${nA} por ${D.nombre.toLowerCase()} · PISA-D ${P.ciclo}`, subtitulo: "Cada celda es un país y un grupo; pase el cursor para ver el puntaje · se rotulan el mínimo y el máximo", fuente: fuenteTxt });
    const qn = S.desag === "quintil";  // columnas cortas (Q1…Q5) para que quepan en móvil
    G.mapaCalor(F, { filas: P.paises.map(nP), columnas: gruposD.map((gr) => (qn ? gr : nG(gr))), valores: P.paises.map((k) => gruposD.map((gr) => med[k]?.[A]?.[gr]?.m ?? null)), fmtV: (x) => fmtN(x, 0), tituloFilas: "País", tituloColumnas: qn ? "Quintil socioeconómico (Q1 = más bajo)" : D.nombre });
    const svgC = F.cuerpo.querySelector("svg"); if (svgC) svgC.style.maxWidth = "720px";
  }
  // (5) PISA-D 2017 junto a PISA de los mismos países (y Panamá), con la advertencia de comparabilidad
  const filasC = [...P.paises, ...(PAI.PAN ? ["PAN"] : [])];
  const pv = vals[`pisa_${A.toLowerCase()}`] || {};
  const ciclosC = [...new Set([P.ciclo, ...Object.keys(pv).map(Number).filter((a) => filasC.some((k) => pv[a]?.[k] != null))])].sort((a, b) => a - b);
  const valorC = (k, a) => (a === P.ciclo ? med[k]?.[A]?.T?.m ?? null : pv[a]?.[k] ?? null);
  F = G.figura(g, { titulo: `PISA-D ${P.ciclo} y PISA de los mismos países · ${nA}`,
    subtitulo: `Puntaje medio por ciclo (escala PISA) · gris = no participó · la misma escala no garantiza comparabilidad plena: PISA-D fue en papel y con ítems más fáciles, PISA 2022–2025 en computador, y la cobertura de los jóvenes de 15 años en 7.º grado o más cambia entre ciclos · Panamá: PISA, sin PISA-D escolar`,
    fuente: `Fuente: PISA-D ${P.ciclo}: ${P.fuente} (CC BY 4.0). PISA: OCDE, cálculo del observatorio (latam/valores.json).` });
  G.mapaCalor(F, { filas: filasC.map(nP), columnas: ciclosC.map(String), valores: filasC.map((k) => ciclosC.map((a) => valorC(k, a))), fmtV: (x) => fmtN(x, 0), tituloFilas: "País", tituloColumnas: `Ciclo (${P.ciclo} = PISA-D; los demás, PISA)` });
  const svgC = F.cuerpo.querySelector("svg"); if (svgC) svgC.style.maxWidth = "720px";
  listaNotas(c, "Notas de PISA para el Desarrollo", P.notas);
}

async function vistaPaises() {
  const c = $("#c-paises"), P = estado.pais;
  if (!c.childElementCount) c.replaceChildren(el("p", { class: "cargando", text: "Cargando…" }));
  const metas = await Promise.all(PAISES_ESPEJO.map(([k]) => cargar(`paises/${k}/meta.json`)));
  const disp = PAISES_ESPEJO.filter((_, i) => metas[i]);
  if (disp.length && !disp.some(([k]) => k === P.c)) P.c = disp[0][0];
  const [meta, geo, inds, vals, anal, compCol] = disp.length ? await Promise.all([...["meta", "geo", "indicadores", "valores", "analisis"].map((a) => cargar(`paises/${P.c}/${a}.json`)), cargar("colombia_comparables.json")]) : [];
  if (estado.vista !== "paises") return;
  cabecera(c, "Otros países", "Datos abiertos nacionales de países con información parecida a la de Colombia, al nivel territorial más fino disponible. Las pruebas nacionales no son comparables entre países: compare relaciones (brechas, correlaciones, concentración territorial), no puntajes.");
  if (!disp.length || !meta || !geo || !inds || !vals) { c.append(el("p", { class: "nota", text: "Los paquetes de países aún no se han generado (scripts/20–23)." })); return; }
  const T = G.tokens();
  c.append(el("div", { class: "filtros caja" }, el("span", { class: "nota", text: "País" }),
    el("div", { class: "seg", role: "group", "aria-label": "País" }, ...disp.map(([k, n]) => el("button", { type: "button", "aria-pressed": String(k === P.c), text: n,
      onclick: () => { P.c = k; P.ind = P.anio = P.x = null; history.replaceState(null, "", `#paises?c=${k}`); vistaPaises(); } })))));
  c.append(el("h2", { text: `${meta.nombre}${meta.ocde ? " · OCDE" : ""}` }), el("p", { class: "lead", text: meta.resumen || "" }));
  if (meta.nacional?.length) c.append(el("div", { class: "tiles" }, ...meta.nacional.map((t) => G.tile({ etiqueta: t.etiqueta, valor: t.valor, nota: t.nota || "" }))));
  // indicador y año
  if (!inds.some((m) => m.id === P.ind)) P.ind = (inds.find((m) => /_(media|prom)$/.test(m.id)) || inds[0]).id;  // por defecto, el promedio de la prueba más parecida a Saber 11
  const m = inds.find((x) => x.id === P.ind);
  if (!m.anios.includes(P.anio)) P.anio = m.anios.at(-1);
  c.append(el("div", { class: "filtros caja", style: "margin-top:12px" },
    el("label", {}, "Indicador ", selectorIndicadores(inds, P.ind, (x) => { P.ind = x; P.anio = null; vistaPaises(); })),
    el("label", {}, "Año ", selectorAnios(m.anios, P.anio, (x) => { P.anio = x; vistaPaises(); }))));
  const feats = topojson.feature(geo, geo.objects.unidades).features;
  const bordes = geo.objects.padres ? topojson.feature(geo, geo.objects.padres).features : [];
  const idDe = (f) => f.properties.id;
  const nombres = Object.fromEntries(feats.map((f) => [f.properties.id, f.properties.p ? `${f.properties.n} (${f.properties.p})` : f.properties.n]));
  const v = vals[m.id]?.[P.anio] || {};
  const U = meta.unidad_plural || "unidades";
  const g = el("div", { class: "grid2" });
  c.append(g);
  figuraCoropleta(g, { titulo: `${m.nombre} · ${P.anio}`, subtitulo: `${m.descripcion || ""} Unidad: ${m.unidad}. ${fmtN(Object.keys(v).length)} ${U} con dato.`, fuente: `Fuente: ${m.fuente}.`,
    features: feats, bordes, idDe, nombres, valores: v, m, unidades: U, proyeccion: meta.proyeccion });
  // resumen y extremos
  const arr = Object.values(v).filter((x) => x != null).sort((a, b) => a - b);
  const Fx = G.figura(g, { titulo: `Distribución entre ${U}`, subtitulo: `${m.nombre} · ${P.anio}`, fuente: `Fuente: ${m.fuente}.` });
  if (arr.length && !m.categorias) {
    Fx.cuerpo.append(tilesDos(G.tile({ etiqueta: "Mediana", valor: fmtM(m, cuantil(arr, 0.5)), nota: `entre ${fmtN(arr.length)} ${U}` }),
      G.tile({ etiqueta: "Rango típico (10 %–90 %)", valor: `${fmtM(m, cuantil(arr, 0.1))} – ${fmtM(m, cuantil(arr, 0.9))}` })));
    const filasO = Object.entries(v).filter(([, x]) => x != null).sort((a, b) => b[1] - a[1]);
    [["Valores más altos", filasO.slice(0, 10)], ["Valores más bajos", filasO.slice(-10).reverse()]].forEach(([t, l]) => {
      Fx.cuerpo.append(el("h4", { class: "sec", text: t }), G.tabla([{ nombre: meta.unidad || "Unidad" }, { nombre: m.unidad?.startsWith("%") ? "%" : "Valor", num: true }], l.map(([k, x]) => [nombres[k] || k, fmtM(m, x)])));
    });
    Fx.vistaTabla.replaceChildren(G.tabla([{ nombre: meta.unidad || "Unidad" }, { nombre: "Valor", num: true }], filasO.map(([k, x]) => [nombres[k] || k, fmtM(m, x)])));
  }
  // agrupaciones espaciales y explorador
  if (!m.categorias && arr.length >= 20) {
    const V = vecinosDe(`pais-${P.c}`, geo, "unidades", (gg) => gg.properties.id);
    const r = figuraLisaGen(g, { m, anio: P.anio, features: feats, bordes, valores: v, V, idDe, nombreDe: (k) => nombres[k] || k, unidades: U, proyeccion: meta.proyeccion });
    if (!r) g.append(el("p", { class: "nota", text: "No hay suficientes unidades vecinas con dato para el análisis espacial." }));
  }
  const num = inds.filter((x) => !x.categorias);
  if (num.length > 1 && !m.categorias) {
    if (!num.some((x) => x.id === P.x) || P.x === m.id) P.x = (num.find((x) => x.id !== m.id && /socioecon|pobreza|vulnerab|ips|ses/i.test(x.tema + x.nombre)) || num.find((x) => x.id !== m.id)).id;
    const mx = num.find((x) => x.id === P.x), ax = mx.anios.at(-1), vx = vals[mx.id]?.[ax] || {};
    const pts = Object.keys(v).filter((k) => v[k] != null && vx[k] != null).map((k) => ({ id: k, nombre: nombres[k] || k, x: vx[k], y: v[k], grupo: "u" }));
    if (pts.length >= 5) {
      const F = G.figura(g, { titulo: `${m.nombre} (${P.anio}) frente a ${mx.nombre} (${ax})`, subtitulo: `Cada punto es una unidad (${U}) · r de Pearson = ${fmtN(pearson(pts), 2)}, Spearman = ${fmtN(spearman(pts), 2)}, ${fmtN(pts.length)} ${U}`, fuente: `Fuentes: ${m.fuente}; ${mx.fuente}.` });
      const sx = selectorIndicadores(num.filter((x) => x.id !== m.id), P.x, (x) => { P.x = x; vistaPaises(); });
      F.fig.querySelector(".fig-cab > div").append(el("label", { class: "nota" }, "Eje horizontal ", sx));
      G.dispersion(F, { puntos: pts, grupos: [{ id: "u", nombre: U, color: T.serie[0] }], xEt: `${mx.nombre} (${mx.unidad})`, yEt: `${m.nombre} (${m.unidad})`, xFmt: (x) => fmtM(mx, x), yFmt: (x) => fmtM(m, x), etiquetaPunto: meta.unidad || "Unidad" });
    }
  }
  // análisis del paquete
  if (anal?.length) {
    c.append(el("h4", { class: "sec", text: "Análisis" }));
    const ga = el("div", { class: "grid2" });
    c.append(ga);
    anal.forEach((a) => figuraAnalisis(ga, a));
  }
  // comparación con Colombia
  if (meta.metricas_comparables?.length) {
    c.append(el("h4", { class: "sec", text: `Equidad: ${meta.nombre} frente a Colombia` }));
    figurasComparables(c, [{ nombre: "Colombia", metricas: compCol || [], destacado: true }, { nombre: meta.nombre, metricas: meta.metricas_comparables }]);
  }
  listaNotas(c, "Qué se puede comparar con Colombia", meta.comparable_con_colombia);
  listaNotas(c, "Advertencias", meta.advertencias);
  if (meta.fuentes?.length) {
    c.append(el("h4", { class: "sec", text: "Fuentes" }));
    meta.fuentes.forEach((f) => c.append(el("p", { class: "nota" }, "• ", f.url ? el("a", { href: f.url, target: "_blank", rel: "noopener noreferrer", text: f.nombre }) : f.nombre,
      ` ${f.licencia ? "· " + f.licencia : ""} ${f.descargado ? "· descargado " + f.descargado : ""}`)));
  }
}

// ============================================================ DATOS Y FUENTES
function vistaDatos() {
  const c = $("#c-datos");
  cabecera(c, "Datos y fuentes", "Todos los indicadores del observatorio, con su fuente y años disponibles. Cada uno se puede descargar en CSV. Los datos se regeneran con los scripts del repositorio a partir de las fuentes oficiales.");
  const todos = [...D.indicadores.municipio, ...D.indicadores.etc];
  c.append(el("div", { style: "display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px" },
    el("button", { class: "boton", type: "button", text: "Panel municipal completo (CSV, último año de cada indicador)", onclick: () => {
      const lista = D.indicadores.municipio;
      const filas = [["cod_divipola", "municipio", "departamento", "etc_id", "pdet", ...lista.map((m) => `${m.id}_${m.anios.at(-1)}`)]];
      Object.values(MUN).forEach((m) => filas.push([m.cod, m.nombre, m.depto, m.etc, m.pdet || "", ...lista.map((mi) => valor(mi.id, mi.anios.at(-1), m.cod))]));
      descargarCSV("observatorio_panel_municipal.csv", filas);
    } })));
  const t = el("table", { class: "tabla" });
  t.append(el("thead", {}, el("tr", {}, ...["Indicador", "Tema", "Nivel", "Años", "Unidad", "Fuente", ""].map((h) => el("th", { text: h })))));
  const tb = el("tbody");
  todos.forEach((m) => tb.append(el("tr", {}, el("td", { text: m.nombre }), el("td", { text: m.tema }), el("td", { text: m.nivel === "etc" ? "Secretaría" : "Municipio" }),
    el("td", { text: m.anios.length > 1 ? `${m.anios[0]}–${m.anios.at(-1)}` : m.anios[0] }), el("td", { text: m.unidad }), el("td", { class: "nota", text: m.fuente }),
    el("td", {}, el("button", { class: "boton", type: "button", text: "CSV", onclick: () => {
      const filas = [[m.nivel === "etc" ? "etc_id" : "cod_divipola", "nombre", "anio", m.id]];
      m.anios.forEach((a) => Object.entries(VAL[m.nivel][m.id][a] || {}).forEach(([k, v]) => filas.push([k, m.nivel === "etc" ? ETC[k]?.nombre : MUN[k]?.nombre, a, v])));
      descargarCSV(`${m.id}.csv`, filas);
    } })))));
  t.append(tb);
  const fig = el("div", { class: "fig", style: "overflow:auto" }, t);
  c.append(fig);
  c.append(el("h4", { class: "sec", text: "Advertencias metodológicas principales" }));
  [
    "Saber 11 en datos.gov.co trae duplicados exactos en calendario A: se eliminan antes de contar y de promediar.",
    "Desde 2020, la primera aplicación del año (calendario B) incluye colegios de calendario A; las comparaciones usan calendario A, que coincide con las cifras oficiales del ICFES.",
    "Los datos abiertos de Saber 11 por estudiante llegan a 2022 (sin calendario A de 2021); las series por secretaría 2016–2025 son las oficiales del ICFES.",
    "El IPM municipal es el de fuente censal 2018, no comparable con el IPM de la Encuesta de Calidad de Vida.",
    "Los porcentajes del Sisbén son sobre las personas registradas, no sobre toda la población.",
    "Las tasas del MEN (cobertura, deserción) dependen de las proyecciones de población del DANE; los agregados nacionales y por secretaría se ponderan por población de 5 a 16 años.",
    "La ficha de cada municipio usa el municipio de ubicación del colegio, no el de residencia del estudiante.",
  ].forEach((t2) => c.append(el("p", { class: "nota", text: "• " + t2 })));
  c.append(el("p", { class: "nota", text: "Cada indicador muestra su fuente y su método. Las tablas se reconstruyen con procesos reproducibles a partir de datos abiertos oficiales (un inventario de 2.530 conjuntos de datos.gov.co y 92 fuentes externas)." }));
  c.append(el("h4", { class: "sec", text: "Licencias y atribución" }));
  [
    "Colombia: ICFES, MEN, DANE, DNP, ICBF, MinTIC y Unidad para las Víctimas, datos abiertos (datos.gov.co y publicaciones oficiales).",
    "PISA: OCDE, cálculos propios con los microdatos públicos. Indicadores por país: Banco Mundial y UNESCO-UIS (CC BY 4.0). Mapa mundial: Natural Earth (dominio público).",
    "América Latina: Banco Mundial, Indicadores del Desarrollo Mundial, Índice de Capital Humano y EdStats (CC BY 4.0), con la fuente original de cada serie (casi siempre el Instituto de Estadística de la UNESCO); PISA y ERCE, cálculos propios. Brechas e indicadores del UIS (descarga masiva ODS 4): CC BY-SA 3.0 IGO, las cifras derivadas se comparten con la misma licencia. PISA para el Desarrollo 2017: BID-CIMA (CC BY 4.0).",
    "Regiones del mundo: Global Data Lab (IDH subnacional v10.2) y polígonos de la capa del PNUD en GeoHub, de uso no comercial citando la fuente; base regional de educación de la OCDE.",
    "Saber 3.º, 5.º y 9.º: informes nacionales del ICFES (uso académico citando la fuente, sin fines de lucro). ERCE y TERCE: UNESCO-OREALC/LLECE, bases de datos públicas.",
    "Chile: Mineduc, Agencia de Calidad de la Educación, DEMRE, JUNAEB, INE y Ministerio de Desarrollo Social; comunas de geoBoundaries (CC BY 4.0). Brasil: INEP e IBGE. Francia: DEPP-MENJ e INSEE (Licence Ouverte 2.0).",
    "Argentina: Secretaría de Educación (Aprender, Relevamiento Anual), INDEC; provincias de Natural Earth. México: INEE y SEP (PLANEA), CONEVAL, INEGI. Perú: UMC-Minedu (ENLA/ECE), INEI; regiones de geoBoundaries (CC BY 3.0 IGO). Paraguay: MEC-INEE (SNEPE) y MEC (CC BY 4.0), INE (Licencia de Uso de la Información Pública del Estado Paraguayo). República Dominicana: MINERD y ONE en datos.gob.do (ODbL 1.0: las cifras derivadas se comparten con la misma licencia), INABIE (PDDL), SIUBEN (registro social, con atribución), límites de la ONE vía OCHA (CC BY-IGO). Algunos archivos oficiales se tomaron de copias íntegras del Internet Archive porque los sitios originales ya no están disponibles.",
    "Las cifras de las pruebas de América Latina se contrastaron con el Explorador del Instituto de Evidencia Educativa (evidenciaeducativa.org); los valores publicados aquí son cálculos propios desde las fuentes oficiales.",
    "Estados Unidos no se publica en este sitio: la licencia del Stanford Education Data Archive (SEDA) exige permiso previo.",
    "Sitio sin fines comerciales, para investigación y consulta pública.",
  ].forEach((t2) => c.append(el("p", { class: "nota", text: "• " + t2 })));
}

const RENDER = { nacional: vistaNacional, brechas: vistaBrechas, secretarias: vistaSecretarias, explorar: vistaExplorar, mundo: vistaMundo, latam: vistaLatam, paises: vistaPaises, investigar: vistaInvestigar, datos: vistaDatos };
leerHash();
mostrarVista();
