// Biblioteca mínima de gráficos del observatorio (D3 global). Reglas: marcas finas, una sola escala Y,
// leyenda con 2+ series, etiquetas directas selectivas, tooltip en todo, vista de tabla en cada figura.
// Todo texto que viene de los datos se inserta con textContent (vía d3 .text()).

const fmtCache = {};
export function fmt(dec = 0) {
  return fmtCache[dec] ||= new Intl.NumberFormat("es-CO", { minimumFractionDigits: dec, maximumFractionDigits: dec });
}
export const fmtN = (v, dec = 0) => (v == null || !isFinite(v) ? "—" : fmt(dec).format(v));
export function compacto(v) {
  if (v == null || !isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1e6) return fmt(a >= 1e7 ? 0 : 1).format(v / 1e6) + " M";
  if (a >= 1e4) return fmt(0).format(v / 1e3) + " mil";
  return fmt(0).format(v);
}

export function tokens() {
  const cs = getComputedStyle(document.documentElement);
  const g = (n) => cs.getPropertyValue(n).trim();
  return {
    surface: g("--surface-1"), ink: g("--text-primary"), ink2: g("--text-secondary"), grid: g("--grid"), axis: g("--axis"),
    deemph: g("--deemph"), nodata: g("--nodata"), sel: g("--select"),
    serie: [g("--series-1"), g("--series-2"), g("--series-3")],
    seq: g("--seq").split(",").map((s) => s.trim()), ord: g("--ord").split(",").map((s) => s.trim()),
    divNeg: g("--div-neg"), divPos: g("--div-pos"), divMid: g("--div-mid"),
    div: g("--div").split(",").map((s) => s.trim()),
  };
}

// ---------- tooltip único
let tipEl;
function tip() {
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.className = "tooltip";
    tipEl.setAttribute("role", "status");
    document.body.appendChild(tipEl);
  }
  return tipEl;
}
export function mostrarTip(ev, titulo, filas) {
  const t = tip();
  t.replaceChildren();
  if (titulo) {
    const h = document.createElement("div");
    h.className = "tt-tit";
    h.textContent = titulo;
    t.appendChild(h);
  }
  for (const f of filas) {
    const r = document.createElement("div");
    r.className = "tt-fila";
    if (f.color) {
      const k = document.createElement("span");
      k.className = "tt-key";
      k.style.background = f.color;
      r.appendChild(k);
    }
    const v = document.createElement("b");
    v.textContent = f.valor;
    r.appendChild(v);
    if (f.nombre) {
      const n = document.createElement("span");
      n.className = "tt-nom";
      n.textContent = f.nombre;
      r.appendChild(n);
    }
    t.appendChild(r);
  }
  t.style.display = "block";
  const x = ev.clientX ?? ev.target.getBoundingClientRect().right;
  const y = ev.clientY ?? ev.target.getBoundingClientRect().top;
  const w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = Math.min(window.innerWidth - w - 8, x + 14) + "px";
  t.style.top = Math.min(window.innerHeight - h - 8, y + 14) + "px";
}
export function ocultarTip() { if (tipEl) tipEl.style.display = "none"; }

// ---------- tabla (gemela accesible de cada gráfico)
export function tabla(columnas, filas) {
  const t = document.createElement("table");
  t.className = "tabla";
  const thead = t.createTHead().insertRow();
  columnas.forEach((c) => {
    const th = document.createElement("th");
    th.textContent = c.nombre;
    if (c.num) th.className = "num";
    thead.appendChild(th);
  });
  const tb = t.createTBody();
  filas.forEach((f) => {
    const r = tb.insertRow();
    columnas.forEach((c, i) => {
      const td = r.insertCell();
      td.textContent = f[i] ?? "—";
      if (c.num) td.className = "num";
    });
  });
  return t;
}

