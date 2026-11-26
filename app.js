/* Smart Sewage Management V2 — map + timeline */
(() => {
  const S = window.SSM;
  const $ = (s) => document.querySelector(s);

  const state = { scenario: "heavy", t: 0, playing: false, theme: "dark", review: {}, selected: null };
  try { state.theme = localStorage.getItem("ssm-theme") || "dark"; } catch (e) {}
  let night = S.simulateNight(S.SCENARIOS[state.scenario]);
  const scen = () => S.SCENARIOS[state.scenario];
  const fmtT = (t) => night.fmtT(Math.min(t, S.T_END));
  const sensorPts = () => night.points.filter((p) => p.sensor);

  /* ---------- themes ---------- */
  const THEMES = {
    dark:  { bg: "#061215", water: "#0b252b", park: "#0a1b1b", road: "#11252a", roadMajor: "#18343a", bld: "#13292e", bldOp: 0.82, glowBase: 0.22,
             low: "#2ee6c5", mid: "#f5b93a", hi: "#ff5a5f", core: "#bffcf0", cheap: "#2ee6c5", rain: "#8fc6d6" },
    light: { bg: "#eef3f2", water: "#bcdcd7", park: "#dbeae2", road: "#ffffff", roadMajor: "#ffffff", bld: "#ffffff", bldOp: 0.72, glowBase: 0.15,
             low: "#00a88c", mid: "#d99400", hi: "#d8323f", core: "#ffffff", cheap: "#00806f", rain: "#3c7d93" },
  };
  const T = () => THEMES[state.theme];
  const riskColor = (th) => ["interpolate", ["linear"], ["get", "risk"], 0, th.low, 0.42, th.low, 0.6, th.mid, 0.8, th.hi];

  /* ---------- geometry ---------- */
  const km = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180) * 111.32, (b[0] - a[0]) * 110.57);
  function edgeFeatures() {
    return S.EDGES.map(([a, b, size], i) => {
      const A = S.NODES[a], B = S.NODES[b];
      const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      let risk = 0.05;
      for (const p of night.points) risk = Math.max(risk, p.risk * Math.max(0.3, 1 - km(mid, [p.lat, p.lng]) / 2.2));
      return { type: "Feature", id: i, properties: { risk, size }, geometry: { type: "LineString", coordinates: [[A[1], A[0]], [B[1], B[0]]] } };
    });
  }
  const cheapNodes = (() => {
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const out = [];
    for (const [a, b] of S.EDGES) {
      const A = S.NODES[a], B = S.NODES[b];
      const n = Math.max(1, Math.round(km(A, B) / 0.55));
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n;
        out.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [A[1] + (B[1] - A[1]) * f + (r() - 0.5) * 0.002, A[0] + (B[0] - A[0]) * f + (r() - 0.5) * 0.0012] } });
      }
    }
    return { type: "FeatureCollection", features: out };
  })();
  function rainGeo(t) {
    const s = scen(), dt = t - s.peakT;
    const c = [52.367 + dt * 0.012, 4.893 + dt * 0.022];
    const strength = Math.min(1, S.rainAt(s, t) / 25 + 0.08);
    return {
      type: "FeatureCollection",
      features: [[3.6, 0.10], [2.4, 0.13], [1.3, 0.16]].map(([rad, op]) => {
        const coords = [];
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          coords.push([c[1] + (rad * 1.3 * Math.cos(a)) / (111.32 * Math.cos((c[0] * Math.PI) / 180)), c[0] + (rad * Math.sin(a)) / 110.57]);
        }
        return { type: "Feature", properties: { op: op * strength * (s.peak < 5 ? 0.5 : 1.0) }, geometry: { type: "Polygon", coordinates: [coords] } };
      }),
    };
  }

  /* ---------- map ---------- */
  const map = new maplibregl.Map({
    container: "map", center: [4.885, 52.372], zoom: 12.9, pitch: 52, bearing: -18, antialias: true,
    attributionControl: { compact: true },
    style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": T().bg } }] },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

  // basemap: OpenFreeMap (free, no key). Added separately so the sewer layer works even if tiles fail.
  function addBasemap() {
    const th = T(), before = "sewer-halo";
    map.addSource("omt", { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    map.addLayer({ id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": th.park } }, before);
    map.addLayer({ id: "landcover", type: "fill", source: "omt", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["grass", "wood"]]], paint: { "fill-color": th.park } }, before);
    map.addLayer({ id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": th.water } }, before);
    map.addLayer({ id: "roads-minor", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", ["minor", "service", "tertiary"]]], paint: { "line-color": th.road, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.3, 16, 2.5] } }, before);
    map.addLayer({ id: "roads-major", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", ["primary", "secondary", "trunk", "motorway"]]], paint: { "line-color": th.roadMajor, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.8, 16, 5] } }, before);
    map.addLayer({ id: "buildings", type: "fill-extrusion", source: "omt", "source-layer": "building", minzoom: 12, paint: {
      "fill-extrusion-color": th.bld,
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 10],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": th.bldOp,
    } }, "sewer-core");
  }

  map.on("load", () => {
    const th = T();
    map.addSource("sewer", { type: "geojson", data: { type: "FeatureCollection", features: edgeFeatures() } });
    map.addSource("cheap", { type: "geojson", data: cheapNodes });
    map.addSource("rain", { type: "geojson", data: rainGeo(0) });
    map.addLayer({ id: "sewer-halo", type: "line", source: "sewer", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": riskColor(th), "line-width": 18, "line-blur": 14, "line-opacity": 0.25 } });
    map.addLayer({ id: "sewer-glow", type: "line", source: "sewer", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": riskColor(th), "line-width": ["*", ["get", "size"], 2.4], "line-blur": 2, "line-opacity": 0.9 } });
    map.addLayer({ id: "sewer-core", type: "line", source: "sewer", layout: { "line-cap": "round" }, paint: { "line-color": th.core, "line-width": ["*", ["get", "size"], 0.6], "line-opacity": 0.55 } });
    map.addLayer({ id: "cheap", type: "circle", source: "cheap", paint: { "circle-radius": 2.2, "circle-color": th.cheap, "circle-opacity": 0.85 } });
    map.addLayer({ id: "rain", type: "fill", source: "rain", paint: { "fill-color": th.rain, "fill-opacity": ["get", "op"] } });
    map.setLight({ anchor: "viewport", color: "#ffffff", intensity: 0.25 });
    try { addBasemap(); } catch (e) { console.warn("Basemap unavailable", e); }
    buildMarkers();
    applyTheme();
    render(true);
  });
  map.on("click", () => closePopup());

  /* ---------- markers ---------- */
  const markers = {};
  function buildMarkers() {
    for (const m of Object.values(markers)) m.marker.remove();
    for (const p of night.points) {
      const el = document.createElement("div");
      el.className = "cso" + (p.sensor ? " sensor" : "");
      el.innerHTML = `<i class="c"></i><i class="badge"></i>`;
      el.addEventListener("click", (e) => { e.stopPropagation(); openPopup(p.id); });
      markers[p.id] = { el, marker: new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map) };
    }
  }
  const riskCss = (r) => (r >= 0.75 ? "var(--hi)" : r >= 0.45 ? "var(--mid)" : "var(--low)");

  let popup = null;
  function popupHtml(p) {
    const t = state.t;
    const rows = [["Predicted risk", `${Math.round(p.risk * 100)}%`]];
    if (p.acted && t >= p.actT) rows.push(["Action", `${p.short} · ${p.actTime}`]);
    if (p.sensor) {
      if (t >= p.validateT) { const R = S.RESULTS[p.result]; rows.push([`${p.sensor}`, `${R.icon} ${R.label}`], ["", R.text(p)]); }
      else rows.push([p.sensor, "waiting for storm"]);
    }
    if (state.review[p.id]) rows.push(["Review", state.review[p.id] === "kept" ? "kept" : "overturned"]);
    return `<div class="pop"><b>${p.name}</b>${rows.map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join("")}</div>`;
  }
  function openPopup(id) {
    closePopup();
    state.selected = id;
    const p = night.points.find((x) => x.id === id);
    popup = new maplibregl.Popup({ offset: 14, maxWidth: "280px", closeOnClick: false }).setLngLat([p.lng, p.lat]).setHTML(popupHtml(p)).addTo(map);
  }
  function closePopup() { if (popup) popup.remove(); popup = null; state.selected = null; }

  function updateMarkers() {
    const t = state.t, s = scen();
    for (const p of night.points) {
      const m = markers[p.id]; if (!m) continue;
      m.el.style.setProperty("--c", riskCss(p.risk));
      m.el.classList.toggle("act", p.acted && t >= p.actT && state.review[p.id] !== "over");
      m.el.classList.toggle("spill", p.spill > 0 && Math.abs(t - (s.peakT + 0.3)) < 1.1);
      const b = m.el.querySelector(".badge");
      if (p.sensor && t >= p.validateT) { const R = S.RESULTS[p.result]; b.className = `badge show ${R.cls}`; b.textContent = R.icon; }
      else b.className = "badge";
    }
    if (popup && state.selected) popup.setHTML(popupHtml(night.points.find((x) => x.id === state.selected)));
  }

  /* ---------- events → one-line caption ---------- */
  function events() {
    const s = scen();
    const ev = [{ t: 0, txt: `Forecast: ${s.total} mm, peak ${s.peak} mm/h at ${fmtT(s.peakT)}` }];
    for (const p of night.points) if (p.acted) ev.push({ t: p.actT, txt: `${p.short}` });
    ev.push({ t: s.peakT - 0.6, txt: "Storm over the city" });
    for (const p of sensorPts()) { const R = S.RESULTS[p.result]; ev.push({ t: p.validateT, txt: `${p.sensor} ${p.name}: ${R.icon} ${R.label.toLowerCase()}` }); }
    ev.push({ t: S.T_OFFICE, txt: "Office opens: review overnight actions" });
    return ev.sort((a, b) => a.t - b.t);
  }

  /* ---------- timeline ---------- */
  function renderStatic() {
    const s = scen();
    const maxY = Math.max(20, s.peak * 1.05);
    const pts = [];
    for (let t = 0; t <= S.T_END + 0.001; t += 0.05) pts.push(`${((t / S.T_END) * 1000).toFixed(1)},${(40 - (S.rainAt(s, t) / maxY) * 36).toFixed(1)}`);
    const d = `M0,40 L${pts.join(" L")} L1000,40 Z`;
    $("#rainSvg").innerHTML = `<defs><clipPath id="past"><rect id="pastRect" x="0" y="0" width="0" height="40"/></clipPath></defs>
      <path class="area" d="${d}"/><path class="past" d="${d}" clip-path="url(#past)"/>`;
    const firstAct = night.points.find((p) => p.acted);
    const firstVal = Math.min(...sensorPts().map((p) => p.validateT));
    const ticks = [[firstAct ? firstAct.actT : null, "act"], [firstVal, "verify"], [S.T_OFFICE, "08:30"]].filter(([t]) => t != null);
    $("#ticks").innerHTML = ticks.map(([t, l]) => `<span style="left:${(t / S.T_END) * 100}%">${l}</span>`).join("") + `<i class="head" id="head"></i>`;
  }

  function renderDynamic() {
    const t = state.t;
    $("#clock").textContent = fmtT(t);
    $("#time").value = t;
    const x = (t / S.T_END) * 100;
    $("#head").style.left = `${x}%`;
    $("#pastRect").setAttribute("width", x * 10);

    const val = sensorPts().filter((p) => t >= p.validateT);
    $("#sPred").textContent = night.points.filter((p) => p.risk >= 0.5).length;
    $("#sAct").textContent = night.points.filter((p) => p.acted && t >= p.actT).length;
    const c = (r) => val.filter((p) => S.RESULTS[p.result].icon === r).length;
    $("#sVal").innerHTML = val.length
      ? `<span class="r g-ok">${c("✓")}✓</span> <span class="r g-warn">${c("✗")}✗</span> <span class="r g-bad">${c("!")}!</span>`
      : `0/${sensorPts().length}`;

    const ev = events().filter((e) => e.t <= t + 0.001);
    const last = ev[ev.length - 1];
    $("#caption").innerHTML = last && t - last.t < 0.9 ? `<time>${fmtT(last.t)}</time>${last.txt}` : "";

    renderReview();
  }

  function renderReview() {
    const rv = $("#review");
    const acts = night.points.filter((p) => p.acted);
    const show = state.t >= S.T_OFFICE && acts.length > 0;
    rv.hidden = !show;
    if (!show) return;
    const key = state.scenario + JSON.stringify(state.review);
    if (rv.dataset.key === key) return;
    rv.dataset.key = key;
    const left = acts.filter((p) => !state.review[p.id]).length;
    rv.innerHTML = `<h3>Overnight actions <span>${left ? `${left} to review` : "done"}</span></h3>` + acts.map((p) => {
      const R = p.sensor ? S.RESULTS[p.result] : null;
      const g = R ? `<span class="g ${{ "r-ok": "g-ok", "r-warn": "g-warn", "r-bad": "g-bad" }[R.cls]}" title="${R.label}">${R.icon}</span>` : `<span class="g muted" title="No precise sensor">–</span>`;
      const done = state.review[p.id];
      return `<div class="rv" data-id="${p.id}">${g}<span>${p.short}</span>${done
        ? `<span class="done ${done}">${done === "kept" ? "kept" : "overturned"}</span>`
        : `<span class="btns"><button class="btn" data-keep="${p.id}">Keep</button><button class="btn" data-over="${p.id}">Overturn</button></span>`}</div>`;
    }).join("");
  }
  document.addEventListener("click", (e) => {
    const k = e.target.closest("[data-keep]"), o = e.target.closest("[data-over]");
    if (k) { state.review[k.dataset.keep] = "kept"; render(); }
    if (o) { state.review[o.dataset.over] = "over"; toast("Setting reversed"); render(); }
    const row = e.target.closest(".rv");
    if (row && !k && !o) { const p = night.points.find((x) => x.id === row.dataset.id); map.easeTo({ center: [p.lng, p.lat], duration: 500 }); openPopup(p.id); }
  });

  /* ---------- map dynamics ---------- */
  function updateMap() {
    if (!map.getLayer("sewer-glow")) return;
    const s = scen(), t = state.t, th = T();
    const flow = Math.min(1, S.rainAt(s, t - 0.7) / 22);
    map.setPaintProperty("sewer-halo", "line-opacity", th.glowBase + 0.6 * flow);
    map.setPaintProperty("sewer-halo", "line-width", 14 + 26 * flow);
    map.setPaintProperty("sewer-glow", "line-width", ["*", ["get", "size"], 2.2 + 3 * flow]);
    map.setPaintProperty("sewer-core", "line-opacity", 0.4 + 0.5 * flow);
    map.getSource("rain").setData(rainGeo(t));
  }

  function render(full) {
    if (full) renderStatic();
    renderDynamic();
    updateMarkers();
    updateMap();
  }

  /* ---------- playback ---------- */
  function setT(t) { state.t = Math.max(0, Math.min(S.T_END, t)); render(); }
  let lastTs = 0;
  function loop(ts) {
    if (!state.playing) return;
    state.t += lastTs ? ((ts - lastTs) / 1000) * 0.55 : 0; // whole night ≈ 22 s
    lastTs = ts;
    if (state.t >= S.T_END) { state.t = S.T_END; stop(); }
    render();
    if (state.playing) requestAnimationFrame(loop);
  }
  function play() { if (state.t >= S.T_END) { state.t = 0; state.review = {}; } state.playing = true; lastTs = 0; $("#playBtn").classList.add("on"); requestAnimationFrame(loop); }
  function stop() { state.playing = false; $("#playBtn").classList.remove("on"); }
  $("#playBtn").addEventListener("click", () => (state.playing ? stop() : play()));
  $("#time").addEventListener("input", (e) => { stop(); setT(+e.target.value); });
  document.addEventListener("keydown", (e) => { if (e.code === "Space" && e.target === document.body) { e.preventDefault(); state.playing ? stop() : play(); } });

  /* ---------- scenario ---------- */
  function renderTabs() {
    $("#scenarioSeg").innerHTML = Object.values(S.SCENARIOS).map((s) => `<button class="${s.id === state.scenario ? "on" : ""}" data-sc="${s.id}">${s.label}</button>`).join("");
  }
  $("#scenarioSeg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sc]"); if (!b || b.dataset.sc === state.scenario) return;
    state.scenario = b.dataset.sc;
    night = S.simulateNight(scen());
    state.review = {}; closePopup(); stop(); state.t = 0;
    renderTabs();
    if (map.getSource("sewer")) { map.getSource("sewer").setData({ type: "FeatureCollection", features: edgeFeatures() }); buildMarkers(); }
    $("#review").dataset.key = "";
    render(true);
  });

  /* ---------- theme ---------- */
  function applyTheme() {
    document.body.className = state.theme;
    const th = T();
    const set = (l, p, v) => map.getLayer(l) && map.setPaintProperty(l, p, v);
    set("bg", "background-color", th.bg);
    set("park", "fill-color", th.park); set("landcover", "fill-color", th.park); set("water", "fill-color", th.water);
    set("roads-minor", "line-color", th.road); set("roads-major", "line-color", th.roadMajor);
    set("buildings", "fill-extrusion-color", th.bld); set("buildings", "fill-extrusion-opacity", th.bldOp);
    set("sewer-halo", "line-color", riskColor(th)); set("sewer-glow", "line-color", riskColor(th));
    set("sewer-core", "line-color", th.core); set("cheap", "circle-color", th.cheap); set("rain", "fill-color", th.rain);
    updateMap();
  }
  $("#themeBtn").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("ssm-theme", state.theme); } catch (e) {}
    applyTheme();
  });

  let tt;
  function toast(msg) { const el = $("#toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => el.classList.remove("show"), 1800); }

  document.body.className = state.theme;
  renderTabs();
  render(true);
})();
