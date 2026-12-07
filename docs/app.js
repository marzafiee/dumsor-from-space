/* Dumsor from Space · reads window.DUMSOR (docs/data.js), window.RESULTS (docs/results.js) and
   window.LINKS (docs/links.js). data.js and results.js are written by scripts/export_site.py,
   which the notebook runs in its last section. Blocks whose results are missing stay hidden. */
(function () {
const D = window.DUMSOR, NS = "http://www.w3.org/2000/svg";
const RS = window.RESULTS || null;                       // result tables saved by the notebook (results.js)
const $ = id => document.getElementById(id);
function el(p, t, a, txt) { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; p.appendChild(e); return e; }
const fmt = (v, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mean = a => a.reduce((p, q) => p + q, 0) / a.length;
const tip = $("tip");

function showTip(ev, html) { tip.innerHTML = html; tip.style.opacity = 1; tip.style.left = Math.min(innerWidth - 250, ev.clientX + 14) + "px"; tip.style.top = (ev.clientY + 14) + "px"; }
function hideTip() { tip.style.opacity = 0; }

// Ghana outline: the boundary in config/ghana_outline.geojson (US State Dept LSIB, via Earth Engine)
// if present, else Natural Earth 1:110m.
const NE = [[1.060122,5.928837],[-0.507638,5.343473],[-1.063625,5.000548],[-1.964707,4.710462],[-2.856125,4.994476],[-2.810701,5.389051],[-3.24437,6.250472],[-2.983585,7.379705],[-2.56219,8.219628],[-2.827496,9.642461],[-2.963896,10.395335],[-2.940409,10.96269],[-1.203358,11.009819],[-0.761576,10.93693],[-0.438702,11.098341],[0.023803,11.018682],[-0.049785,10.706918],[0.36758,10.191213],[0.365901,9.465004],[0.461192,8.677223],[0.712029,8.312465],[0.490957,7.411744],[0.570384,6.914359],[0.836931,6.279979],[1.060122,5.928837]];
let rings = [NE];
const o = D.outline;
if (o && o.type === "Polygon" && o.coordinates[0].length > 30) rings = [o.coordinates[0]];
if (o && o.type === "MultiPolygon") rings = o.coordinates.map(p => p[0]);
if (o && o.type === "GeometryCollection") {
  const polys = o.geometries.flatMap(g => g.type === "Polygon" ? [g.coordinates[0]] : g.type === "MultiPolygon" ? g.coordinates.map(p => p[0]) : [])
                            .filter(r => r.length > 30);
  if (polys.length) rings = polys;
}
const BB = { x0: -3.35, x1: 1.3, y0: 4.6, y1: 11.25 };

// Clock (Ghana is GMT all year)
function tick() { const t = new Date().toLocaleTimeString("en-GB", { timeZone: "Africa/Accra", hour: "numeric", minute: "2-digit", hour12: true });
  $("clock").textContent = `It's ${t} in Accra · ${(D.meta.usable_nights || 0).toLocaleString()} clear city-nights in the record`; }
tick(); setInterval(tick, 30000);

// ---------------------------------------------------------------- effects lookup
const eff = (f, g = "all 16") => D.effects.find(e => e.feature === f && e.group === g) || { coef: 0, lo: 0, hi: 0 };
const rain1 = eff("heavy_rain_1d"), heat1 = eff("heat_stress_1d");
const ro = RS && RS.rain_outage ? RS.rain_outage.find(r => r.when === "heavy_rain_same_day") : null;
const gwMean = RS && RS.gw_monthly ? mean(RS.gw_monthly.map(m => m.saidi)) : null;
$("kpis").innerHTML = `<div><b class="a">${fmt(rain1.coef)}%</b>night after<br>heavy rain</div>` +
  (ro ? `<div><b>+${ro.diff.toFixed(2)} h</b>more outage on heavy-rain<br>days in Accra (GridWatch)</div>` : `<div><b>${fmt(heat1.coef)}%</b>night after<br>heat stress</div>`) +
  `<div><b>${D.cities.length}</b>capitals,<br>${D.meta.period || ""}</div>`;
$("k-rain-txt").textContent = Math.round(Math.abs(rain1.coef)) + "%";
$("fx-rain").textContent = fmt(rain1.coef) + "%";

// ---------------------------------------------------------------- map
function ghana(svg, W, H, pad, dimAmt, opts = {}) {
  svg.innerHTML = "";
  const id = svg.id;
  const defs = el(svg, "defs", {});
  const g = el(defs, "radialGradient", { id: "g" + id });
  [[0, 1], [.22, .55], [.6, .14], [1, 0]].forEach(([o, op]) => el(g, "stop", { offset: o, "stop-color": "#f6c86c", "stop-opacity": op }));
  const sx = (W - 2 * pad) / (BB.x1 - BB.x0), sy = (H - 2 * pad) / (BB.y1 - BB.y0), s = Math.min(sx, sy);
  const ox = (W - s * (BB.x1 - BB.x0)) / 2, oy = (H - s * (BB.y1 - BB.y0)) / 2;
  const P = ([lo, la]) => [ox + (lo - BB.x0) * s, oy + (BB.y1 - la) * s];
  rings.forEach(r => el(svg, "path", { d: "M" + r.map(p => P(p).map(v => v.toFixed(1)).join(",")).join("L") + "Z", fill: "#0b0b0c", stroke: "#4d4943", "stroke-width": .8, "stroke-dasharray": "1.2 3.2" }));
  const k0 = 1 - dimAmt;
  seed = 11;
  // scattered villages and road glow, denser near cities
  D.cities.forEach(c => { const [x, y] = P([c.lon, c.lat]); const n = Math.round(10 + c.median_ntl * 2.2);
    for (let i = 0; i < n; i++) { const a = R() * 6.283, r = Math.pow(R(), 1.7) * s * .55;
      el(svg, "circle", { cx: x + Math.cos(a) * r, cy: y + Math.sin(a) * r, r: (R() * 1.1 + .3) * (W / 600 + .4), fill: "#f3c46b", opacity: ((R() * .5 + .12) * (dimAmt ? .45 + .55 * k0 : 1)).toFixed(2) }); } });
  for (let i = 0; i < 300; i++) { const lo = BB.x0 + R() * (BB.x1 - BB.x0), la = BB.y0 + R() * (BB.y1 - BB.y0);
    if (!inside([lo, la])) continue; const [x, y] = P([lo, la]);
    el(svg, "circle", { cx: x, cy: y, r: R() * .8 + .25, fill: "#f3c46b", opacity: (R() * .25 * (dimAmt ? .5 + .5 * k0 : 1)).toFixed(2) }); }
  D.cities.forEach(c => { const [x, y] = P([c.lon, c.lat]);
    const k = 1 - dimAmt * Math.min(1, Math.abs(c.effect || 0) / 11) * 1.2;
    const r = (5 + Math.sqrt(c.median_ntl || 0) * 6.2) * (s / 120) * (0.6 + 0.4 * Math.max(0, k));
    const grp = el(svg, "g", { class: "city", tabindex: opts.labels ? 0 : -1, "aria-label": c.city });
    el(grp, "circle", { cx: x, cy: y, r: r, fill: `url(#g${id})`, opacity: Math.max(.08, .95 * k) });
    el(grp, "circle", { cx: x, cy: y, r: Math.max(1.1, r / 9), fill: "#fff3d0", opacity: Math.max(.15, k) });
    el(grp, "circle", { cx: x, cy: y, r: Math.max(10, r * .6), fill: "transparent" });
    if (opts.labels && (c.median_ntl > 8 || ["Tamale", "Bolgatanga", "Wa", "Ho", "Sunyani"].includes(c.city)))
      el(svg, "text", { x: x + r * .45 + 6, y: y + 4, fill: "#c2bcaf", "font-size": 13, "font-style": "italic" }, c.city);
    if (opts.labels) {
      grp.style.cursor = "pointer";
      grp.addEventListener("mousemove", ev => showTip(ev, `<b>${c.city}</b> <i>· ${c.region}</i><br>Typical light: ${c.median_ntl} nW<br>Clear nights: ${c.clear_nights}<br>After heavy rain: <span class="hl">${fmt(c.effect)}%</span>${c.dim_town ? "<br><i>Faint town: treat with care</i>" : ""}`));
      grp.addEventListener("mouseleave", hideTip);
      grp.addEventListener("click", () => { selectCity(c.city); document.getElementById("storm").scrollIntoView(); });
    }
  });
}
function inside([x, y]) { let ins = false; const r = rings[0]; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; }
ghana($("hero"), 600, 640, 30, 0, { labels: true });
ghana($("m1"), 260, 300, 10, 0);

// ---------------------------------------------------------------- slider
// Real data: average anomaly of clear nights in each band of rain the day before,
// minus the average dry night (anomalies capped at ±100 as in the models).
const BANDS = [[0, .5, "dry"], [.5, 5, "0.5 to 5 mm"], [5, 10, "5 to 10 mm"], [10, 20, "10 to 20 mm"], [20, 40, "20 to 40 mm"], [40, 1e9, "40 mm or more"]];
const bandVals = BANDS.map(() => []);
Object.values(D.series).forEach(a => a.date.forEach((_, i) => { const v = a.anom[i], r = a.rain[i]; if (v == null || r == null) return;
  const k = BANDS.findIndex(([lo, hi]) => r >= lo && r < hi); if (k >= 0) bandVals[k].push(Math.max(-100, Math.min(100, v))); }));
const bandMean = bandVals.map(v => v.length ? mean(v) : 0), bandDiff = bandMean.map(m => m - bandMean[0]);
function onRain() { const mm = +$("rain").value; const k = BANDS.findIndex(([lo, hi]) => mm >= lo && mm < hi); const d = bandDiff[k];
  $("rain").style.setProperty("--p", (mm / 80 * 100) + "%");
  $("rainOut").textContent = mm + " mm";
  $("m2cap").textContent = k === 0 ? "A dry night · the comparison point" :
    `${BANDS[k][2]} · ${Math.abs(d).toFixed(1)} points ${d < 0 ? "dimmer" : "brighter"} than dry nights · ${bandVals[k].length} nights`;
  ghana($("m2"), 260, 300, 10, Math.min(1, Math.max(0, -d) / 20)); }
$("rain").addEventListener("input", onRain); onRain();

// ---------------------------------------------------------------- city line chart
const order = [...D.cities].sort((a, b) => b.median_ntl - a.median_ntl).map(c => c.city);
const pills = $("cityPills");
order.slice(0, 4).forEach(c => { const b = document.createElement("button"); b.className = "pill"; b.textContent = c; b.dataset.c = c; b.onclick = () => selectCity(c); pills.appendChild(b); });
const sel = document.createElement("select"); sel.className = "pill"; sel.setAttribute("aria-label", "Other cities");
sel.innerHTML = `<option value="">+ ${order.length - 4} more</option>` + order.slice(4).map(c => `<option>${c}</option>`).join("");
sel.onchange = () => sel.value && selectCity(sel.value); pills.appendChild(sel);

function selectCity(city) {
  [...pills.querySelectorAll("button")].forEach(b => b.classList.toggle("on", b.dataset.c === city));
  if (!order.slice(0, 4).includes(city)) sel.value = city; else sel.value = "";
  const s = $("line"); s.innerHTML = ""; const a = D.series[city]; if (!a) return;
  const W = 560, L = 40, B = 290, T = 18, n = a.date.length;
  const X = i => L + i / (n - 1) * (W - L - 8), Y = v => T + (1 - (Math.max(-45, Math.min(45, v)) + 45) / 90) * (B - T);
  const i24 = a.date.indexOf("2024-01-01"), i24e = a.date.indexOf("2024-07-31");
  if (i24 > 0) { el(s, "rect", { x: X(i24), y: T, width: X(i24e > 0 ? i24e : n - 1) - X(i24), height: B - T, fill: "#f3c46b", opacity: .06 });
    el(s, "text", { x: X(i24) + 6, y: T + 14, fill: "#c2bcaf", "font-size": 12, "font-style": "italic" }, "2024 outage peak");
    el(s, "line", { x1: X(i24), x2: X(i24), y1: T, y2: B, stroke: "#4d4943", "stroke-dasharray": "2 3" });
    el(s, "text", { x: X(i24) - 6, y: T + 14, fill: "#a39d92", "font-size": 11, "text-anchor": "end" }, "train ← | → test"); }
  [-30, 0, 30].forEach(v => { el(s, "line", { x1: L, x2: W - 8, y1: Y(v), y2: Y(v), stroke: "#262422", "stroke-dasharray": v ? "2 4" : "" });
    el(s, "text", { x: L - 8, y: Y(v) + 4, fill: "#a39d92", "font-size": 11, "text-anchor": "end" }, (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + "%"); });
  a.anom.forEach((v, i) => { if (v != null) el(s, "circle", { cx: X(i), cy: Y(v), r: 1, fill: "#8a857b", opacity: .4 }); });
  const sm = a.anom.map((_, i) => { const w = a.anom.slice(Math.max(0, i - 7), i + 8).filter(x => x != null); return w.length >= 3 ? mean(w) : null; });
  let d = ""; sm.forEach((v, i) => { if (v == null) return; d += (d ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1); });
  el(s, "path", { d, fill: "none", stroke: "#ece5d4", "stroke-width": 1.4 });
  a.heavy.forEach((h, i) => { if (h) el(s, "line", { x1: X(i), x2: X(i), y1: B + 2, y2: B + 11, stroke: "#f3c46b" }); });
  ["2022-07", "2023-01", "2023-07", "2024-01", "2024-07"].forEach(m => { const i = a.date.findIndex(x => x.startsWith(m)); if (i >= 0) el(s, "text", { x: X(i), y: B + 27, fill: "#a39d92", "font-size": 11, "text-anchor": "middle" }, m.replace("-01", " Jan").replace("-07", " Jul")); });
  el(s, "text", { x: 4, y: T - 4, fill: "#a39d92", "font-size": 11 }, "vs normal");
  const c = D.cities.find(x => x.city === city);
  $("lineCap").textContent = `Fig. 3 · ${city}'s night light compared with its own recent normal. ${c.clear_nights} clear nights. Gold ticks: heavy-rain days. After heavy rain: ${fmt(c.effect)}%.`;
}
selectCity("Accra");

// ---------------------------------------------------------------- effects
const LAB = { heavy_rain_1d: "Heavy rain, day before", heavy_rain_3d: "Heavy rain, past 3 days", heat_stress_1d: "Heat stress, day before", heat_stress_3d: "Heat stress, past 3 days", placebo_rain_next: "Placebo: rain the next day" };
function drawFx(group) {
  const s = $("fx"); s.innerHTML = ""; const W = 540, L = 210, Z = L + (W - L - 50) / 2, S = (W - L - 50) / 2 / 26;
  const rows = D.effects.filter(e => e.group === group || (e.group === "placebo" && e.feature === "placebo_rain_next"));
  el(s, "line", { x1: Z, x2: Z, y1: 6, y2: rows.length * 50 + 4, stroke: "#4d4943" });
  [-20, -10, 10, 20].forEach(v => el(s, "text", { x: Z + v * S, y: rows.length * 50 + 18, fill: "#4a4741", "font-size": 10.5, "text-anchor": "middle" }, fmt(v, 0)));
  rows.forEach((e, i) => { const y = 28 + i * 50, pl = e.group === "placebo", sig = e.hi < 0 || e.lo > 0;
    el(s, "text", { x: 0, y: y + 5, fill: pl ? "#c2bcaf" : "#dcd6c8", "font-size": 15, "font-style": pl ? "italic" : "normal" }, LAB[e.feature]);
    el(s, "line", { x1: Z + e.lo * S, x2: Z + e.hi * S, y1: y, y2: y, stroke: sig ? "#f3c46b" : "#6b675f", "stroke-width": 1.5 });
    el(s, "circle", { cx: Z + e.coef * S, cy: y, r: 4.6, fill: sig ? "#f3c46b" : "#070708", stroke: sig ? "#f3c46b" : "#9a958b" });
    el(s, "text", { x: W, y: y + 5, fill: sig ? "#f3c46b" : "#77736b", "font-size": 13, "text-anchor": "end" }, fmt(e.coef) + "%"); });
  el(s, "text", { x: Z - 8, y: rows.length * 50 + 36, fill: "#a39d92", "font-size": 12, "font-style": "italic", "text-anchor": "end" }, "← dimmer");
  el(s, "text", { x: Z + 8, y: rows.length * 50 + 36, fill: "#a39d92", "font-size": 12, "font-style": "italic" }, "brighter →");
}
document.querySelectorAll("#fxPills .pill").forEach(b => b.onclick = () => { document.querySelectorAll("#fxPills .pill").forEach(x => x.classList.toggle("on", x === b)); drawFx(b.dataset.g); });
drawFx("all 16");

// ---------------------------------------------------------------- calendar
(function () {
  const s = $("cal"), L = 120, W = 1000, rowsH = 20; const cities = [...D.cities].sort((a, b) => b.lat - a.lat);
  const dates = D.series[cities[0].city].date; const nW = Math.ceil(dates.length / 7), cw = (W - L) / nW;
  cities.forEach((c, r) => { const a = D.series[c.city]; if (!a) return;
    el(s, "text", { x: L - 10, y: r * rowsH + 14, fill: c.dim_town ? "#a39d92" : "#c2bcaf", "font-size": 12.5, "text-anchor": "end" }, c.city);
    for (let w = 0; w < nW; w++) { const v = a.anom.slice(w * 7, w * 7 + 7).filter(x => x != null);
      const m = v.length ? mean(v) : null; const k = m == null ? 0 : Math.max(0, Math.min(1, -m / 18));
      const rc = el(s, "rect", { x: L + w * cw, y: r * rowsH + 2, width: cw - .7, height: rowsH - 3, fill: m == null ? "#0d0d0e" : k > .03 ? "#f3c46b" : "#1a1917", opacity: k > .03 ? (.1 + k * .9).toFixed(2) : 1 });
      rc.addEventListener("mousemove", ev => showTip(ev, `<b>${c.city}</b> · week of ${dates[w * 7]}<br>${m == null ? "<i>no clear nights</i>" : "Average vs normal: " + fmt(m) + "% · " + v.length + " clear nights"}`));
      rc.addEventListener("mouseleave", hideTip); } });
  ["2022-07", "2023-01", "2023-07", "2024-01", "2024-07"].forEach(m => { const i = dates.findIndex(x => x.startsWith(m)); if (i >= 0) el(s, "text", { x: L + i / 7 * cw, y: cities.length * rowsH + 18, fill: "#a39d92", "font-size": 12 }, m.replace("-01", " Jan").replace("-07", " Jul")); });
  el(s, "text", { x: 0, y: cities.length * rowsH + 18, fill: "#4a4741", "font-size": 11, "font-style": "italic" }, "north ↑ · south ↓");
})();

// ---------------------------------------------------------------- ground truth
// Monthly GridWatch SAIDI vs Accra raw brightness (notebook D5). Hidden if GridWatch was not run.
(function () {
  const gm = RS && RS.gw_monthly;
  if (!gm || !gm.length) { ["gt-r", "gt-x", "gt-b"].forEach(id => $(id).textContent = "–");
    $("gt").replaceWith(Object.assign(document.createElement("p"), { className: "cap", textContent: "The GridWatch results are not in this build of the site." })); return; }
  if (RS && RS.gw_check) $("gt-r").textContent = "ρ = " + fmt(RS.gw_check.spearman_same_day, 2);
  const yr = y => gm.filter(m => m.date.slice(0, 4) == y && [3, 4, 5].includes(+m.date.slice(5, 7)));
  const s23 = yr(2023), s24 = yr(2024);
  if (s23.length && s24.length) { const ms = x => mean(x.map(m => m.saidi)), mr = x => mean(x.map(m => m.radiance));
    $("gt-x").textContent = "×" + (ms(s24) / ms(s23)).toFixed(1); $("gt-b").textContent = fmt(100 * (mr(s24) / mr(s23) - 1)) + "%"; }
  const s = $("gt"), W = 560, L = 34, Rr = 40, B = 250, T = 22, n = gm.length, cw = (W - L - Rr) / n;
  const smax = Math.max(2, ...gm.map(m => m.saidi)), rmin = 25, rmax = 65;
  const X = i => L + i * cw + cw / 2, Ys = v => B - v / smax * (B - T), Yr = v => B - (v - rmin) / (rmax - rmin) * (B - T);
  [0, 1, 2].forEach(v => { el(s, "line", { x1: L, x2: W - Rr, y1: Ys(v), y2: Ys(v), stroke: "#262422", "stroke-dasharray": v ? "2 4" : "" });
    el(s, "text", { x: L - 6, y: Ys(v) + 4, fill: "#8a6d33", "font-size": 11, "text-anchor": "end" }, v + "h"); });
  [30, 45, 60].forEach(v => el(s, "text", { x: W - Rr + 6, y: Yr(v) + 4, fill: "#c2bcaf", "font-size": 11 }, v));
  gm.forEach((m, i) => { const r = el(s, "rect", { x: X(i) - cw * .36, y: Ys(m.saidi), width: cw * .72, height: B - Ys(m.saidi), fill: "#f3c46b", opacity: .8 });
    const hit = el(s, "rect", { x: X(i) - cw / 2, y: T, width: cw, height: B - T, fill: "transparent" });
    hit.addEventListener("mousemove", ev => showTip(ev, `<b>${m.date.slice(0, 7)}</b><br>Outage: ${m.saidi.toFixed(2)} h per customer per day<br>Accra brightness: ${m.radiance.toFixed(1)} nW · ${m.clear_nights} clear nights`));
    hit.addEventListener("mouseleave", hideTip); });
  el(s, "path", { d: gm.map((m, i) => (i ? "L" : "M") + X(i).toFixed(1) + "," + Yr(m.radiance).toFixed(1)).join(""), fill: "none", stroke: "#cfc8b8", "stroke-width": 1.4 });
  gm.forEach((m, i) => el(s, "circle", { cx: X(i), cy: Yr(m.radiance), r: 2.4, fill: "#cfc8b8" }));
  el(s, "text", { x: L, y: 12, fill: "#8a6d33", "font-size": 11.5, "font-style": "italic" }, "outage hours (bars)");
  el(s, "text", { x: W - Rr + 34, y: 12, fill: "#c2bcaf", "font-size": 11.5, "font-style": "italic", "text-anchor": "end" }, "brightness (line)");
  gm.forEach((m, i) => { if (["01", "07"].includes(m.date.slice(5, 7))) el(s, "text", { x: X(i), y: B + 18, fill: "#a39d92", "font-size": 11, "text-anchor": "middle" }, m.date.slice(0, 4) + (m.date.slice(5, 7) === "01" ? " Jan" : " Jul")); });
})();

// ---------------------------------------------------------------- technical: missing table
(function () {
  const nN = D.series.Accra.date.length; document.querySelector("#missing + .cap").textContent = `Every city has the same ${nN} calendar nights. The share kept as clear varies by city and by season.`;
  const rows = [...D.cities].sort((a, b) => b.lat - a.lat).filter((_, i) => i % 3 === 0 || i < 2);
  $("missing").innerHTML = `<table><thead><tr><th>City</th><th class="n">Clear nights</th><th class="n">Kept</th></tr></thead><tbody>${rows.map(c => `<tr><td>${c.city}</td><td class="n">${c.clear_nights}</td><td class="n">${Math.round(c.clear_nights / nN * 100)}%</td></tr>`).join("")}</tbody></table>`;
})();

// ---------------------------------------------------------------- histogram
(function () {
  const s = $("hist"), W = 520, H = 260, L = 10, B = 222; const all = [];
  Object.values(D.series).forEach(a => a.anom.forEach(v => v != null && all.push(Math.max(-100, Math.min(100, v)))));
  const bins = Array(40).fill(0); all.forEach(v => bins[Math.min(39, Math.floor((v + 100) / 5))]++);
  const mx = Math.max(...bins), bw = (W - 2 * L) / 40;
  bins.forEach((c, i) => el(s, "rect", { x: L + i * bw, y: B - c / mx * 190, width: bw - 1.5, height: c / mx * 190, fill: i < 20 ? "#f3c46b" : "#8a857b", opacity: i < 20 ? .75 : .55 }));
  el(s, "line", { x1: L + 20 * bw, x2: L + 20 * bw, y1: 20, y2: B, stroke: "#dcd6c8", "stroke-dasharray": "2 3" });
  [-100, -50, 0, 50, 100].forEach(v => el(s, "text", { x: L + (v + 100) / 5 * bw, y: B + 18, fill: "#a39d92", "font-size": 11, "text-anchor": "middle" }, (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + "%"));
  const sorted = [...all].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
  el(s, "text", { x: L + 20 * bw + 8, y: 30, fill: "#c2bcaf", "font-size": 12, "font-style": "italic" }, `median ${fmt(med)}% · ${all.length.toLocaleString()} nights`);
  el(s, "text", { x: L, y: B + 36, fill: "#a39d92", "font-size": 11.5, "font-style": "italic" }, "← dimmer than normal");
  el(s, "text", { x: W - L, y: B + 36, fill: "#a39d92", "font-size": 11.5, "font-style": "italic", "text-anchor": "end" }, "brighter →");
})();

// ---------------------------------------------------------------- clear nights by city
(function () {
  const s = $("clear"), L = 120, W = 520; const cs = [...D.cities].sort((a, b) => b.lat - a.lat);
  const mx = Math.max(...cs.map(c => c.clear_nights)), mn = Math.min(...cs.map(c => c.clear_nights)) - 20;
  cs.forEach((c, i) => { const y = 6 + i * 17.5, w = (c.clear_nights - mn) / (mx - mn) * (W - L - 40);
    el(s, "text", { x: L - 10, y: y + 10, fill: "#c2bcaf", "font-size": 12, "text-anchor": "end" }, c.city);
    el(s, "rect", { x: L, y: y, width: Math.max(2, w), height: 11, fill: c.lat > 8 ? "#f3c46b" : "#8a857b", opacity: .75 });
    el(s, "text", { x: L + w + 6, y: y + 10, fill: "#a39d92", "font-size": 11 }, c.clear_nights); });
  el(s, "text", { x: L, y: 296, fill: "#a39d92", "font-size": 11, "font-style": "italic" }, `gold = north of 8°N · axis starts at ${mn}`);
})();

// ---------------------------------------------------------------- model errors
(function () {
  const g = D.metrics.filter(m => m.group === "all 16"); const base = g.find(m => m.model.startsWith("Baseline"));
  const nw = g.find(m => m.model === "MLR, no weather"), w = g.find(m => m.model === "MLR");
  $("mae-nw").textContent = nw.MAE.toFixed(1); $("mae-w").textContent = w.MAE.toFixed(1);
  const SH = { "Baseline (city × month)": "Baseline", "Random Forest, no weather": "Forest, no weather", "Random Forest": "Random forest" };
  const s = $("mae"), L = 150, W = 520, lo = Math.floor(Math.min(...g.map(m => m.MAE)) - 1), hi = Math.ceil(base.MAE + .3);
  const X = v => L + (v - lo) / (hi - lo) * (W - L - 50); const best = Math.min(...g.map(m => m.MAE));
  g.forEach((m, i) => { const y = 10 + i * 40;
    el(s, "text", { x: L - 12, y: y + 15, fill: "#dcd6c8", "font-size": 14, "text-anchor": "end" }, SH[m.model] || m.model);
    el(s, "rect", { x: L, y: y + 3, width: X(m.MAE) - L, height: 16, fill: m.MAE === best ? "#f3c46b" : "#6b675f", opacity: .85 });
    el(s, "text", { x: X(m.MAE) + 6, y: y + 15, fill: m.MAE === best ? "#f3c46b" : "#c2bcaf", "font-size": 13 }, m.MAE.toFixed(1)); });
  el(s, "line", { x1: X(base.MAE), x2: X(base.MAE), y1: 4, y2: g.length * 40 + 8, stroke: "#dcd6c8", "stroke-dasharray": "3 3", opacity: .6 });
  el(s, "text", { x: L, y: g.length * 40 + 26, fill: "#a39d92", "font-size": 11, "font-style": "italic" }, `axis starts at ${lo}, so small gaps look bigger than they are`);
  const pad = (t, n) => (t + " ".repeat(n)).slice(0, n);
  const tr = name => { const f = RS && RS.fit_gap && RS.fit_gap.find(r => r.model === name); return f ? f["train MAE"].toFixed(2) : "–"; };
  $("metOut").textContent = "best k: " + ((RS && RS.settings && RS.settings.best_k) || 200) + "\n\n" + pad("model", 26) + "  train MAE  2024 MAE (all 16)  (bright 11)   R²\n" +
    [...new Set(D.metrics.map(m => m.model))].map(name => { const a = D.metrics.find(m => m.model === name && m.group === "all 16"), b = D.metrics.find(m => m.model === name && m.group === "bright 11");
      return pad(name, 26) + "  " + pad(tr(name), 9) + "  " + pad(a.MAE.toFixed(2), 17) + "  " + pad(b.MAE.toFixed(2), 11) + "  " + a.R2.toFixed(2); }).join("\n");
})();

// ---------------------------------------------------------------- worst errors + error by city (notebook 04)
(function () {
  if (!RS || !RS.worst) return;
  document.querySelector("#worst tbody").innerHTML = RS.worst.map(r => `<tr><td>${r.date}</td><td>${r.city}</td><td class="n hl">${fmt(r.anomaly_clip)}%</td><td class="n">${fmt(r.predicted)}%</td><td class="n">${r.rain_sum_1d.toFixed(1)} mm</td><td class="n">${r.ok_frac.toFixed(2)}</td></tr>`).join("");
  const s = $("cityErr"), L = 120, W = 520, rows = [...RS.by_city].sort((p, q) => q.rf_MAE - p.rf_MAE), mx = 42;
  const X = v => L + v / mx * (W - L - 40);
  rows.forEach((r, i) => { const y = 6 + i * 19.5, faint = D.cities.some(c => c.city === r.city && c.dim_town);
    el(s, "text", { x: L - 10, y: y + 11, fill: faint ? "#a39d92" : "#c2bcaf", "font-size": 12, "font-style": faint ? "italic" : "normal", "text-anchor": "end" }, r.city);
    el(s, "rect", { x: L, y: y + 1, width: X(r.rf_MAE) - L, height: 12, fill: "#f3c46b", opacity: faint ? .5 : .8 });
    el(s, "line", { x1: X(r.baseline_MAE), x2: X(r.baseline_MAE), y1: y - 1, y2: y + 15, stroke: "#9a958b", "stroke-width": 1.5 });
    el(s, "text", { x: Math.max(X(r.rf_MAE), X(r.baseline_MAE)) + 6, y: y + 11, fill: "#a39d92", "font-size": 11 }, r.rf_MAE.toFixed(1)); });
})();

// ================================================================ result blocks (single-notebook version)
// Each block stays hidden unless its table is in results.js, so the site never shows made-up numbers.
const has = k => !!(RS && Array.isArray(RS[k]) && RS[k].length);
const show = id => { const b = $(id); if (b) b.hidden = false; };
const num = v => typeof v === "number" && isFinite(v);
const rng = (r, d = 1) => `${fmt(r.lo, d)} to ${fmt(r.hi, d)}`;
const pct = (v, d = 0) => (100 * v).toFixed(d) + "%";
const esc = t => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const dash = t => String(t).replace(/-(?=\d)/g, "−");

// Dot-and-whisker chart, one row per item. good(r) decides which rows are gold.
function whisker(svg, rows, { L = 220, W = 540, rowH = 32, top = 8, d = 2, unit = "", good = r => r.hi < 0, left = "", right = "" } = {}) {
  svg.innerHTML = "";
  const vals = rows.flatMap(r => [r.lo, r.hi, r.est]).filter(num);
  const a = Math.min(0, ...vals), b = Math.max(0, ...vals), pad = ((b - a) || 1) * 0.08;
  const X = v => L + (v - (a - pad)) / ((b + pad) - (a - pad)) * (W - L - 64), H = top + rows.length * rowH;
  svg.setAttribute("viewBox", `0 0 ${W} ${H + 36}`);
  el(svg, "line", { x1: X(0), x2: X(0), y1: top - 4, y2: H, stroke: "#4d4943" });
  rows.forEach((r, i) => {
    const y = top + i * rowH + rowH / 2, g = num(r.lo) && num(r.hi) && good(r);
    el(svg, "text", { x: L - 12, y: y + 5, fill: "#dcd6c8", "font-size": 14, "text-anchor": "end" }, r.label);
    if (num(r.lo) && num(r.hi)) el(svg, "line", { x1: X(r.lo), x2: X(r.hi), y1: y, y2: y, stroke: g ? "#f3c46b" : "#6b675f", "stroke-width": 1.5 });
    if (num(r.est)) el(svg, "circle", { cx: X(r.est), cy: y, r: 4.4, fill: g ? "#f3c46b" : "#070708", stroke: g ? "#f3c46b" : "#9a958b" });
    if (num(r.est)) el(svg, "text", { x: W, y: y + 5, fill: g ? "#f3c46b" : "#77736b", "font-size": 13, "text-anchor": "end" }, fmt(r.est, d) + unit);
  });
  el(svg, "text", { x: X(0), y: H + 16, fill: "#4a4741", "font-size": 10.5, "text-anchor": "middle" }, "0");
  if (left) el(svg, "text", { x: X(0) - 8, y: H + 32, fill: "#a39d92", "font-size": 12, "font-style": "italic", "text-anchor": "end" }, left);
  if (right) el(svg, "text", { x: X(0) + 8, y: H + 32, fill: "#a39d92", "font-size": 12, "font-style": "italic" }, right);
}

// ---------------------------------------------------------------- III · event study
if (has("event_study")) (function () {
  const svg = $("es"), W = 560, L = 46, T = 16, B = 214;
  function draw(cl) {
    svg.innerHTML = "";
    const rows = RS.event_study.filter(r => r.cluster === cl).sort((p, q) => p.tau - q.tau);
    if (!rows.length) return;
    const lo = Math.min(-5, ...rows.map(r => r.lo)), hi = Math.max(5, ...rows.map(r => r.hi)), step = hi - lo > 30 ? 10 : 5;
    const Y = v => B - (v - lo) / (hi - lo) * (B - T), cw = (W - L - 8) / rows.length, X = i => L + cw * (i + .5);
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      el(svg, "line", { x1: L, x2: W - 8, y1: Y(v), y2: Y(v), stroke: v === 0 ? "#4d4943" : "#1d1c1a" });
      el(svg, "text", { x: L - 8, y: Y(v) + 4, fill: "#a39d92", "font-size": 11, "text-anchor": "end" }, fmt(v, 0));
    }
    const i0 = rows.findIndex(r => r.tau === 0);
    if (i0 >= 0) { const xs = X(i0) + cw / 2;
      el(svg, "line", { x1: xs, x2: xs, y1: T - 6, y2: B, stroke: "#8a857b", "stroke-dasharray": "3 4" });
      el(svg, "text", { x: xs - 8, y: T - 2, fill: "#c2bcaf", "font-size": 11.5, "font-style": "italic", "text-anchor": "end" }, "rain not yet fallen ←");
      el(svg, "text", { x: xs + 8, y: T - 2, fill: "#c2bcaf", "font-size": 11.5, "font-style": "italic" }, "→ rain already fell"); }
    rows.forEach((r, i) => { const sig = r.hi < 0 || r.lo > 0, c = sig ? "#f3c46b" : "#9a958b";
      el(svg, "line", { x1: X(i), x2: X(i), y1: Y(r.lo), y2: Y(r.hi), stroke: sig ? "#f3c46b" : "#6b675f", "stroke-width": 1.6 });
      el(svg, "circle", { cx: X(i), cy: Y(r.coef), r: 4.4, fill: sig ? "#f3c46b" : "#070708", stroke: c });
      el(svg, "text", { x: X(i), y: B + 18, fill: "#c2bcaf", "font-size": 12, "text-anchor": "middle" }, dash(r.rain_day));
      el(svg, "text", { x: X(i), y: B + 33, fill: "#4a4741", "font-size": 10, "text-anchor": "middle" }, `${r.n_events} nights`);
      const hit = el(svg, "rect", { x: X(i) - cw / 2, y: T, width: cw, height: B - T, fill: "transparent" });
      hit.addEventListener("mousemove", ev => showTip(ev, `<b>Heavy rain on ${dash(r.rain_day)}</b><br>${fmt(r.coef)} points (95% range ${rng(r)})<br><i>${r.n_events} nights with that rain</i>`));
      hit.addEventListener("mouseleave", hideTip); });
    el(svg, "text", { x: 0, y: T - 2, fill: "#a39d92", "font-size": 11, "font-style": "italic" }, "points");
    const r1 = rows.find(r => r.tau === 1), sig = rows.filter(r => r.hi < 0 || r.lo > 0), leads = rows.filter(r => r.tau < 0);
    let t = r1 ? `Heavy rain on the day before the night (D−1) goes with ${fmt(r1.coef)} points (95% range ${rng(r1)}). ` : "";
    t += sig.length ? `With these errors, the days whose range excludes 0 are: ${sig.map(r => dash(r.rain_day)).join(", ")}. ` : "With these errors, no day's range excludes 0. ";
    if (leads.length) t += `Rain that has not fallen yet (${leads.map(r => dash(r.rain_day)).join(", ")}) gives ${leads.map(r => fmt(r.coef)).join(" and ")}, which should be close to 0.`;
    $("es-txt").textContent = t;
  }
  document.querySelectorAll("#esPills .pill").forEach(b => b.onclick = () => { document.querySelectorAll("#esPills .pill").forEach(x => x.classList.toggle("on", x === b)); draw(b.dataset.c); });
  draw("twoway"); show("es-block");
})();

// ---------------------------------------------------------------- V · hour of day (GridWatch outage events)
if (has("outage_hours")) (function () {
  const svg = $("hours"), W = 560, L = 40, T = 12, B = 220, rows = [...RS.outage_hours].sort((p, q) => p.hour - q.hour);
  const all = rows.map(r => 100 * r["all days"]), wet = rows.map(r => num(r["heavy-rain days"]) ? 100 * r["heavy-rain days"] : null);
  const mx = Math.max(6, ...all, ...wet.filter(num)) * 1.08, step = mx > 12 ? 4 : 2, cw = (W - L - 8) / 24;
  const Y = v => B - v / mx * (B - T), X = h => L + h * cw;
  for (let v = 0; v <= mx; v += step) { el(svg, "line", { x1: L, x2: W - 8, y1: Y(v), y2: Y(v), stroke: v ? "#1d1c1a" : "#4d4943" });
    el(svg, "text", { x: L - 8, y: Y(v) + 4, fill: "#a39d92", "font-size": 11, "text-anchor": "end" }, v + "%"); }
  rows.forEach((r, i) => { const h = r.hour, over = h === 1;
    el(svg, "rect", { x: X(h) + 1, y: Y(all[i]), width: cw - 2, height: B - Y(all[i]), fill: over ? "#f3c46b" : "#6b675f", opacity: over ? .95 : .7 });
    const hit = el(svg, "rect", { x: X(h), y: T, width: cw, height: B - T, fill: "transparent" });
    hit.addEventListener("mousemove", ev => showTip(ev, `<b>${String(h).padStart(2, "0")}:00 to ${String((h + 1) % 24).padStart(2, "0")}:00</b><br>${all[i].toFixed(1)}% of all outage time` + (num(wet[i]) ? `<br><i>heavy-rain days: ${wet[i].toFixed(1)}%</i>` : "")));
    hit.addEventListener("mouseleave", hideTip); });
  if (wet.every(num)) el(svg, "path", { d: wet.map((v, h) => `${h ? "L" : "M"}${X(h).toFixed(1)},${Y(v).toFixed(1)}H${X(h + 1).toFixed(1)}`).join(""), fill: "none", stroke: "#cfc8b8", "stroke-width": 1.3 });
  el(svg, "line", { x1: L, x2: W - 8, y1: Y(100 / 24), y2: Y(100 / 24), stroke: "#dcd6c8", "stroke-dasharray": "1 4" });
  [0, 3, 6, 9, 12, 15, 18, 21].forEach(h => el(svg, "text", { x: X(h), y: B + 16, fill: "#a39d92", "font-size": 11, "text-anchor": "middle" }, String(h).padStart(2, "0") + ":00"));
  el(svg, "text", { x: W - 8, y: T + 2, fill: "#c2bcaf", "font-size": 11.5, "font-style": "italic", "text-anchor": "end" }, wet.every(num) ? "bars: all days · line: heavy-rain days" : "bars: all days");
  const M = Object.fromEntries((RS.outage_timing || []).map(r => [r.measure, r.value])), g = k => (num(M[k]) ? M[k] : null);
  const s1 = g("share of outage time between 01:00 and 02:00"), s3 = g("share of outage time between 00:00 and 03:00"),
        busy = g("busiest hour for outage time (0 to 23)"), med = g("median outage length (hours)"),
        on = g("share of outages still on at the next 01:30 (all)"), onWet = g("share still on at the next 01:30 (started on a heavy-rain day)");
  const parts = [];
  if (s1 != null) parts.push(`${pct(s1, 1)} of outage time falls in the overpass hour (01:00 to 02:00), against 4.2% if outages were spread evenly` + (s3 != null ? `, and ${pct(s3)} between midnight and 3 AM (12.5% if even).` : "."));
  if (busy != null) parts.push(`The busiest hour starts at ${String(Math.round(busy)).padStart(2, "0")}:00.`);
  if (med != null) parts.push(`The median outage lasts ${med.toFixed(1)} hours` + (on != null ? `, and ${pct(on)} of outages are still on at the next 1:30 AM pass` + (onWet != null ? ` (${pct(onWet)} of those that start on heavy-rain days).` : ".") : "."));
  $("hours-txt").textContent = parts.join(" ");
  show("hours-block");
})();

// ---------------------------------------------------------------- V · district circles
if (has("district_check")) (function () {
  const rows = [...RS.district_check].filter(r => num(r.rho)).sort((p, q) => p.rho - q.rho)
    .map(r => ({ ...r, est: r.rho, label: r.district + (num(r.km_from_accra_centre) ? ` · ${r.km_from_accra_centre.toFixed(1)} km` : "") }));
  if (!rows.length) return;
  whisker($("dist"), rows, { L: 190, d: 2, left: "← outages, dimmer", right: "outages, brighter →" });
  const dim = rows.filter(r => r.hi < 0).length, bright = rows.filter(r => r.lo > 0).length;
  $("dist-txt").textContent = `${dim} of ${rows.length} districts show dimming with outages (range below 0)` +
    (bright ? `, and ${bright} show the opposite (range above 0). ` : ". ") +
    (dim ? "So the satellite can see some outages, but only at district scale." :
           "So averaging over one big circle is not what hides Accra's outages; timing is the stronger explanation.");
  show("district-block");
})();

// ---------------------------------------------------------------- VI · verdict table
if (has("verdict")) (function () {
  const cls = v => /^(Supported|Passes)/.test(v) ? "v-sup" : /^(Weakened|Mixed|Not shown)/.test(v) ? "v-weak" : /^Not tested/.test(v) ? "v-na" : "v-con";
  document.querySelector("#verdictTab tbody").innerHTML = RS.verdict.map(r =>
    `<tr><td>${esc(r.test)}</td><td class="vd ${cls(r.verdict)}">${esc(r.verdict)}</td><td>${esc(dash(r.evidence))}</td></tr>`).join("");
  show("verdict-block");
})();

// ---------------------------------------------------------------- technical · north vs coast sanity checks
if (has("sanity") || has("zone_climatology")) (function () {
  if (has("sanity")) document.querySelector("#sanityTab tbody").innerHTML = RS.sanity.map(r => { const ok = r.pass === true || r.pass === "True";
    return `<tr><td>${esc(r["expected from Ghana's climate"])}</td><td class="${ok ? "hl" : ""}">${ok ? "✓ pass" : "✗ fail"}</td><td>${esc(r.evidence)}</td></tr>`; }).join("");
  else $("sanityTab").remove();
  if (!has("zone_climatology")) { $("zones").parentElement.remove(); show("sanity-block"); return; }
  const ZC = { "North": "#f3c46b", "Forest & middle belt": "#9fb39a", "Coast": "#8fa9c4" };
  const VAR = { rain_mm: ["Average daily rain", v => v.toFixed(1) + " mm"], clear_share: ["Share of nights clear enough to use", v => Math.round(100 * v) + "%"],
                heat_index_c: ["Average daily heat index", v => v.toFixed(1) + " °C"] };
  const MON = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
  const svg = $("zones"), W = 520, L = 44, T = 12, B = 214;
  function draw(v) {
    svg.innerHTML = "";
    const rows = RS.zone_climatology.filter(r => num(r[v])), zones = [...new Set(rows.map(r => r.zone))];
    const vals = rows.map(r => r[v]), lo = v === "heat_index_c" ? Math.floor(Math.min(...vals) - 1) : 0, hi = Math.max(...vals) * 1.08;
    const Y = x => B - (x - lo) / (hi - lo) * (B - T), X = m => L + (m - 1) / 11 * (W - L - 120);
    [0, .5, 1].forEach(f => { const x = lo + f * (hi - lo);
      el(svg, "line", { x1: L, x2: X(12), y1: Y(x), y2: Y(x), stroke: f ? "#1d1c1a" : "#4d4943" });
      el(svg, "text", { x: L - 8, y: Y(x) + 4, fill: "#a39d92", "font-size": 11, "text-anchor": "end" }, VAR[v][1](x)); });
    MON.forEach((m, i) => el(svg, "text", { x: X(i + 1), y: B + 16, fill: "#a39d92", "font-size": 11, "text-anchor": "middle" }, m));
    const labels = [];
    zones.forEach(z => { const zr = rows.filter(r => r.zone === z).sort((p, q) => p.month - q.month), c = ZC[z] || "#cfc8b8";
      el(svg, "path", { d: zr.map((r, i) => `${i ? "L" : "M"}${X(r.month).toFixed(1)},${Y(r[v]).toFixed(1)}`).join(""), fill: "none", stroke: c, "stroke-width": 1.8 });
      zr.forEach(r => { const dot = el(svg, "circle", { cx: X(r.month), cy: Y(r[v]), r: 3, fill: c });
        dot.addEventListener("mousemove", ev => showTip(ev, `<b>${esc(z)} · month ${r.month}</b><br>${VAR[v][0]}: ${VAR[v][1](r[v])}`)); dot.addEventListener("mouseleave", hideTip); });
      const last = zr[zr.length - 1]; if (last) labels.push({ z, c, y: Y(last[v]) + 4 }); });
    labels.sort((p, q) => p.y - q.y).forEach((l, i, a) => { if (i && l.y - a[i - 1].y < 14) l.y = a[i - 1].y + 14;
      el(svg, "text", { x: X(12) + 10, y: l.y, fill: l.c, "font-size": 12.5 }, l.z); });
    $("zonesCap").textContent = `Fig. 8b · ${VAR[v][0]} by month and climate zone, Jul 2022 to Dec 2024 (NASA POWER weather, Black Marble cloud mask).`;
  }
  document.querySelectorAll("#zonePills .pill").forEach(b => b.onclick = () => { document.querySelectorAll("#zonePills .pill").forEach(x => x.classList.toggle("on", x === b)); draw(b.dataset.v); });
  draw("rain_mm"); show("sanity-block");
})();

// ---------------------------------------------------------------- technical · paired bootstrap of the 2024 error
if (has("bootstrap")) (function () {
  const NICE = { "Random Forest": "Forest", "Random Forest, no weather": "forest, no weather", "Baseline (city × month)": "baseline",
                 "MLR": "Linear", "MLR, no weather": "linear, no weather", "KNN": "KNN" };
  const nice = (m, first) => { const n = NICE[m] || m; return first ? n.charAt(0).toUpperCase() + n.slice(1) : n; };
  const rows = RS.bootstrap.map(r => ({ ...r, est: r.diff, label: `${nice(r.a, true)} − ${nice(r.b)}` }));
  whisker($("boot"), rows, { L: 230, d: 2, left: "← first model better", right: "second better →" });
  const twin = RS.bootstrap.find(r => r.a === "Random Forest" && r.b === "Random Forest, no weather");
  const base = RS.bootstrap.find(r => r.a === "Random Forest" && String(r.b).startsWith("Baseline"));
  const rf = D.metrics.find(m => m.model === "Random Forest" && m.group === "all 16");
  const parts = [];
  if (base) parts.push(`Against the location-only baseline, the forest's 2024 error changes by ${fmt(base.diff, 2)} points (95% range ${rng(base, 2)}; better in ${pct(base.share_a_better)} of resamples).`);
  if (twin) parts.push(`Against its own no-weather twin: ${fmt(twin.diff, 2)} (${rng(twin, 2)}).`);
  if (base && twin) parts.push(base.hi < 0 && twin.hi < 0 ? "Both gains survive resampling" + (rf ? `, but they are tiny next to a typical miss of ${rf.MAE.toFixed(1)} points.` : ".")
                                                         : "At least one gain is within noise, so weather does not reliably improve the forecast.");
  $("boot-txt").textContent = parts.join(" ");
  show("boot-block");
})();

// ---------------------------------------------------------------- model card numbers
(function () {
  const g = D.metrics.filter(m => m.group === "all 16"), rf = g.find(m => m.model === "Random Forest"), base = g.find(m => m.model.startsWith("Baseline"));
  if (rf && base) $("card-perf").textContent = `2024 MAE ${rf.MAE.toFixed(2)} points against ${base.MAE.toFixed(2)} for the city × month baseline; R² ${rf.R2.toFixed(2)}. Weather adds little.`;
  const m = D.meta; if (m.rows && m.cities) $("card-unit").textContent = `One regional capital on one night · ${m.cities} capitals × ${Math.round(m.rows / m.cities)} nights = ${m.rows.toLocaleString()} rows, ${m.usable_nights.toLocaleString()} usable clear nights`;
})();

// ---------------------------------------------------------------- links (docs/links.js); empty links are removed
(function () {
  const LK = window.LINKS || {};
  document.querySelectorAll("a[data-link]").forEach(a => { const u = String(LK[a.dataset.link] || "").trim();
    if (!u) { a.remove(); return; }
    a.href = u; if (/^https?:\/\//.test(u)) { a.target = "_blank"; a.rel = "noopener"; } });
  document.querySelectorAll("p.links").forEach(p => { if (!p.querySelector("a")) p.remove(); });
})();

// ---------------------------------------------------------------- nav highlight
const links = [...document.querySelectorAll("nav a[href^='#']")];
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(l => l.classList.toggle("on", l.getAttribute("href") === "#" + e.target.id)); }), { rootMargin: "-40% 0px -55% 0px" });
links.forEach(l => { const t = document.querySelector(l.getAttribute("href")); if (t && t.id !== "top") io.observe(t); });
})();
