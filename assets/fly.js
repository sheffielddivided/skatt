/* Studie 25 – Flytrafikken (Avinor) */
(async function () {
  const S = window.Skatt;
  const tip = S.tooltip();
  const [d, topo] = await Promise.all([
    fetch("data/fly.json").then((r) => r.json()),
    fetch("data/norge-2024.topo.json").then((r) => r.json()),
  ]);
  const M = d.months, N = M.length, L = N - 1, A = d.airports;
  const KEYS = ["dom", "int", "off", "tr", "dom_t", "int_t"];
  const mLabel = (i) => `${S.MONTHS[+M[i].slice(5) - 1]} ${M[i].slice(0, 4)}`;
  const mShort = (i) => `${S.MONTHS_SHORT[+M[i].slice(5) - 1]}. ${M[i].slice(0, 4)}`;

  // ---------------------------------------------------------------- data
  const tot = (a, i) => (a.dom[i] == null ? null : a.dom[i] + a.int[i] + a.off[i]);
  const sumR = (arr, i, n = 12) => { if (i - n + 1 < 0) return null; let s = 0; for (let k = i - n + 1; k <= i; k++) { if (arr[k] == null) return null; s += arr[k]; } return s; };
  // a.L = siste måned med tall (Eurostat ligger gjerne en måned eller to etter Avinor)
  Object.values(A).forEach((a) => { a.t = M.map((_, i) => tot(a, i)); a.L = a.t.reduce((p, v, i) => (v != null ? i : p), -1); });
  const isEu = (c) => A[c].src === "eurostat";
  const active = Object.keys(A).filter((c) => A[c].L >= L - 3 && sumR(A[c].t, A[c].L) > 0);
  const avinor = active.filter((c) => !isEu(c)), others = active.filter(isEu);
  const gone = Object.keys(A).filter((c) => !active.includes(c)).map((c) => ({ c, last: A[c].t.reduce((p, v, i) => (v > 0 ? i : p), -1) })).filter((g) => g.last >= 0).sort((a, b) => b.last - a.last);
  // Summene: bare lufthavnene som er med i dag, også bakover, slik at årene kan sammenlignes.
  // ALL = Avinors lufthavner. NOR = alle med rutetrafikk (Avinor + Torp og Haugesund fra Eurostat), bare måneder alle har tall for.
  function total(nm, codes) {
    const o = { name: nm, fylke: "" };
    KEYS.concat("t").forEach((k) => (o[k] = M.map((_, i) => (codes.some((c) => A[c].t[i] == null) ? null : d3.sum(codes, (c) => A[c][k][i] || 0)))));
    ["tr", "dom_t", "int_t"].forEach((k) => { if (codes.some(isEu)) o[k] = o[k].map(() => null); });
    o.L = o.t.reduce((p, v, i) => (v != null ? i : p), -1);
    return o;
  }
  A.ALL = total("Alle Avinors lufthavner", avinor);
  const ALL = A.ALL;
  if (others.length) A.NOR = total("Alle lufthavner med rutetrafikk", active);
  const name = (c) => A[c].name;
  const yr = (i) => +M[i].slice(0, 4);
  const i19 = M.map((m, i) => (m.startsWith("2019") ? i : -1)).filter((i) => i >= 0);
  const sum19 = (a, k) => (i19.length === 12 ? d3.sum(i19, (i) => a[k][i]) : null);
  // nøkkeltall per lufthavn (siste 12 måneder)
  const ch = (a, b) => (a == null || !b ? null : (100 * (a - b)) / b);
  function stats(c) {
    const a = A[c], E = a.L, r12 = sumR(a.t, E), p12 = sumR(a.t, E - 12);
    const dom = sumR(a.dom, E), int = sumR(a.int, E), off = sumR(a.off, E);
    const tr1 = sumR(a.dom_t, E), tr2 = sumR(a.int_t, E), trf = tr1 == null || tr2 == null ? null : tr1 + tr2;
    const t19 = i19.length === 12 ? d3.sum(i19, (i) => a.t[i]) : null;
    return { id: c, name: a.name, fylke: a.fylke, E, src: a.src === "eurostat" ? "Eurostat" : "Avinor", r12, p12, yoy: ch(r12, p12), t19, v19: t19 ? (100 * r12) / t19 : null,
      dom, int, off, intl: r12 ? (100 * int) / r12 : null, trf: r12 && trf != null ? (100 * trf) / r12 : null, last: a.t[E], lastYoy: ch(a.t[E], a.t[E - 12]) };
  }
  const ST = {};
  active.concat("ALL", A.NOR ? ["NOR"] : []).forEach((c) => (ST[c] = stats(c)));
  const thru = (c) => (ST[c] && ST[c].E < L ? ` (til og med ${mLabel(ST[c].E)})` : "");

  // ---------------------------------------------------------------- hendelser
  const EVENTS = [
    ["2016-06", "Flypassasjeravgiften innføres 1. juni 2016: 80 kroner per avreise fra norsk lufthavn."],
    ["2017-04", "Narvik lufthavn Framnes legges ned. Trafikken flyttes til Harstad/Narvik lufthavn Evenes."],
    ["2020-03", "Koronapandemien: Norge stenger ned 12. mars 2020, og flytrafikken faller med over 90 prosent."],
    ["2022-02", "De siste nasjonale koronatiltakene oppheves 12. februar 2022."],
    ["2022-07", "SAS-pilotene streiker 4.–19. juli 2022."],
    ["2023-01", "Flyselskapet Flyr går konkurs 31. januar 2023."],
  ].map(([m, t]) => [M.indexOf(m), t]).filter((e) => e[0] >= 0);

  // ---------------------------------------------------------------- tilstand
  const st = { ap: "ALL", mode: "m", meas: "yoy" };
  (function readHash() { const h = new URLSearchParams(location.hash.slice(1)); if (A[h.get("a")]) st.ap = h.get("a"); if (["vol", "yoy", "v19", "intl"].includes(h.get("m"))) st.meas = h.get("m"); })();
  const writeHash = () => history.replaceState(null, "", "#" + new URLSearchParams({ a: st.ap, m: st.meas }).toString());
  const apSel = document.getElementById("ap");
  const byVol = avinor.slice().sort((a, b) => ST[b].r12 - ST[a].r12);
  const opt = (c) => `<option value="${c}">${S.escapeHtml(name(c))}</option>`;
  apSel.innerHTML = opt("ALL") + (A.NOR ? opt("NOR") : "") + `<optgroup label="Avinors lufthavner etter størrelse">${byVol.map(opt).join("")}</optgroup>`
    + (others.length ? `<optgroup label="Andre lufthavner (Eurostat)">${others.map(opt).join("")}</optgroup>` : "")
    + (gone.length ? `<optgroup label="Ikke lenger med i Avinors tall">${gone.map((g) => `<option value="${g.c}">${S.escapeHtml(name(g.c))}</option>`).join("")}</optgroup>` : "");
  apSel.value = st.ap;
  apSel.onchange = () => pick(apSel.value);
  function pick(c, scroll) {
    st.ap = c; apSel.value = c; writeHash();
    top(); rank(); fmap();
    if (scroll) document.querySelector(".controls").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function seg(id, cur, cb) {
    const el = document.getElementById(id);
    el.querySelectorAll("button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.v === cur));
      b.onclick = () => { el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); cb(b.dataset.v); };
    });
  }
  seg("mode", st.mode, (v) => { st.mode = v; ts(); });
  seg("meas", st.meas, (v) => { st.meas = v; writeHash(); rank(); fmap(); });

  const mio = (v) => (v == null ? "–" : v >= 1e6 ? `${S.nf1.format(v / 1e6)} mill.` : S.int(v));
  const mioS = (v) => (v == null ? "–" : v >= 1e6 ? `${S.nf1.format(v / 1e6)} mill.` : v >= 1e4 ? `${S.int(Math.round(v / 1000))} 000` : S.int(v));
  const chg = (v) => (v == null ? "–" : S.pct(v, Math.abs(v) < 10 ? 1 : 0, true));

  // ---------------------------------------------------------------- KPI
  function kpis() {
    const a = ALL, s = ST.ALL, y = yr(L), mo = +M[L].slice(5);
    const ytd = M.map((m, i) => (yr(i) === y ? i : -1)).filter((i) => i >= 0);
    const ytdP = ytd.map((i) => i - 12).filter((i) => i >= 0);
    const yv = d3.sum(ytd, (i) => a.t[i]), yp = ytdP.length === ytd.length ? d3.sum(ytdP, (i) => a.t[i]) : null;
    const d19 = sum19(a, "dom"), n19 = sum19(a, "int");
    const cards = [
      { l: "Passasjerer siste 12 måneder", v: mio(s.r12), s: `Avinors lufthavner, ${chg(s.yoy)} fra 12 måneder før${A.NOR ? ` · ${mio(ST.NOR.r12)} med ${others.map(name).join(" og ")}${thru("NOR")}` : ""}` },
      { l: `Passasjerer i ${mLabel(L)}`, v: mio(a.t[L]), s: `${chg(s.lastYoy)} fra ${S.MONTHS[mo - 1]} ${y - 1}` },
      { l: `Hittil i ${y}`, v: mio(yv), s: `${chg(ch(yv, yp))} fra samme periode i ${y - 1}` },
      { l: "Mot 2019, før pandemien", v: S.pct(s.v19, 0), s: `Innland ${S.pct((100 * s.dom) / d19, 0)} · utland ${S.pct((100 * s.int) / n19, 0)} av 2019-nivået (siste 12 måneder)` },
    ];
    document.getElementById("kpis").innerHTML = cards.map((c) => `<div class="card kpi"><div class="l">${c.l}</div><div class="v">${c.v}</div><div class="s">${c.s}</div></div>`).join("");
  }

  // ---------------------------------------------------------------- tidsserie (stablet)
  const PARTS = [["dom", "Innland", "var(--series-1)"], ["int", "Utland", "var(--series-2)"], ["off", "Offshore (helikopter)", "var(--series-3)"]];
  function top() {
    const a = A[st.ap], s = ST[st.ap];
    const note = document.getElementById("ap-note");
    if (st.ap === "ALL") note.textContent = `Summen av de ${avinor.length} lufthavnene Avinor driver i dag, også for årene før. Velg en lufthavn for å se den alene.`;
    else if (st.ap === "NOR") note.textContent = `Avinors ${avinor.length} lufthavner pluss ${others.map(name).join(" og ")}, som drives av private selskaper. Tallene for disse er fra Eurostat, som ligger litt etter Avinor, så summen går til og med ${mLabel(s.E)}. Eurostat skiller ikke ut transfer og offshore.`;
    else if (!s) { const g = gone.find((x) => x.c === st.ap); note.textContent = `${a.name} er ikke med i Avinors tall etter ${mLabel(g.last)}.`; }
    else note.textContent = `${a.name}${a.fylke ? ` (${a.fylke})` : ""}: ${mio(s.r12)} passasjerer siste 12 måneder${thru(st.ap)}, ${chg(s.yoy)} fra året før.${isEu(st.ap) ? " Lufthavnen drives ikke av Avinor, og tallene er fra Eurostat." : ""} ${S.pct(s.intl, 0)} reiste til eller fra utlandet${s.trf >= 5 ? `, og ${S.pct(s.trf, 0)} byttet fly her` : ""}.`;
    ts(); ix(); heat();
  }
  function ts() {
    const a = A[st.ap], el = document.getElementById("ts"), r12 = st.mode === "r12";
    document.getElementById("ts-title").textContent = `${a.name}: passasjerer ${r12 ? "siste 12 måneder" : "per måned"}`;
    document.getElementById("ts-sub").textContent = r12
      ? "Hvert punkt er summen av de 12 siste månedene. Da forsvinner sesongene, og du ser trenden."
      : "Sommeren er høysesong for utenlandsreiser. Hold musen over grafen for å se tallene.";
    const parts = PARTS.filter(([k]) => d3.max(a[k]) > 0);
    document.getElementById("ts-legend").innerHTML = parts.map(([, n, c]) => `<span class="item"><span class="sw" style="background:${c}"></span>${n}</span>`).join("");
    const i0 = r12 ? 11 : 0, idx = d3.range(i0, N).filter((i) => a.t[i] != null);
    const val = (k, i) => (r12 ? sumR(a[k], i) : a[k][i]);
    const rows = idx.map((i) => { const o = { i }; parts.forEach(([k]) => (o[k] = val(k, i) || 0)); return o; });
    const stack = d3.stack().keys(parts.map((p) => p[0]))(rows);
    const w = Math.max(320, el.clientWidth || 900), h = w < 560 ? 280 : 360, m = { t: 16, r: 14, b: 28, l: 54 };
    el.innerHTML = "";
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${w} ${h}`);
    const x = d3.scaleLinear([i0, L], [m.l, w - m.r]);
    const y = d3.scaleLinear([0, d3.max(rows, (r) => d3.sum(parts, ([k]) => r[k])) * 1.06 || 1], [h - m.b, m.t]).nice();
    const yf = (v) => (y.domain()[1] >= 2e6 ? S.nf0.format(v / 1e6) + " mill." : y.domain()[1] >= 2e4 ? S.nf0.format(v / 1000) + " k" : S.int(v));
    svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(w - m.l - m.r)).tickFormat(""));
    svg.append("g").attr("class", "axis y").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(yf).tickPadding(6));
    const yrs = d3.range(yr(i0), yr(L) + 1).map((yy) => M.indexOf(`${yy}-01`)).filter((i) => i >= i0);
    const step = w < 560 ? 2 : 1;
    svg.append("g").attr("class", "axis x").attr("transform", `translate(0,${h - m.b})`).call(d3.axisBottom(x).tickValues(yrs.filter((_, k) => k % step === 0)).tickFormat((i) => M[i].slice(0, 4)).tickSizeOuter(0));
    const area = d3.area().x((p) => x(p.data.i)).y0((p) => y(p[0])).y1((p) => y(p[1])).curve(d3.curveMonotoneX);
    svg.append("g").selectAll("path").data(stack).join("path").attr("fill", (s) => parts.find((p) => p[0] === s.key)[2]).attr("fill-opacity", 0.9).attr("d", area);
    // 2019-nivå som referanse
    if (i19.length === 12) {
      const ref = r12 ? sum19(a, "t") : null;
      if (ref) {
        svg.append("line").attr("class", "annot").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(ref)).attr("y2", y(ref)).attr("stroke", "var(--text-3)").attr("stroke-dasharray", "4 4");
        svg.append("text").attr("x", w - m.r - 4).attr("y", y(ref) - 6).attr("text-anchor", "end").attr("fill", "var(--text-3)").attr("font-size", 11.5).text("Nivået i 2019");
      }
    }
    const ol = document.getElementById("events");
    if (st.ap === "ALL" || st.ap === "NOR") {
      const topY = (i) => y(d3.sum(parts, ([k]) => val(k, i) || 0));
      EVENTS.forEach(([i, t], k) => {
        if (i < i0) return;
        const g = svg.append("g").attr("class", "ev").attr("transform", `translate(${x(i)},${Math.max(m.t + 10, topY(i) - 14)})`)
          .on("mousemove", (e) => tip.show(`<div class="tt-title">${mLabel(i)}</div><div style="max-width:260px">${S.escapeHtml(t)}</div>`, e.clientX, e.clientY))
          .on("mouseleave", () => tip.hide());
        g.append("circle").attr("r", 9).attr("fill", "var(--text)");
        g.append("text").attr("text-anchor", "middle").attr("dy", 4).attr("fill", "var(--surface)").attr("font-size", 11).attr("font-weight", 700).text(k + 1);
      });
      ol.innerHTML = EVENTS.map(([i, t], k) => `<li><span class="n">${k + 1}</span><b>${mShort(i)}</b><span>${S.escapeHtml(t)}</span></li>`).join("");
      ol.hidden = false;
    } else { ol.innerHTML = ""; ol.hidden = true; }
    const cross = svg.insert("line", ".ev").attr("y1", m.t).attr("y2", h - m.b).attr("stroke", "var(--border-strong)").style("display", "none");
    svg.insert("rect", ".ev").attr("x", m.l).attr("y", m.t).attr("width", w - m.l - m.r).attr("height", h - m.b - m.t).attr("fill", "transparent")
      .on("mousemove", (e) => {
        const i = Math.round(x.invert(d3.pointer(e)[0]));
        if (i < i0 || i > L || a.t[i] == null) return;
        cross.style("display", null).attr("x1", x(i)).attr("x2", x(i));
        const T = val("t", i), P = i - 12 >= 0 ? val("t", i - 12) : null;
        tip.show(`<div class="tt-title">${r12 ? `12 måneder til og med ${mLabel(i)}` : mLabel(i)}</div>${parts.slice().reverse().map(([k, n, c]) => `<div class="tt-row"><span><span class="key" style="background:${c}"></span>${n}</span><b>${S.int(val(k, i))}</b></div>`).join("")}<div class="tt-row"><span>Sum</span><b>${S.int(T)}</b></div>${P ? `<div class="tt-row"><span>Endring fra året før</span><b>${chg(ch(T, P))}</b></div>` : ""}`, e.clientX, e.clientY);
      })
      .on("mouseleave", () => { tip.hide(); cross.style("display", "none"); });
  }

  // ---------------------------------------------------------------- indeks mot 2019
  function ix() {
    const a = A[st.ap], el = document.getElementById("ix");
    const ser = [["dom", "Innland", "var(--series-1)"], ["int", "Utland", "var(--series-2)"], ["t", "Totalt", "var(--text)"]]
      .filter(([k]) => (sum19(a, k) || 0) >= 1000);
    document.getElementById("ix-legend").innerHTML = ser.map(([, n, c]) => `<span class="item"><span class="sw line" style="background:${c}"></span>${n}</span>`).join("");
    el.innerHTML = "";
    const w = Math.max(300, el.clientWidth || 500), h = 300, m = { t: 14, r: 48, b: 28, l: 40 };
    if (!ser.length) { el.innerHTML = `<p class="note">${S.escapeHtml(a.name)} har ikke tall for hele 2019.</p>`; return; }
    const i0 = Math.max(11, M.indexOf("2019-12")), idx = d3.range(i0, N);
    const pts = ser.map(([k, n, c]) => ({ k, n, c, p: idx.map((i) => { const v = sumR(a[k], i); return [i, v == null ? null : (100 * v) / sum19(a, k)]; }).filter((p) => p[1] != null) }));
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${w} ${h}`);
    const x = d3.scaleLinear([i0, L], [m.l, w - m.r]);
    const vals = pts.flatMap((s) => s.p.map((p) => p[1]));
    const y = d3.scaleLinear([Math.min(0, d3.min(vals)), Math.max(110, d3.max(vals) * 1.04)], [h - m.b, m.t]).nice();
    svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(w - m.l - m.r)).tickFormat(""));
    svg.append("g").attr("class", "axis y").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickPadding(6));
    const yrs = d3.range(2020, yr(L) + 1).map((yy) => M.indexOf(`${yy}-01`)).filter((i) => i >= i0);
    svg.append("g").attr("class", "axis x").attr("transform", `translate(0,${h - m.b})`).call(d3.axisBottom(x).tickValues(yrs.filter((_, k) => w > 420 || k % 2 === 0)).tickFormat((i) => M[i].slice(0, 4)).tickSizeOuter(0));
    svg.append("line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(100)).attr("y2", y(100)).attr("stroke", "var(--text-3)").attr("stroke-dasharray", "4 4");
    const labs = [];
    pts.forEach((s) => {
      svg.append("path").datum(s.p).attr("fill", "none").attr("stroke", s.c).attr("stroke-width", s.k === "t" ? 2.5 : 2).attr("d", d3.line().x((p) => x(p[0])).y((p) => y(p[1])));
      const lp = s.p[s.p.length - 1];
      if (lp) labs.push({ y: y(lp[1]) + 4, t: S.nf0.format(lp[1]), c: s.c });
    });
    labs.sort((p, q) => p.y - q.y);
    for (let k = 1; k < labs.length; k++) if (labs[k].y - labs[k - 1].y < 13) labs[k].y = labs[k - 1].y + 13;
    labs.forEach((l) => svg.append("text").attr("x", w - m.r + 6).attr("y", l.y).attr("fill", l.c).attr("font-size", 12).attr("font-weight", 650).text(l.t));
    const cross = svg.append("line").attr("y1", m.t).attr("y2", h - m.b).attr("stroke", "var(--border-strong)").style("display", "none");
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", w - m.l - m.r).attr("height", h - m.b - m.t).attr("fill", "transparent")
      .on("mousemove", (e) => {
        const i = Math.round(x.invert(d3.pointer(e)[0]));
        if (i < i0 || i > L) return;
        cross.style("display", null).attr("x1", x(i)).attr("x2", x(i));
        tip.show(`<div class="tt-title">12 måneder til og med ${mLabel(i)}</div>${pts.map((s) => { const p = s.p.find((q) => q[0] === i); return `<div class="tt-row"><span><span class="key" style="background:${s.c}"></span>${s.n}</span><b>${p ? S.nf0.format(p[1]) : "–"}</b></div>`; }).join("")}<div class="note">2019 = 100</div>`, e.clientX, e.clientY);
      })
      .on("mouseleave", () => { tip.hide(); cross.style("display", "none"); });
  }

  // ---------------------------------------------------------------- sesong (varmekart år × måned)
  const seqRamp = () => (S.isDark() ? ["#16263a", "#0d366b", "#1c5cab", "#2a78d6", "#5598e7", "#86b6ef", "#cde2fb"] : ["#eef4fc", "#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#0d366b"]);
  function heat() {
    const a = A[st.ap], el = document.getElementById("heat");
    const years = d3.range(yr(0), yr(L) + 1);
    document.getElementById("hm-sub").textContent = `Passasjerer per måned. Jo ${S.isDark() ? "lysere" : "mørkere"}, jo flere. Hver farge har like mange måneder. Fargene gjelder bare ${st.ap === "ALL" || st.ap === "NOR" ? "summen" : a.name}.`;
    const w = Math.max(300, el.clientWidth || 500), m = { t: 22, r: 8, b: 6, l: 40 };
    const cw = (w - m.l - m.r) / 12, chh = Math.min(22, Math.max(15, cw * 0.55)), h = m.t + m.b + years.length * chh;
    el.innerHTML = "";
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${w} ${h}`);
    const vals = a.t.filter((v) => v != null && v > 0);
    const ramp = seqRamp();
    const col = d3.scaleQuantile(vals.length ? vals : [0, 1], ramp);
    S.MONTHS_SHORT.forEach((mn, k) => svg.append("text").attr("x", m.l + cw * k + cw / 2).attr("y", 14).attr("text-anchor", "middle").text(w < 420 ? mn[0].toUpperCase() : mn));
    years.forEach((yy, r) => {
      svg.append("text").attr("x", m.l - 6).attr("y", m.t + r * chh + chh / 2 + 4).attr("text-anchor", "end").text(yy);
      for (let k = 0; k < 12; k++) {
        const i = M.indexOf(`${yy}-${String(k + 1).padStart(2, "0")}`);
        const v = i >= 0 ? a.t[i] : null;
        svg.append("rect").attr("class", "c").attr("x", m.l + cw * k + 1).attr("y", m.t + r * chh + 1).attr("width", cw - 2).attr("height", chh - 2).attr("rx", 2)
          .attr("fill", v == null ? "transparent" : v === 0 ? "var(--map-empty)" : col(v)).attr("stroke", v == null ? "var(--border)" : "none")
          .on("mousemove", (e) => { if (v == null) return; const p = i >= 12 ? a.t[i - 12] : null; tip.show(`<div class="tt-title">${mLabel(i)}</div><div class="tt-row"><span>Passasjerer</span><b>${S.int(v)}</b></div>${p ? `<div class="tt-row"><span>Endring fra året før</span><b>${chg(ch(v, p))}</b></div>` : ""}`, e.clientX, e.clientY); })
          .on("mouseleave", () => tip.hide());
      }
    });
  }

  // ---------------------------------------------------------------- kart og rangering
  const MEAS = {
    vol: { t: "Passasjerer siste 12 måneder", get: (s) => s.r12, fmt: mioS, div: false },
    yoy: { t: "Endring fra året før", get: (s) => s.yoy, fmt: chg, div: true, sub: "Siste 12 måneder mot de 12 månedene før." },
    v19: { t: "Siste 12 måneder mot 2019", get: (s) => (s.v19 == null ? null : s.v19 - 100), fmt: (v) => (v == null ? "–" : S.pct(v + 100, 0)), div: true, sub: "Passasjerer siste 12 måneder som prosent av hele 2019. Over 100 % betyr flere enn før pandemien." },
    intl: { t: "Andel som reiser til eller fra utlandet", get: (s) => s.intl, fmt: (v) => S.pct(v, 0), div: false, sub: "Utenlandspassasjerer som andel av alle, siste 12 måneder." },
  };
  const divRamp = () => (S.isDark()
    ? ["#c2481c", "#d95926", "#e98a5c", "#6a6963", "#5598e7", "#2a78d6", "#1c5cab"]
    : ["#b2441a", "#eb6834", "#f3a77f", "#d9d7cf", "#86b6ef", "#3987e5", "#184f95"]);
  function colorFor(meas) {
    const ms = MEAS[meas];
    if (meas === "vol") return () => "var(--series-1)";
    if (!ms.div) { const r = seqRamp().slice(1); return d3.scaleThreshold([5, 10, 20, 30, 45, 60], r); }
    const TH = meas === "yoy" ? [-15, -5, -1.5, 1.5, 5, 15] : [-25, -10, -2.5, 2.5, 10, 25];
    const sc = d3.scaleThreshold(TH, divRamp());
    return (v) => (v == null ? "var(--map-empty)" : sc(v));
  }
  function rank() {
    const ms = MEAS[st.meas], el = document.getElementById("rank");
    const rows = active.map((c) => ST[c]).filter((s) => ms.get(s) != null).sort((p, q) => ms.get(q) - ms.get(p));
    document.getElementById("r-sub").textContent = `${ms.t}. ${rows.length} lufthavner.`;
    const col = colorFor(st.meas);
    const mx = d3.max(rows, (s) => Math.abs(ms.get(s))) || 1;
    el.innerHTML = rows.map((s, k) => {
      const v = ms.get(s), wpc = (Math.abs(v) / mx) * (ms.div ? 50 : 100);
      const bar = ms.div ? `<div class="bw div"><div class="b" style="left:${v >= 0 ? 50 : 50 - wpc}%;width:${wpc}%;background:${col(v)}"></div></div>` : `<div class="bw"><div class="b" style="left:0;width:${wpc}%;background:${st.meas === "vol" ? "var(--series-1)" : col(v)}"></div></div>`;
      return `<div class="r${s.id === st.ap ? " pick" : ""}" data-c="${s.id}"><span class="i">${k + 1}</span><span>${S.escapeHtml(s.name)}</span>${bar}<span class="v">${ms.fmt(v)}</span></div>`;
    }).join("");
    el.querySelectorAll(".r").forEach((r) => (r.onclick = () => pick(r.dataset.c === st.ap ? "ALL" : r.dataset.c, true)));
  }
  const fylker = topojson.feature(topo, topo.objects.fylker);
  function fmap() {
    const ms = MEAS[st.meas], el = document.getElementById("map");
    document.getElementById("m-title").textContent = ms.t;
    document.getElementById("m-sub").textContent = (ms.sub ? ms.sub + " " : "") + "Sirklene er like store som antall passasjerer.";
    const w = Math.max(300, el.clientWidth || 600), h = Math.round(w * 1.12);
    el.innerHTML = "";
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${w} ${h}`);
    const proj = d3.geoTransverseMercator().rotate([-15, -65]).fitExtent([[10, 10], [w - 10, h - 50]], fylker);
    const path = d3.geoPath(proj);
    svg.append("g").selectAll("path").data(fylker.features).join("path").attr("class", "land").attr("d", path);
    // Svalbard i eget innfelt vindu oppe til venstre
    const ib = { x: 14, y: 14, w: Math.min(110, w * 0.22), h: Math.min(80, w * 0.16) };
    svg.append("rect").attr("class", "inset").attr("x", ib.x).attr("y", ib.y).attr("width", ib.w).attr("height", ib.h).attr("rx", 6);
    svg.append("text").attr("x", ib.x + 8).attr("y", ib.y + 16).attr("fill", "var(--text-3)").attr("font-size", 11.5).text("Svalbard");
    const pos = (c) => (c === "LYR" ? [ib.x + ib.w / 2, ib.y + ib.h / 2 + 8] : proj([A[c].lon, A[c].lat]));
    const maxV = d3.max(active, (c) => ST[c].r12);
    const r = d3.scaleSqrt([0, maxV], [0, Math.max(22, w * 0.07)]);
    const col = colorFor(st.meas);
    const list = active.filter((c) => A[c].lat != null).sort((p, q) => ST[q].r12 - ST[p].r12);
    svg.append("g").selectAll("circle").data(list).join("circle")
      .attr("class", (c) => "b" + (c === st.ap ? " sel" : ""))
      .attr("cx", (c) => pos(c)[0]).attr("cy", (c) => pos(c)[1]).attr("r", (c) => Math.max(2.5, r(ST[c].r12)))
      .attr("fill", (c) => (st.meas === "vol" ? "var(--series-1)" : col(ms.get(ST[c])))).attr("fill-opacity", st.meas === "vol" ? 0.75 : 0.92)
      .on("mousemove", (e, c) => { const s = ST[c]; tip.show(`<div class="tt-title">${S.escapeHtml(s.name)}</div><div class="tt-row"><span>Siste 12 måneder</span><b>${S.int(s.r12)}</b></div><div class="tt-row"><span>Endring fra året før</span><b>${chg(s.yoy)}</b></div><div class="tt-row"><span>Mot 2019</span><b>${s.v19 == null ? "–" : S.pct(s.v19, 0)}</b></div><div class="tt-row"><span>Andel utland</span><b>${S.pct(s.intl, 0)}</b></div>`, e.clientX, e.clientY); })
      .on("mouseleave", () => tip.hide())
      .on("click", (e, c) => pick(c === st.ap ? "ALL" : c, true));
    const labN = w < 480 ? 6 : 12;
    list.slice(0, labN).concat(st.ap !== "ALL" && list.indexOf(st.ap) >= labN ? [st.ap] : []).forEach((c) => {
      const [px, py] = pos(c), rr = Math.max(2.5, r(ST[c].r12));
      svg.append("text").attr("class", "lab").attr("x", px + rr + 4).attr("y", py + 4).text(A[c].name);
    });
    // tegnforklaring
    const lg = svg.append("g").attr("class", "lg").attr("transform", `translate(14,${h - 34})`);
    if (st.meas === "vol") {
      [1e5, 1e6, 1e7].filter((v) => v < maxV * 1.2).forEach((v, k) => {
        const cx = 20 + k * 80;
        lg.append("circle").attr("cx", cx).attr("cy", 12).attr("r", r(v)).attr("fill", "none").attr("stroke", "var(--text-3)");
        lg.append("text").attr("x", cx + r(v) + 4).attr("y", 16).text(v >= 1e6 ? `${v / 1e6} mill.` : "100 000");
      });
    } else {
      const TH = ms.div ? (st.meas === "yoy" ? [-15, -5, -1.5, 1.5, 5, 15] : [-25, -10, -2.5, 2.5, 10, 25]) : [5, 10, 20, 30, 45, 60];
      const R = ms.div ? divRamp() : seqRamp().slice(1);
      const bw = Math.min(46, (w - 40) / R.length);
      R.forEach((c, k) => lg.append("rect").attr("x", k * bw).attr("y", 0).attr("width", bw - 2).attr("height", 10).attr("rx", 2).attr("fill", c));
      TH.forEach((t, k) => lg.append("text").attr("x", (k + 1) * bw - 1).attr("y", 24).attr("text-anchor", "middle").text(st.meas === "v19" ? S.nf0.format(t + 100) : (t > 0 && ms.div ? "+" : "") + S.nf1.format(t).replace(/,0$/, "").replace("-", "−")));
      lg.append("text").attr("x", R.length * bw + 6).attr("y", 9).text(st.meas === "v19" ? "% av 2019" : "%");
    }
  }

  // ---------------------------------------------------------------- tabell
  function table() {
    const rows = active.map((c) => ST[c]);
    document.getElementById("tbl-sub").textContent = `Siste 12 måneder, til og med ${mLabel(L)}${others.length ? ` (${others.map(name).join(" og ")}: til og med ${mLabel(d3.min(others, (c) => ST[c].E))}, fra Eurostat)` : ""}. Klikk på en rad for å se lufthavnen i grafene. Transfer er passasjerer som bytter fly.`;
    S.sortableTable(document.getElementById("table"), [
      { key: "name", label: "Lufthavn", text: true },
      { key: "fylke", label: "Fylke", text: true },
      { key: "r12", label: "Passasjerer", fmt: S.int },
      { key: "yoy", label: "Endring fra året før", fmt: chg },
      { key: "v19", label: "Mot 2019", fmt: (v) => (v == null ? "–" : S.pct(v, 0)) },
      { key: "dom", label: "Innland", fmt: S.int },
      { key: "int", label: "Utland", fmt: S.int },
      { key: "off", label: "Offshore", fmt: (v) => (v ? S.int(v) : "–") },
      { key: "intl", label: "Andel utland", fmt: (v) => S.pct(v, 0) },
      { key: "trf", label: "Andel transfer", fmt: (v) => S.pct(v, 0) },
      { key: "src", label: "Kilde", text: true },
    ], rows, { sortKey: "r12", dir: -1, onRow: (c) => pick(c, true) });
    document.getElementById("csv").onclick = () => {
      const head = ["Måned", "IATA", "Lufthavn", "Fylke", "Kilde", "Innland", "Utland", "Offshore", "Passasjerer", "Transfer innland", "Transfer utland", "Transitt"];
      const out = [head];
      Object.keys(A).filter((c) => c !== "ALL" && c !== "NOR").sort().forEach((c) => M.forEach((m, i) => { const a = A[c]; if (a.t[i]) out.push([m, c, a.name, a.fylke, isEu(c) ? "Eurostat" : "Avinor", a.dom[i], a.int[i], a.off[i], a.t[i], a.dom_t[i], a.int_t[i], a.tr[i]]); }));
      S.downloadCsv("flypassasjerer.csv", out);
    };
  }

  // ---------------------------------------------------------------- tekst om lufthavner som er borte
  document.getElementById("which").textContent = `Avinor driver ${avinor.length} lufthavner i dag. Summen for Avinor er bare disse, også for årene før, slik at årene kan sammenlignes.`
    + (others.length ? ` ${others.map(name).join(" og ")} drives av private selskaper. Tallene for dem er fra Eurostat, og de er med i summen for alle lufthavner med rutetrafikk.` : "")
    + (gone.length ? ` Disse lufthavnene er lagt ned eller ikke lenger med i tallene, men kan velges i listen over: ${gone.map((g) => `${A[g.c].name} (til ${mShort(g.last)})`).join(", ")}.` : "");

  document.getElementById("updated").textContent = `Tall til og med ${mLabel(L)} · hentet ${d.updated}`;
  kpis(); top(); rank(); fmap(); table();
  S.onThemeChange(() => { ts(); ix(); heat(); rank(); fmap(); });
  let lastW = innerWidth, rt;
  window.addEventListener("resize", () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rt); rt = setTimeout(() => { ts(); ix(); heat(); fmap(); }, 200); });
})();