// ---------- figura: título, cuerpo, conmutador de tabla, fuente
export function figura(cont, { titulo, subtitulo, fuente, ancho = "" }) {
  const fig = document.createElement("figure");
  fig.className = "fig " + ancho;
  const cab = document.createElement("div");
  cab.className = "fig-cab";
  const tt = document.createElement("div");
  const h = document.createElement("h3");
  h.textContent = titulo;
  tt.appendChild(h);
  if (subtitulo) {
    const p = document.createElement("p");
    p.className = "fig-sub";
    p.textContent = subtitulo;
    tt.appendChild(p);
  }
  const btn = document.createElement("button");
  btn.className = "btn-tabla";
  btn.type = "button";
  btn.textContent = "Ver tabla";
  btn.setAttribute("aria-pressed", "false");
  cab.append(tt, btn);
  const leyenda = document.createElement("div");
  leyenda.className = "leyenda";
  const cuerpo = document.createElement("div");
  cuerpo.className = "fig-cuerpo";
  const vistaTabla = document.createElement("div");
  vistaTabla.className = "fig-tabla";
  vistaTabla.hidden = true;
  fig.append(cab, leyenda, cuerpo, vistaTabla);
  if (fuente) {
    const f = document.createElement("figcaption");
    f.textContent = fuente;
    fig.appendChild(f);
  }
  btn.onclick = () => {
    const on = vistaTabla.hidden;
    vistaTabla.hidden = !on;
    cuerpo.hidden = on;
    leyenda.hidden = on;
    btn.textContent = on ? "Ver gráfico" : "Ver tabla";
    btn.setAttribute("aria-pressed", String(on));
  };
  cont.appendChild(fig);
  return { fig, cuerpo, leyenda, vistaTabla };
}

export function leyenda(el, items, tipo = "linea") { dibujarLeyenda(el, items, tipo); }
function dibujarLeyenda(el, items, tipo = "linea") {
  el.replaceChildren();
  if (items.length < 2) return;
  items.forEach((it) => {
    const s = document.createElement("span");
    s.className = "ley-item";
    const k = document.createElement("i");
    k.className = tipo === "linea" ? "ley-linea" : "ley-caja";
    k.style.background = it.color;
    const t = document.createElement("span");
    t.textContent = it.nombre;
    s.append(k, t);
    el.appendChild(s);
  });
}

// ---------- líneas: varias series sobre un eje Y; cursor que salta al año más cercano
export function lineas(F, { series, yFmt = (v) => fmtN(v, 1), xFmt = (v) => String(v), alto = 230, yCero = false, xDominio }) {
  const T = tokens();
  const { cuerpo, leyenda, vistaTabla } = F;
  cuerpo.replaceChildren();
  dibujarLeyenda(leyenda, series);
  const W = Math.max(280, cuerpo.clientWidth || 560);
  const xs = [...new Set(series.flatMap((s) => s.puntos.map((p) => p.x)))].sort((a, b) => a - b);
  const todos = series.flatMap((s) => s.puntos.map((p) => p.y)).filter((v) => v != null);
  const conEtiqueta = series.length <= 4;
  const m = { t: 10, r: conEtiqueta ? 112 : 16, b: 26, l: 46 };
  const x = d3.scaleLinear().domain(xDominio || d3.extent(xs)).range([m.l, W - m.r]);
  let [y0, y1] = d3.extent(todos);
  if (yCero) y0 = Math.min(0, y0);
  const pad = (y1 - y0) * 0.08 || 1;
  const y = d3.scaleLinear().domain([yCero ? y0 : y0 - pad, y1 + pad]).nice(5).range([alto - m.b, m.t]);
  const svg = d3.select(cuerpo).append("svg").attr("viewBox", `0 0 ${W} ${alto}`).attr("width", "100%").attr("role", "img")
    .attr("aria-label", series.map((s) => s.nombre).join(", "));
  svg.append("g").selectAll("line").data(y.ticks(5)).join("line").attr("x1", m.l).attr("x2", W - m.r)
    .attr("y1", (d) => y(d)).attr("y2", (d) => y(d)).attr("stroke", T.grid).attr("stroke-width", 1);
  svg.append("g").selectAll("text").data(y.ticks(5)).join("text").attr("class", "eje").attr("x", m.l - 6).attr("y", (d) => y(d))
    .attr("dy", "0.32em").attr("text-anchor", "end").text((d) => yFmt(d));
  const paso = Math.ceil(xs.length / Math.max(2, Math.floor((W - m.l - m.r) / 46)));
  const marcas = xs.filter((d, i) => i % paso === 0);
  if (marcas.at(-1) !== xs.at(-1)) { if (x(xs.at(-1)) - x(marcas.at(-1)) < 34) marcas.pop(); marcas.push(xs.at(-1)); }
  svg.append("g").selectAll("text").data(marcas).join("text").attr("class", "eje")
    .attr("x", (d) => x(d)).attr("y", alto - 8).attr("text-anchor", "middle").text((d) => xFmt(d));
  svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", alto - m.b).attr("y2", alto - m.b).attr("stroke", T.axis);
  const linea = d3.line().defined((p) => p.y != null).x((p) => x(p.x)).y((p) => y(p.y));
  series.forEach((s) => {
    svg.append("path").attr("d", linea(s.puntos)).attr("fill", "none").attr("stroke", s.color).attr("stroke-width", s.ancho || 2)
      .attr("stroke-linejoin", "round").attr("stroke-linecap", "round");
    if (s.puntos.length <= 4)  // pocos puntos: marcar cada uno
      svg.append("g").selectAll("circle").data(s.puntos.filter((p) => p.y != null)).join("circle").attr("cx", (p) => x(p.x))
        .attr("cy", (p) => y(p.y)).attr("r", 4).attr("fill", s.color).attr("stroke", T.surface).attr("stroke-width", 2);
  });
  // etiquetas finales (solo si no chocan)
  const finales = series.map((s) => { const p = [...s.puntos].reverse().find((q) => q.y != null); return p && { s, p, yy: y(p.y) }; })
    .filter(Boolean).sort((a, b) => a.yy - b.yy);
  const chocan = finales.some((f, i) => i && f.yy - finales[i - 1].yy < 13);
  finales.forEach((f) => {
    svg.append("circle").attr("cx", x(f.p.x)).attr("cy", f.yy).attr("r", 4).attr("fill", f.s.color).attr("stroke", T.surface).attr("stroke-width", 2);
    if (conEtiqueta && !chocan)
      svg.append("text").attr("class", "etq").attr("x", x(f.p.x) + 8).attr("y", f.yy).attr("dy", "0.32em")
        .text(`${yFmt(f.p.y)} ${series.length > 1 ? f.s.nombre : ""}`.trim());
  });
  // cursor
  const cursor = svg.append("line").attr("y1", m.t).attr("y2", alto - m.b).attr("stroke", T.ink2).attr("stroke-width", 1).style("display", "none");
  const capa = svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", alto - m.t - m.b)
    .attr("fill", "transparent").attr("tabindex", 0).attr("aria-label", "Recorrer los años con las flechas");
  let idx = xs.length - 1;
  const mostrar = (ev) => {
    const xv = xs[idx];
    cursor.attr("x1", x(xv)).attr("x2", x(xv)).style("display", null);
    mostrarTip(ev, xFmt(xv), series.map((s) => { const p = s.puntos.find((q) => q.x === xv); return { color: s.color, valor: p && p.y != null ? yFmt(p.y) : "sin dato", nombre: series.length > 1 ? s.nombre : "" }; }));
  };
  capa.on("pointermove", (ev) => { const [px] = d3.pointer(ev); idx = d3.leastIndex(xs, (a) => Math.abs(x(a) - px)); mostrar(ev); })
    .on("pointerleave blur", () => { cursor.style("display", "none"); ocultarTip(); })
    .on("focus", (ev) => mostrar(ev))
    .on("keydown", (ev) => { if (ev.key === "ArrowLeft") idx = Math.max(0, idx - 1); else if (ev.key === "ArrowRight") idx = Math.min(xs.length - 1, idx + 1); else return; ev.preventDefault(); mostrar(ev); });
  vistaTabla.replaceChildren(tabla([{ nombre: "Año" }, ...series.map((s) => ({ nombre: s.nombre, num: true }))],
    xs.map((xv) => [xFmt(xv), ...series.map((s) => { const p = s.puntos.find((q) => q.x === xv); return p && p.y != null ? yFmt(p.y) : "—"; })])));
}

// ---------- barras horizontales ordenadas (una serie). divergente: positivos/negativos alrededor de 0
function rutaBarra(x0, x1, yc, h) {  // extremo de datos redondeado 4px, base recta
  const r = Math.min(4, Math.abs(x1 - x0) / 2, h / 2), s = x1 >= x0 ? 1 : -1, t = yc - h / 2, b = yc + h / 2;
  return `M${x0},${t}H${x1 - s * r}Q${x1},${t} ${x1},${t + r}V${b - r}Q${x1},${b} ${x1 - s * r},${b}H${x0}Z`;
}
export function barras(F, { datos, fmtV = (v) => fmtN(v, 1), divergente = false, alFila = 20, anchoEtq = 170, onClick, dominio }) {
  const T = tokens();
  const { cuerpo, leyenda, vistaTabla } = F;
  cuerpo.replaceChildren();
  leyenda.replaceChildren();
  const W = Math.max(300, cuerpo.clientWidth || 560);
  const alto = datos.length * alFila + 8;
  const m = { l: anchoEtq, r: 64 };
  const ext = dominio || (divergente ? [Math.min(0, d3.min(datos, (d) => d.valor)), Math.max(0, d3.max(datos, (d) => d.valor))]
    : [Math.min(0, d3.min(datos, (d) => d.valor)), Math.max(0, d3.max(datos, (d) => d.valor))]);  // la base siempre es 0
  const izq = datos.some((d) => d.valor < 0) ? 52 : 0;  // espacio para la etiqueta de valor de las barras negativas
  const x = d3.scaleLinear().domain(ext).nice().range([m.l + izq, W - m.r]);
  const hayDest = datos.some((d) => d.destacado);
  const svg = d3.select(cuerpo).append("svg").attr("viewBox", `0 0 ${W} ${alto}`).attr("width", "100%").attr("role", "img");
  svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", alto).attr("stroke", T.axis);
  const g = svg.selectAll("g.fila").data(datos).join("g").attr("class", "fila").attr("transform", (d, i) => `translate(0,${i * alFila + 4})`);
  const h = Math.min(12, alFila - 6);
  g.append("text").attr("class", "eje").attr("x", m.l - 8).attr("y", alFila / 2).attr("dy", "0.32em").attr("text-anchor", "end")
    .text((d) => (d.nombre.length > 26 ? d.nombre.slice(0, 25) + "…" : d.nombre));
  g.append("path").attr("d", (d) => rutaBarra(x(0), x(d.valor), alFila / 2, h))
    .attr("fill", (d) => (hayDest && !d.destacado ? T.deemph : divergente ? (d.valor >= 0 ? T.divPos : T.divNeg) : T.serie[0]));
  g.append("text").attr("class", "etq").attr("y", alFila / 2).attr("dy", "0.32em")
    .attr("x", (d) => (d.valor >= 0 ? x(d.valor) + 6 : x(d.valor) - 6)).attr("text-anchor", (d) => (d.valor >= 0 ? "start" : "end"))
    .text((d) => fmtV(d.valor));
  g.append("rect").attr("x", 0).attr("width", W).attr("height", alFila).attr("fill", "transparent").style("cursor", onClick ? "pointer" : null)
    .on("pointermove", (ev, d) => mostrarTip(ev, d.nombre, [{ valor: fmtV(d.valor), nombre: d.nota || "" }]))
    .on("pointerleave", ocultarTip).on("click", (ev, d) => onClick && onClick(d));
  vistaTabla.replaceChildren(tabla([{ nombre: "Nombre" }, { nombre: "Valor", num: true }], datos.map((d) => [d.nombre, fmtV(d.valor)])));
}

// ---------- mapa de calor (filas × columnas), secuencial de un tono
export function mapaCalor(F, { filas, columnas, valores, n, fmtV = (v) => fmtN(v, 1), tituloFilas = "", tituloColumnas = "" }) {
  const T = tokens();
  const { cuerpo, leyenda, vistaTabla } = F;
  cuerpo.replaceChildren();
  const W = Math.max(300, Math.min(640, cuerpo.clientWidth || 560));
  const m = { l: 130, t: 30, r: 10, b: 10 };
  const cw = (W - m.l - m.r) / columnas.length, ch = 38;
  const alto = m.t + ch * filas.length + m.b;
  const plano = valores.flat().filter((v) => v != null);
  const [mn, mx] = d3.extent(plano);
  const color = d3.scaleSequential(d3.interpolateRgbBasis(T.seq)).domain([mn, mx]);
  const svg = d3.select(cuerpo).append("svg").attr("viewBox", `0 0 ${W} ${alto}`).attr("width", "100%").attr("role", "img");
  svg.append("text").attr("class", "eje").attr("x", m.l + (W - m.l - m.r) / 2).attr("y", 10).attr("text-anchor", "middle").text(tituloColumnas);
  columnas.forEach((c, j) => svg.append("text").attr("class", "eje").attr("x", m.l + cw * j + cw / 2).attr("y", m.t - 6).attr("text-anchor", "middle").text(c));
  filas.forEach((f, i) => svg.append("text").attr("class", "eje").attr("x", m.l - 8).attr("y", m.t + ch * i + ch / 2).attr("dy", "0.32em").attr("text-anchor", "end").text(f));
  filas.forEach((f, i) => columnas.forEach((c, j) => {
    const v = valores[i][j];
    const r = svg.append("rect").attr("x", m.l + cw * j + 1).attr("y", m.t + ch * i + 1).attr("width", cw - 2).attr("height", ch - 2)
      .attr("rx", 3).attr("fill", v == null ? T.nodata : color(v)).attr("tabindex", 0)
      .on("pointermove focus", (ev) => mostrarTip(ev, `${f} · ${c}`, [{ valor: fmtV(v), nombre: n ? `${fmtN(n[i][j])} estudiantes` : "" }]))
      .on("pointerleave blur", ocultarTip);
    if (v === mn || v === mx) {  // solo los extremos llevan rótulo
      const claro = d3.lab(color(v)).l > 60;
      svg.append("text").attr("x", m.l + cw * j + cw / 2).attr("y", m.t + ch * i + ch / 2).attr("dy", "0.32em").attr("text-anchor", "middle")
        .attr("class", "etq-celda").attr("fill", claro ? "#0b0b0b" : "#ffffff").style("pointer-events", "none").text(fmtV(v));
    }
  }));
  leyenda.replaceChildren();
  const l = document.createElement("div");
  l.className = "rampa-ley";
  l.innerHTML = `<span></span><i style="background:linear-gradient(90deg,${T.seq.join(",")})"></i><span></span>`;
  l.children[0].textContent = fmtV(mn);
  l.children[2].textContent = fmtV(mx);
  leyenda.appendChild(l);
  vistaTabla.replaceChildren(tabla([{ nombre: tituloFilas }, ...columnas.map((c) => ({ nombre: c, num: true }))],
    filas.map((f, i) => [f, ...columnas.map((c, j) => fmtV(valores[i][j]))])));
}

// ---------- dispersión con capa de vecino más cercano (Delaunay)
export function dispersion(F, { puntos, grupos, xEt, yEt, xFmt = (v) => fmtN(v, 1), yFmt = (v) => fmtN(v, 1), onClick, alto = 420, resaltado, etiquetaPunto = "Municipio" }) {
  const T = tokens();
  const { cuerpo, leyenda, vistaTabla } = F;
  cuerpo.replaceChildren();
  dibujarLeyenda(leyenda, grupos, "caja");
  const W = Math.max(300, cuerpo.clientWidth || 640);
  const m = { t: 12, r: 16, b: 40, l: 56 };
  const x = d3.scaleLinear().domain(d3.extent(puntos, (p) => p.x)).nice().range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain(d3.extent(puntos, (p) => p.y)).nice().range([alto - m.b, m.t]);
  const svg = d3.select(cuerpo).append("svg").attr("viewBox", `0 0 ${W} ${alto}`).attr("width", "100%").attr("role", "img")
    .attr("aria-label", `${yEt} frente a ${xEt}`);
  svg.append("g").selectAll("line").data(y.ticks(6)).join("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", (d) => y(d)).attr("y2", (d) => y(d)).attr("stroke", T.grid);
  svg.append("g").selectAll("text").data(y.ticks(6)).join("text").attr("class", "eje").attr("x", m.l - 6).attr("y", (d) => y(d)).attr("dy", "0.32em").attr("text-anchor", "end").text((d) => yFmt(d));
  svg.append("g").selectAll("text").data(x.ticks(7)).join("text").attr("class", "eje").attr("x", (d) => x(d)).attr("y", alto - m.b + 16).attr("text-anchor", "middle").text((d) => xFmt(d));
  svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", alto - m.b).attr("y2", alto - m.b).attr("stroke", T.axis);
  svg.append("text").attr("class", "eje").attr("x", (m.l + W - m.r) / 2).attr("y", alto - 4).attr("text-anchor", "middle").text(xEt);
  svg.append("text").attr("class", "eje").attr("transform", `translate(12,${(m.t + alto - m.b) / 2}) rotate(-90)`).attr("text-anchor", "middle").text(yEt);
  // recta de mínimos cuadrados
  const mx = d3.mean(puntos, (p) => p.x), my = d3.mean(puntos, (p) => p.y);
  const b = d3.sum(puntos, (p) => (p.x - mx) * (p.y - my)) / d3.sum(puntos, (p) => (p.x - mx) ** 2);
  const [xa, xb] = x.domain();
  svg.append("line").attr("x1", x(xa)).attr("x2", x(xb)).attr("y1", y(my + b * (xa - mx))).attr("y2", y(my + b * (xb - mx)))
    .attr("stroke", T.ink2).attr("stroke-width", 1.5).attr("clip-path", null);
  const color = Object.fromEntries(grupos.map((g) => [g.id, g.color]));
  const orden = [...puntos].sort((a, b2) => (a.grupo === grupos[0].id ? -1 : 1) - (b2.grupo === grupos[0].id ? -1 : 1));
  svg.append("g").selectAll("circle").data(orden).join("circle").attr("cx", (p) => x(p.x)).attr("cy", (p) => y(p.y)).attr("r", 4)
    .attr("fill", (p) => color[p.grupo]).attr("stroke", T.surface).attr("stroke-width", 1.5).attr("fill-opacity", 0.85);
  const anillo = svg.append("circle").attr("r", 7).attr("fill", "none").attr("stroke", T.ink).attr("stroke-width", 2).style("display", "none");
  if (resaltado) {
    const p = puntos.find((q) => q.id === resaltado);
    if (p) {
      svg.append("circle").attr("cx", x(p.x)).attr("cy", y(p.y)).attr("r", 7).attr("fill", "none").attr("stroke", T.sel).attr("stroke-width", 2.5);
      const der = x(p.x) < W - m.r - 90;
      svg.append("text").attr("class", "etq").attr("x", x(p.x) + (der ? 11 : -11)).attr("y", y(p.y)).attr("dy", "0.32em")
        .attr("text-anchor", der ? "start" : "end").style("font-weight", 600).text(p.nombre);
    }
  }
  const del = d3.Delaunay.from(puntos, (p) => x(p.x), (p) => y(p.y));
  svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", alto - m.t - m.b).attr("fill", "transparent")
    .style("cursor", onClick ? "pointer" : null)
    .on("pointermove", (ev) => {
      const [px, py] = d3.pointer(ev);
      const i = del.find(px, py), p = puntos[i];
      if (Math.hypot(x(p.x) - px, y(p.y) - py) > 30) { anillo.style("display", "none"); ocultarTip(); return; }
      anillo.attr("cx", x(p.x)).attr("cy", y(p.y)).style("display", null);
      mostrarTip(ev, p.nombre, [{ valor: yFmt(p.y), nombre: yEt }, { valor: xFmt(p.x), nombre: xEt }]);
    })
    .on("pointerleave", () => { anillo.style("display", "none"); ocultarTip(); })
    .on("click", (ev) => { const [px, py] = d3.pointer(ev); const p = puntos[del.find(px, py)]; if (onClick && p) onClick(p); });
  vistaTabla.replaceChildren(tabla([{ nombre: etiquetaPunto }, { nombre: yEt, num: true }, { nombre: xEt, num: true }],
    [...puntos].sort((a, b2) => b2.y - a.y).map((p) => [p.nombre, yFmt(p.y), xFmt(p.x)])));
}

// ---------- indicador (stat tile) con variación y minigráfico
export function tile({ etiqueta, valor, delta, deltaTexto, mejorSiSube = true, serie, nota }) {
  const T = tokens();
  const d = document.createElement("div");
  d.className = "tile";
  const l = document.createElement("div");
  l.className = "tile-l";
  l.textContent = etiqueta;
  const v = document.createElement("div");
  v.className = "tile-v";
  v.textContent = valor;
  d.append(l, v);
  if (delta != null && isFinite(delta)) {
    const s = document.createElement("div");
    const bueno = mejorSiSube == null ? null : (delta >= 0) === mejorSiSube;
    s.className = "tile-d " + (delta === 0 || bueno == null ? "" : bueno ? "bueno" : "malo");
    s.textContent = `${delta > 0 ? "▲" : delta < 0 ? "▼" : "■"} ${deltaTexto}`;
    d.appendChild(s);
  }
  if (nota) {
    const n = document.createElement("div");
    n.className = "tile-n";
    n.textContent = nota;
    d.appendChild(n);
  }
  if (serie && serie.length > 1) {
    const w = 120, h = 26, xs = d3.scaleLinear().domain([0, serie.length - 1]).range([2, w - 4]);
    const ys = d3.scaleLinear().domain(d3.extent(serie)).range([h - 4, 4]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("class", "spark").attr("aria-hidden", "true");
    svg.append("path").attr("d", d3.line().x((_, i) => xs(i)).y((v2) => ys(v2))(serie)).attr("fill", "none").attr("stroke", T.deemph).attr("stroke-width", 2);
    svg.append("circle").attr("cx", xs(serie.length - 1)).attr("cy", ys(serie.at(-1))).attr("r", 3).attr("fill", T.serie[0]);
    d.appendChild(svg.node());
  }
  return d;
}

// ---------- mapa coroplético estático (sin zoom). San Andrés (d = "88") va en un recuadro arriba a la izquierda.
// color(f) → color CSS, o null para "sin dato" (trama diagonal, distinta del gris neutro de la rampa divergente).
let nTrama = 0;
const PROYECCIONES = { mercator: () => d3.geoMercator(), albersUsa: () => d3.geoAlbersUsa(), equalEarth: () => d3.geoEqualEarth() };
export function mapa(cont, { features, bordes = [], color, tip, onClick, altoMax = 620, etiqueta = "Mapa", proyeccion = "mercator" }) {
  const T = tokens();
  const W = Math.max(140, cont.clientWidth || 320);
  const tierra = features.filter((f) => f.properties.d !== "88"), sai = features.filter((f) => f.properties.d === "88");
  const fc = { type: "FeatureCollection", features: tierra.length ? tierra : features };
  const proy = (PROYECCIONES[proyeccion] || PROYECCIONES.mercator)().fitWidth(W - 8, fc), ruta = d3.geoPath(proy);
  const [[, y0], [, y1]] = ruta.bounds(fc);
  let H = Math.ceil(y1 - y0 + 8);
  if (H > altoMax) { H = altoMax; proy.fitExtent([[4, 4], [W - 4, H - 4]], fc); } else proy.translate([proy.translate()[0] + 4, proy.translate()[1] - y0 + 4]);
  const svg = d3.select(cont).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("role", "img").attr("aria-label", etiqueta);
  const id = `trama-${++nTrama}`;
  const pat = svg.append("defs").append("pattern").attr("id", id).attr("patternUnits", "userSpaceOnUse").attr("width", 4).attr("height", 4)
    .attr("patternTransform", "rotate(45)");
  pat.append("rect").attr("width", 4).attr("height", 4).attr("fill", T.nodata);
  pat.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 4).attr("stroke", T.ink2).attr("stroke-opacity", 0.6).attr("stroke-width", 1);
  const relleno = (f) => color(f) ?? `url(#${id})`;
  const eventos = (sel) => sel.on("pointermove", (ev, f) => { const t = tip && tip(f); if (t) mostrarTip(ev, t[0], t[1]); })
    .on("pointerleave", ocultarTip).on("click", (ev, f) => onClick && onClick(f)).style("cursor", onClick ? "pointer" : "default");
  const paths = svg.append("g").selectAll("path").data(tierra).join("path").attr("class", "mm").attr("d", ruta).attr("fill", relleno).call(eventos);
  svg.append("g").selectAll("path").data(bordes.filter((f) => f.properties.d !== "88")).join("path").attr("class", "mm-dpto").attr("d", ruta);
  if (sai.length && tierra.length > 150 && W >= 360) {  // en mapas pequeños el recuadro sería ilegible
    const bw = Math.max(28, Math.min(54, W * 0.11)), bh = bw * 1.3;
    const pI = d3.geoMercator().fitExtent([[10, 10], [10 + bw, 10 + bh]], { type: "FeatureCollection", features: sai }), rI = d3.geoPath(pI);
    svg.append("rect").attr("class", "mm-recuadro").attr("x", 5).attr("y", 5).attr("width", bw + 10).attr("height", bh + 10).attr("rx", 3);
    svg.append("g").selectAll("path").data(sai).join("path").attr("class", "mm").attr("d", rI).attr("fill", relleno).call(eventos);
  }
  return { svg, paths, proy };
}

// leyenda de pasos: colores en fila; cortes = etiquetas en los límites entre pasos (null = sin etiqueta);
// izq/der = etiquetas en los extremos; extremos = textos explicativos debajo.
export function leyendaPasos(el, { colores, cortes = [], izq, der, extremos, sinDato = "Sin dato" }) {
  const box = document.createElement("div");
  box.className = "ley-mm";
  const pasos = document.createElement("div");
  pasos.className = "pasos";
  pasos.style.gridTemplateColumns = `repeat(${colores.length},1fr)`;
  colores.forEach((c) => { const i = document.createElement("i"); i.style.background = c; pasos.append(i); });
  const marcas = document.createElement("div");
  marcas.style.cssText = "position:relative;height:15px;font-variant-numeric:tabular-nums";
  const poner = (texto, css) => { const s = document.createElement("span"); s.textContent = texto; s.style.cssText = `position:absolute;top:0;white-space:nowrap;${css}`; marcas.append(s); };
  if (izq != null) poner(izq, "left:0");
  if (der != null) poner(der, "right:0");
  cortes.forEach((c, i) => c != null && poner(c, `left:${((i + 1) / colores.length) * 100}%;transform:translateX(-50%)`));
  box.append(pasos, marcas);
  if (extremos) {
    const e = document.createElement("div");
    e.className = "extremos";
    extremos.forEach((t) => { const s = document.createElement("span"); s.textContent = t; e.append(s); });
    box.append(e);
  }
  if (sinDato) box.append(filaSinDato(sinDato));
  el.append(box);
  return box;
}
export function leyendaCategorias(el, items, sinDato = "Sin dato") {
  const box = document.createElement("div");
  box.className = "leyenda";
  box.style.marginTop = "6px";
  items.forEach((it) => {
    const s = document.createElement("span");
    s.className = "ley-item";
    const k = document.createElement("i");
    k.className = "ley-caja";
    k.style.background = it.color;
    k.style.width = k.style.height = "12px";
    const t = document.createElement("span");
    t.textContent = it.nombre;
    s.append(k, t);
    box.append(s);
  });
  if (sinDato) box.append(filaSinDato(sinDato));
  el.append(box);
  return box;
}
function filaSinDato(texto) {
  const s = document.createElement("span");
  s.className = "ley-item";
  const k = document.createElement("i");
  k.className = "sin-dato";
  const t = document.createElement("span");
  t.textContent = texto;
  s.append(k, t);
  return s;
}
