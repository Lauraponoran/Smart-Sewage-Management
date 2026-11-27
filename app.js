/* Smart Sewage Management — map, simulator, decisions */
(() => {
  const S = window.SSM, I = window.ICONS;
  const $ = (s) => document.querySelector(s);
  const fmt = (n) => n.toLocaleString("en-GB");

  const state = {
    scenario: "heavy", t: 0, playing: false,
    layers: { sewer: true, sensors: true, assets: true, heat: true },
    dec: {},          // id -> { status: "kept" | "undone" | "adjusted", value }
    page: null,       // warning opened in the panel (null = list)
    adjusting: false,
  };
  let night = S.simulateNight(S.SCENARIOS[state.scenario]);
  const scen = () => S.SCENARIOS[state.scenario];
  const fmtT = (t) => night.fmtT(Math.min(t, S.T_END));
  const km = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180) * 111.32, (b[0] - a[0]) * 110.57);

  /* ---------- palette ---------- */
  const C = {
    bg: "#f4f3ef", water: "#c9def0", park: "#d6e8cd", road: "#ffffff", roadMajor: "#fffaf0", roadCase: "#e6e2d8",
    bld: "#e8e3d8", casing: "#2f3a3e", low: "#11a38a", mid: "#9b7be8", hi: "#6b3fd4", rain: "#5f86ad",
  };
  const riskColor = ["interpolate", ["linear"], ["get", "risk"], 0, C.low, 0.42, C.low, 0.6, C.mid, 0.8, C.hi];
  // pipe body: plain grey, warming to amber / red where a flood is predicted
  const pipeColor = ["interpolate", ["linear"], ["get", "risk"], 0, "#c5cdd0", 0.45, "#c5cdd0", 0.62, "#f1c879", 0.82, "#ec8e7c"];
  // rim icon is 24 px tall at size 1 → scale it like the pipes
  const rimSize = (px) => { const s = ["/", ["+", ["get", "size"], 1], 2], k = px / 24; return ["interpolate", ["linear"], ["zoom"], 11, ["*", s, k * 0.45], 14, ["*", s, k * 1.15], 17, ["*", s, k * 2.6]]; };
  // pipe width grows with pipe size (1–3) and zoom
  const zw = (base) => { const s = ["/", ["+", ["get", "size"], 1], 2]; return ["interpolate", ["linear"], ["zoom"], 11, ["*", s, base * 0.45], 14, ["*", s, base * 1.15], 17, ["*", s, base * 2.6]]; };

  /* ---------- geo data ---------- */
  // pipes follow gentle curves rather than straight lines
  // pipes run in straight sections joined by rounded elbows, like plumbing
  function elbowPts(A, B, shape) {
    const cx = Math.cos((A[0] * Math.PI) / 180) * 111.32, cy = 110.57;
    const bx = (B[1] - A[1]) * cx, by = (B[0] - A[0]) * cy;
    const way = [
      [[0, 0], [bx, 0], [bx, by]],                         // L: east-west first
      [[0, 0], [0, by], [bx, by]],                         // L: north-south first
      [[0, 0], [bx / 2, 0], [bx / 2, by], [bx, by]],       // Z
      [[0, 0], [0, by / 2], [bx, by / 2], [bx, by]],       // N
    ][shape];
    const out = [way[0]];
    for (let i = 1; i < way.length - 1; i++) {
      const p = way[i - 1], v = way[i], n = way[i + 1];
      const l1 = Math.hypot(v[0] - p[0], v[1] - p[1]), l2 = Math.hypot(n[0] - v[0], n[1] - v[1]);
      const r = Math.min(0.13, l1 / 2, l2 / 2);
      if (r < 0.005) { out.push(v); continue; }
      const a = [v[0] + ((p[0] - v[0]) / l1) * r, v[1] + ((p[1] - v[1]) / l1) * r];
      const b = [v[0] + ((n[0] - v[0]) / l2) * r, v[1] + ((n[1] - v[1]) / l2) * r];
      for (let k = 0; k <= 10; k++) { const t = k / 10, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * v[0] + t * t * b[0], u * u * a[1] + 2 * u * t * v[1] + t * t * b[1]]); }
    }
    out.push(way[way.length - 1]);
    return out.map(([x, y]) => [A[1] + x / cx, A[0] + y / cy]);
  }
  const segKm = (p, q) => km([p[1], p[0]], [q[1], q[0]]);
  function subLine(pts, d1, d2) { // part of a polyline between two distances (km)
    const out = []; let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const L = segKm(pts[i - 1], pts[i]);
      const lerp = (d) => { const f = (d - acc) / L; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]; };
      if (!out.length && acc + L >= d1) out.push(lerp(d1));
      if (out.length && acc + L >= d2) { out.push(lerp(d2)); return out; }
      if (out.length) out.push(pts[i]);
      acc += L;
    }
    return out;
  }
  const PIPES = S.EDGES.map(([a, b, size], i) => {
    const pts = elbowPts(S.NODES[a], S.NODES[b], i % 4);
    let len = 0; for (let j = 1; j < pts.length; j++) len += segKm(pts[j - 1], pts[j]);
    return { a, b, size, pts, len };
  });
  // couplings / rings along each pipe. spacing = null → only near the joints (+ middle of long pipes)
  // couplings: points along each pipe, with the pipe's direction so the rim sits across it.
  // spacing = null → only near the joints (+ middle of long pipes)
  function pointAt(pts, d) {
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const L = segKm(pts[i - 1], pts[i]);
      if (acc + L >= d) {
        const f = (d - acc) / L, p = pts[i - 1], q = pts[i];
        const dx = (q[0] - p[0]) * Math.cos((p[1] * Math.PI) / 180), dy = q[1] - p[1];
        return { c: [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f], bearing: (Math.atan2(dx, dy) * 180) / Math.PI };
      }
      acc += L;
    }
    return null;
  }
  function makeCollars(spacing) {
    const f = [];
    for (const p of PIPES) {
      let at;
      if (spacing) { at = []; for (let d = spacing / 2; d < p.len - 0.02; d += spacing) at.push(d); }
      else { at = [0.07, p.len - 0.07]; if (p.len > 1.1) at.push(p.len / 2); }
      for (const d of at) {
        const q = d > 0.02 && pointAt(p.pts, d);
        if (q) f.push({ type: "Feature", properties: { size: p.size, rot: q.bearing + 90 }, geometry: { type: "Point", coordinates: q.c } });
      }
    }
    return { type: "FeatureCollection", features: f };
  }
  // draw the rim icon (rounded, chunky, with a shine) for the current style
  function rimImage(st) {
    const W = 28, H = 48, r = st.rimRadius; // device px (pixelRatio 2 → 14×24)
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    const rr = (x, y, w, h, rad) => { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad); g.arcTo(x + w, y + h, x, y + h, rad); g.arcTo(x, y + h, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath(); };
    rr(2, 2, W - 4, H - 4, r); g.fillStyle = st.collarBody; g.fill(); g.lineWidth = 3.5; g.strokeStyle = st.collarEdge; g.stroke();
    if (st.rimStripe) { rr(6.5, 8, 4.5, H - 16, 2.2); g.fillStyle = "rgba(255,255,255,0.95)"; g.fill(); }
    if (st.rimBand) { // light band along the pipe direction, like a metal flange
      rr(4, H * 0.3, W - 8, H * 0.3, 2); g.fillStyle = "rgba(255,255,255,0.75)"; g.fill();
      g.lineWidth = 2.5; g.strokeStyle = st.collarEdge; rr(2, 2, W - 4, H - 4, r); g.stroke();
    }
    if (st.rimShade) { rr(W - 10, 8, 4, H - 16, 2); g.fillStyle = "rgba(0,0,0,0.12)"; g.fill(); }
    return { width: W, height: H, data: new Uint8Array(g.getImageData(0, 0, W, H).data.buffer) };
  }

  /* ---------- pipe styles ----------
     Switch with ?pipes=metal | cartoon | flow | concrete | steel  (or change DEFAULT_PIPES) */
  const DEFAULT_PIPES = "metal";
  const tint = (low, mid, hi) => ["interpolate", ["linear"], ["get", "risk"], 0, low, 0.45, low, 0.62, mid, 0.82, hi];
  const PIPE_STYLES = {
    // round: chunky rounded rims (Mario-style) instead of square bands
    metal:    { casing: "#7d8589", casingW: 13, body: tint("#c2c7ca", "#cbbdf0", "#a283e8"), bodyW: 11, shade: 0.07, shine: 0.85, shineW: 0.36, shineOff: -0.06, shineDash: [1, 0], water: false,
                collars: 0.26, collarEdge: "#7d8589", collarBody: "#cdd1d3", collarW: 16, rimRadius: 4, rimBand: true, joint: "#cdd1d3", jointStroke: "#7d8589", jointW: 1.6 },
    cartoon:  { casing: "#2f3a3e", casingW: 12, body: tint("#c5cdd0", "#cfc0f3", "#a888ec"), bodyW: 8.6, shade: 0.1, shine: 0.9, water: false,
                collars: null, collarEdge: "#2f3a3e", collarBody: "#e9edee", collarW: 17, rimRadius: 11, rimShade: true, rimStripe: true, joint: "#e9edee", jointStroke: "#2f3a3e" },
    flow:     { casing: "#3c4a50", casingW: 12.5, body: "#eef4f5", bodyW: 10, shade: 0.04, shine: 0.95, water: true,
                collars: null, collarEdge: "#3c4a50", collarBody: "#e3eaec", collarW: 18, rimRadius: 11, rimShade: true, rimStripe: true, joint: "#ffffff", jointStroke: "#3c4a50" },
    concrete: { casing: "#8b8373", casingW: 13, body: tint("#dcd5c6", "#cfc2ea", "#a98ee2"), bodyW: 10.6, shade: 0.12, shine: 0, water: false,
                collars: 0.22, collarEdge: "#8b8373", collarBody: "#d3cbb9", collarW: 16, rimRadius: 7, rimShade: true, joint: "#d3cbb9", jointStroke: "#8b8373" },
    steel:    { casing: "#1e292e", casingW: 11, body: tint("#71828b", "#8e72cc", "#6a42c2"), bodyW: 7.8, shade: 0.18, shine: 0.55, water: false,
                collars: 0.42, collarEdge: "#1e292e", collarBody: "#4b5960", collarW: 15, rimRadius: 3, rimShade: false, joint: "#4b5960", jointStroke: "#1e292e" },
  };
  let pipeStyle = (() => { try { const q = new URLSearchParams(location.search).get("pipes"); return PIPE_STYLES[q] ? q : DEFAULT_PIPES; } catch (e) { return DEFAULT_PIPES; } })();

  function edgeFeatures() {
    return PIPES.map((p) => {
      const mid = p.pts[Math.floor(p.pts.length / 2)];
      let risk = 0.05;
      for (const o of night.points) risk = Math.max(risk, o.risk * Math.max(0.3, 1 - km([mid[1], mid[0]], [o.lat, o.lng]) / 2.2));
      return { type: "Feature", properties: { risk, size: p.size }, geometry: { type: "LineString", coordinates: p.pts } };
    });
  }
  const manholes = { type: "FeatureCollection", features: Object.values(S.NODES).map(([lat, lng]) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lng, lat] } })) };

  function cellCenter(t) { const dt = t - scen().peakT; return [52.367 + dt * 0.012, 4.893 + dt * 0.022]; }
  function localRain(lat, lng, t) {
    const d = km([lat, lng], cellCenter(t));
    return S.rainAt(scen(), t) * (0.3 + 0.7 * Math.exp(-((d / 2.6) ** 2)));
  }
  function rainGeo(t) {
    const s = scen(), c = cellCenter(t);
    const strength = Math.min(1, S.rainAt(s, t) / 25 + 0.06);
    return {
      type: "FeatureCollection",
      features: [[3.6, 0.07], [2.4, 0.09], [1.3, 0.11]].map(([rad, op]) => {
        const coords = [];
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          coords.push([c[1] + (rad * 1.3 * Math.cos(a)) / (111.32 * Math.cos((c[0] * Math.PI) / 180)), c[0] + (rad * Math.sin(a)) / 110.57]);
        }
        return { type: "Feature", properties: { op: op * strength * (s.peak < 5 ? 0.6 : 1.2) }, geometry: { type: "Polygon", coordinates: [coords] } };
      }),
    };
  }

  /* ---------- map ---------- */
  const map = new maplibregl.Map({
    container: "map", center: [4.888, 52.369], zoom: 13.1, pitch: 45, bearing: -15, antialias: true,
    attributionControl: false,
    style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": C.bg } }] },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
  // map credits (ⓘ): desktop keeps them bottom-right; on phones they sit bottom-left, closed on page load
  const phoneAtStart = window.matchMedia("(max-width: 760px)").matches;
  map.addControl(new maplibregl.AttributionControl({ compact: true }), phoneAtStart ? "bottom-left" : "bottom-right");
  if (phoneAtStart) {
    // lift the credits out of the map so, when opened, they sit above the legend
    const creditsCorner = map.getContainer().querySelector(".maplibregl-ctrl-bottom-left");
    if (creditsCorner) { creditsCorner.classList.add("credits-floating"); document.body.appendChild(creditsCorner); }
    const closeCredits = () => document.querySelectorAll(".maplibregl-ctrl-attrib").forEach((el) => el.classList.remove("maplibregl-compact-show"));
    map.once("load", closeCredits);
    map.once("idle", closeCredits);
    setTimeout(closeCredits, 1500);
  }
  const mobile = () => window.matchMedia("(max-width: 760px)").matches;
  function updatePadding() {
    map.setPadding(mobile() ? { left: 0, right: 0, top: 60, bottom: 40 } : { left: 330, right: 420, top: 0, bottom: 0 });
  }
  updatePadding();
  window.addEventListener("resize", updatePadding);
  window.ssmMap = map; // handy for the console

  // Basemap: OpenFreeMap (free, no API key). Added separately so the app still works if tiles fail.
  function addBasemap() {
    map.addSource("omt", { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    const before = "heat";
    map.addLayer({ id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": C.park } }, before);
    map.addLayer({ id: "landcover", type: "fill", source: "omt", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["grass", "wood"]]], paint: { "fill-color": C.park } }, before);
    map.addLayer({ id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": C.water } }, before);
    map.addLayer({ id: "roads-minor", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", ["minor", "service", "tertiary"]]], paint: { "line-color": C.road, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.4, 16, 3] } }, before);
    map.addLayer({ id: "roads-major-case", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", ["primary", "secondary", "trunk", "motorway"]]], paint: { "line-color": C.roadCase, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 1.6, 16, 8] } }, before);
    map.addLayer({ id: "roads-major", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", ["primary", "secondary", "trunk", "motorway"]]], paint: { "line-color": C.roadMajor, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 1, 16, 6] } }, before);
    map.addLayer({ id: "buildings", type: "fill-extrusion", source: "omt", "source-layer": "building", minzoom: 12, paint: {
      "fill-extrusion-color": C.bld,
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 10],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": 0.7,
    } }, before);
  }

  const PIPE_LAYERS = ["pipe-casing", "pipe-body", "pipe-water", "pipe-ripple", "pipe-shade", "pipe-shine", "collars", "manholes", "manhole-shine"];
  function applyPipeStyle(name) {
    const st = PIPE_STYLES[name]; pipeStyle = name;
    const set = (l, p, v) => map.setPaintProperty(l, p, v);
    set("pipe-casing", "line-color", st.casing); set("pipe-casing", "line-width", zw(st.casingW));
    set("pipe-body", "line-color", st.body); set("pipe-body", "line-width", zw(st.bodyW));
    set("pipe-shade", "line-opacity", st.shade);
    set("pipe-shine", "line-opacity", st.shine);
    set("pipe-shine", "line-width", zw(st.bodyW * (st.shineW || 0.2)));
    set("pipe-shine", "line-offset", zw(st.bodyW * (st.shineOff ?? -0.25)));
    set("pipe-shine", "line-dasharray", st.shineDash || [7, 2, 1, 2]);
    set("manholes", "circle-stroke-width", st.jointW || 2.2);
    set("pipe-shade", "line-offset", zw(st.bodyW * 0.28));
    if (map.hasImage("rim")) map.updateImage("rim", rimImage(st));
    map.setLayoutProperty("collars", "icon-size", rimSize(st.collarW));
    set("manhole-shine", "circle-opacity", st.rimStripe ? 0.95 : 0);
    set("manholes", "circle-color", st.joint); set("manholes", "circle-stroke-color", st.jointStroke);
    map.getSource("collars").setData(makeCollars(st.collars));
    applyLayerToggles();
  }
  // moving water in the "flow" style
  const DASH = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
  let dashStep = -1, dashPos = 0, lastFrame = 0;
  function animateRipple(ts) {
    const dt = lastFrame ? (ts - lastFrame) / 1000 : 0; lastFrame = ts;
    if (PIPE_STYLES[pipeStyle].water && state.layers.sewer) {
      dashPos += dt * (2 + 18 * flowNow());
      const step = Math.floor(dashPos) % DASH.length;
      if (step !== dashStep) { map.setPaintProperty("pipe-ripple", "line-dasharray", DASH[step]); dashStep = step; }
    }
    requestAnimationFrame(animateRipple);
  }
  window.setPipeStyle = (n) => PIPE_STYLES[n] && applyPipeStyle(n);
  map.on("load", () => {
    map.addSource("heat", { type: "geojson", data: S.FLOOD_HISTORY });
    map.addSource("sewer", { type: "geojson", data: { type: "FeatureCollection", features: edgeFeatures() } });
    map.addSource("manholes", { type: "geojson", data: manholes });
    map.addSource("rain", { type: "geojson", data: rainGeo(0) });

    map.addLayer({ id: "heat", type: "heatmap", source: "heat", paint: {
      "heatmap-weight": ["get", "w"],
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 11, 1, 15, 2],
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 11, 14, 13, 30, 16, 70],
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(255,237,160,0)", 0.15, "rgba(255,230,140,0.45)", 0.35, "rgba(254,196,79,0.6)", 0.55, "rgba(253,141,60,0.7)", 0.75, "rgba(240,80,50,0.78)", 1, "rgba(200,30,40,0.85)"],
      "heatmap-opacity": 0.8,
    } });
    map.addLayer({ id: "rain", type: "fill", source: "rain", paint: { "fill-color": C.rain, "fill-opacity": ["get", "op"] } });
    // pipes: thick dark outline, grey body, shading, highlight, couplings
    map.addSource("collars", { type: "geojson", data: makeCollars(null) });
    map.addLayer({ id: "pipe-casing", type: "line", source: "sewer", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": C.casing, "line-width": zw(12) } });
    map.addLayer({ id: "pipe-body", type: "line", source: "sewer", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ccc", "line-width": zw(8.6) } });
    map.addLayer({ id: "pipe-water", type: "line", source: "sewer", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": riskColor, "line-width": zw(6), "line-opacity": 0.8 } });
    map.addLayer({ id: "pipe-ripple", type: "line", source: "sewer", layout: { "line-cap": "butt" }, paint: { "line-color": "#ffffff", "line-opacity": 0.75, "line-width": zw(1.8), "line-dasharray": [0, 4, 3] } });
    map.addLayer({ id: "pipe-shade", type: "line", source: "sewer", layout: { "line-join": "round" }, paint: { "line-color": "#000000", "line-opacity": 0.1, "line-width": zw(2.6), "line-offset": zw(2.4) } });
    map.addLayer({ id: "pipe-shine", type: "line", source: "sewer", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-opacity": 0.9, "line-width": zw(1.7), "line-offset": zw(-2.1), "line-dasharray": [7, 2, 1, 2] } });
    map.addImage("rim", rimImage(PIPE_STYLES[pipeStyle]), { pixelRatio: 2 });
    map.addLayer({ id: "collars", type: "symbol", source: "collars", layout: {
      "icon-image": "rim", "icon-rotate": ["get", "rot"], "icon-size": rimSize(PIPE_STYLES[pipeStyle].collarW),
      "icon-rotation-alignment": "map", "icon-pitch-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true,
    } });
    map.addLayer({ id: "manholes", type: "circle", source: "manholes", paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 4, 14, 9.5, 17, 22],
      "circle-color": "#e6eaeb", "circle-stroke-color": C.casing, "circle-stroke-width": 2.2,
    } });
    map.addLayer({ id: "manhole-shine", type: "circle", source: "manholes", paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 1.2, 14, 2.8, 17, 6.5],
      "circle-color": "#ffffff", "circle-opacity": 0.95,
      "circle-translate": ["interpolate", ["linear"], ["zoom"], 11, ["literal", [-1, -1]], 14, ["literal", [-2.6, -2.6]], 17, ["literal", [-6, -6]]],
    } });
    applyPipeStyle(pipeStyle);
    requestAnimationFrame(animateRipple);
    map.setLight({ anchor: "viewport", color: "#ffffff", intensity: 0.3 });
    try { addBasemap(); } catch (e) { console.warn("Basemap unavailable", e); }
    buildMarkers();
    render(true);
  });

  const flowNow = () => Math.min(1, S.rainAt(scen(), state.t - 0.7) / 22);

  /* ---------- markers ---------- */
  const mk = { sensors: [], vs: {}, assets: {} };
  const icon = (name) => I[name];
  function marker(html, cls, lngLat, onClick) {
    const el = document.createElement("div");
    el.className = "mk";
    el.innerHTML = `<div class="ic ${cls}">${html}</div>`;
    if (onClick) el.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
    const m = new maplibregl.Marker({ element: el }).setLngLat(lngLat).addTo(map);
    return { el, ic: el.firstChild, m };
  }
  function buildMarkers() {
    for (const x of [...mk.sensors, ...Object.values(mk.vs), ...Object.values(mk.assets)]) x.m.remove();
    mk.sensors = S.CHEAP_SENSORS.map((s) => ({ s, ...marker(icon(s.type), "", [s.lng, s.lat], () => sensorPopup(s)) }));
    mk.vs = {}; mk.assets = {};
    for (const p of night.points) {
      mk.assets[p.id] = { p, ...marker(icon(p.asset.type) + `<span class="tag"></span>`, "asset", [p.lng, p.lat], () => assetClick(p)) };
      if (p.sensor) mk.vs[p.id] = { p, ...marker(icon("insewer") + `<span class="badge"></span>`, "vs", [p.lng - 0.0042, p.lat + 0.0022], () => vsPopup(p)) };
    }
    applyLayerToggles();
  }

  let popup = null;
  function showPopup(lngLat, html) {
    if (popup) popup.remove();
    popup = new maplibregl.Popup({ offset: 18, maxWidth: "260px" }).setLngLat(lngLat).setHTML(html).addTo(map);
  }
  const rows = (title, r) => `<div class="pop"><b>${title}</b>${r.map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join("")}</div>`;
  function sensorReading(s, t) {
    const sc = scen(), r = localRain(s.lat, s.lng, s.type === "canal" ? t - 1 : t);
    switch (s.type) {
      case "rain": return `${r.toFixed(1)} mm/h`;
      case "humidity": return `${Math.min(99, Math.round(sc.humidity - 8 + r * 0.8))}%`;
      case "soil": return `${Math.min(99, Math.round(sc.soil + r * 0.9))}%`;
      case "canal": return `${r > 1 ? "+" : ""}${Math.round(r * 0.9)} cm`;
    }
  }
  function sensorPopup(s) {
    showPopup([s.lng, s.lat], `<div class="pop"><b>${S.SENSOR_TYPES[s.type].label} · ${s.id}</b><div class="reading">${sensorReading(s, state.t)}</div></div>`);
  }
  function vsPopup(p) {
    const done = state.t >= p.validateT, R = S.RESULTS[p.result];
    showPopup([p.lng - 0.0042, p.lat + 0.0022], rows(`In-sewer sensor · ${p.sensor}`, [["At", p.name], ["Measures", "Level & Flow"], ["Result", done ? `${R.icon} ${R.label}` : "After the storm"]]));
  }
  function assetClick(p) {
    if (warnings().includes(p)) { openWarning(p.id); return; }
    showPopup([p.lng, p.lat], rows(p.asset.name, [["Overflow into", p.water], ["Flood probability", `${Math.round(p.risk * 100)}%`], ["Action", p.acted ? `planned ${p.actTime}` : "none needed"]]));
  }

  function updateMarkers() {
    const t = state.t, s = scen();
    for (const x of mk.sensors) {
      const r = localRain(x.s.lat, x.s.lng, x.s.type === "canal" ? t - 1 : t);
      const st = r < 0.8 ? "" : r < 4 ? "s-active" : r < 10 ? "s-high" : "s-extreme";
      x.ic.className = `ic ${st}`;
    }
    for (const x of Object.values(mk.vs)) {
      const p = x.p;
      x.ic.classList.toggle("measuring", Math.abs(t - s.peakT) < 1.6 && t < p.validateT);
      const b = x.ic.querySelector(".badge");
      if (t >= p.validateT) { const R = S.RESULTS[p.result]; b.className = `badge show ${{ "r-ok": "b-ok", "r-warn": "b-warn", "r-bad": "b-bad" }[R.cls]}`; b.textContent = R.icon; }
      else b.className = "badge";
    }
    for (const x of Object.values(mk.assets)) {
      const p = x.p, d = state.dec[p.id];
      const acted = p.acted && t >= p.actT && d?.status !== "undone";
      x.ic.style.setProperty("--rc", p.risk >= 0.75 ? C.hi : p.risk >= 0.45 ? C.mid : C.low);
      x.ic.classList.toggle("acted", acted);
      x.ic.classList.toggle("undone", p.acted && d?.status === "undone");
      x.ic.classList.toggle("spill", p.spill > 0 && Math.abs(t - (s.peakT + 0.3)) < 1.1);
      x.ic.classList.toggle("sel", state.page === p.id);
      if (acted) x.ic.querySelector(".tag").textContent = shortValue(p);
    }
  }

  /* ---------- action wording ---------- */
  const valueOf = (p) => (state.dec[p.id]?.value ?? p.act.value);
  function shortValue(p) { const v = valueOf(p); return p.asset.type === "weir" ? `+${v} cm` : `${v}%`; }
  function titleOf(p) {
    const v = valueOf(p), n = p.asset.name;
    return { gate: `${n} closed to ${v}%`, weir: `${n} raised ${v} cm`, tank: `${n.replace("Storage tank", "Tank")} emptied to ${v}%`, pump: `${n.replace("Pumping station", "Pump")} to ${v}% capacity` }[p.asset.type];
  }

  /* ---------- warnings panel: list → detail ---------- */
  // a warning = a point predicted at ≥50% flood risk, or an overflow the sensors caught that the model missed
  function warnings() {
    const t = state.t;
    return night.points
      .filter((p) => p.risk >= 0.5 || (p.result === "missed" && t >= p.validateT))
      .sort((a, b) => (a.actT ?? a.validateT) - (b.actT ?? b.validateT));
  }
  const riskHex = (r) => (r >= 0.75 ? C.hi : r >= 0.45 ? C.mid : C.low);
  const resGlyph = (p) => {
    if (!(p.sensor && state.t >= p.validateT)) return "";
    const R = S.RESULTS[p.result], c = { "r-ok": "b-ok", "r-warn": "b-warn", "r-bad": "b-bad" }[R.cls];
    return `<span class="glyph ${c}" title="${p.sensor}: ${R.label}">${R.icon}</span>`;
  };
  function rowText(p) {
    const t = state.t, d = state.dec[p.id];
    if (!p.acted) return { title: `${p.name}: overflow missed`, sub: `${Math.round(p.risk * 100)}% predicted · no action` };
    if (t < p.actT) return { title: `${p.name}: flood ${Math.round(p.risk * 100)}%`, sub: `Action planned ${p.actTime}` };
    if (d?.status === "undone") return { title: titleOf(p), sub: `${p.actTime} · undone`, undone: true };
    return { title: titleOf(p), sub: `${p.actTime} · ${p.name}${d?.status === "kept" ? " · kept" : d?.status === "adjusted" ? " · adjusted" : ""}` };
  }

  let panelKey = "";
  function renderPanel(force) {
    const box = $("#panelBody");
    const list = warnings();
    const sel = state.page && list.find((p) => p.id === state.page);
    if (state.page && !sel) state.page = null;
    const key = [state.scenario, state.page, list.map((p) => [p.id, state.t >= (p.actT ?? 99), p.sensor && state.t >= p.validateT].join()).join(";"), JSON.stringify(state.dec), state.adjusting].join("|");
    if (!force && key === panelKey) return;
    panelKey = key;
    const acted = list.filter((p) => p.acted && state.t >= p.actT).length;
    $("#wCount").textContent = list.length;
    $("#railCount").textContent = list.length;
    $("#wSub").textContent = `${scen().label} · ${acted} action${acted === 1 ? "" : "s"} taken`;
    box.innerHTML = sel ? detailHtml(sel, list) : listHtml(list);
    const adj = $("#adjVal");
    if (adj) adj.addEventListener("input", () => { $("#adjOut").textContent = adj.value + sel.act.unit; });
    updateMarkers();
  }

  function listHtml(list) {
    const s = scen();
    const head = "";
    if (!list.length) {
      const msg = "No flood risk above 50% tonight. Nothing to do.";
      return head + `<div class="empty">${icon("f-" + s.icon)}<span>${msg}</span></div>`;
    }
    return head + `<div class="wlist">` + list.map((p) => {
      const r = rowText(p), done = p.acted && state.t >= p.actT && !r.undone;
      const pr = Math.round(p.risk * 100);
      return `<button class="wrow ${r.undone ? "undone" : ""} ${!p.acted ? "missed" : ""}" data-open="${p.id}">
        <div class="ic asset ${done ? "acted" : ""}" style="--rc:${riskHex(p.risk)}">${icon(p.asset.type)}</div>
        <div class="txt"><b>${r.title}</b><span>${r.sub}</span></div>
        <div class="meta"><span class="pct" style="color:${riskHex(p.risk)}">${pr}%</span>${resGlyph(p)}</div>
      </button>`;
    }).join("") + `</div>`;
  }

  function detailHtml(p, list) {
    const s = scen(), d = state.dec[p.id], t = state.t;
    const i = list.indexOf(p);
    const pr = Math.round(p.risk * 100);
    const validated = p.sensor && t >= p.validateT;
    const R = validated ? S.RESULTS[p.result] : null;
    const vcls = R ? { "r-ok": "ok", "r-warn": "warn", "r-bad": "bad" }[R.cls] : "";
    const verify = !p.sensor
      ? `<div class="verify"><span>No in-sewer sensor here · unverified</span></div>`
      : validated
        ? `<div class="verify ${vcls}"><div class="ic vs">${icon("insewer")}</div><span><b>${p.sensor}: ${R.label.toLowerCase()}</b> · ${R.text(p)}</span></div>`
        : `<div class="verify"><div class="ic vs">${icon("insewer")}</div><span>${p.sensor} checks at ~${fmtT(p.validateT)}</span></div>`;
    const tree = p.tree.map((st) => `<div class="${st.pass ? "yes" : "no"}">${st.label} ≥ ${st.thr}${st.unit} <em>${st.pass ? "✓" : "✗"}</em></div>`).join("")
      + `<div class="leaf"><b>${p.risk >= 0.5 ? "Flood likely → act" : "Below 50% → no action"}</b></div>`;

    const live = p.acted && t >= p.actT;
    let label, title, controls = "";
    if (!p.acted) { label = "Missed overflow"; title = `No action at ${p.name}`; }
    else if (!live) { label = `Planned · ${p.actTime}`; title = titleOf(p); controls = `<div class="state">The system will act at ${p.actTime} unless you change it.</div>`; }
    else {
      label = `Automatic action · ${p.actTime}`; title = titleOf(p);
      if (d?.status === "undone") controls = `<div class="btns"><button class="btn" data-redo>Restore action</button><span class="state undone">Undone</span></div>`;
      else if (state.adjusting) controls = `<div class="adjust"><span>${p.act.label[0].toUpperCase() + p.act.label.slice(1)}</span><input type="range" id="adjVal" min="${p.act.min}" max="${p.act.max}" step="${p.asset.type === "weir" ? 1 : 5}" value="${valueOf(p)}" /><b class="mono" id="adjOut">${valueOf(p)}${p.act.unit}</b></div>
          <div class="btns"><button class="btn primary" data-apply>Apply</button><button class="btn" data-cancel>Cancel</button></div>`;
      else if (d?.status === "kept") controls = `<div class="btns"><button class="btn" data-adjust>Adjust</button><button class="btn danger" data-undo>Undo</button><span class="state">✓ Kept</span></div>`;
      else controls = `<div class="ask">Undo or adjust?</div>
          <div class="btns"><button class="btn danger" data-undo>Undo</button><button class="btn" data-adjust>Adjust</button><button class="btn primary" data-keep>Keep</button>${d?.status === "adjusted" ? `<span class="state">Adjusted</span>` : ""}</div>`;
    }
    return `
      <div class="top"><button class="back" data-back>‹ Warnings</button>
        <span class="pager"><button data-prev ${i === 0 ? "disabled" : ""} aria-label="Previous">‹</button><span class="mono">${i + 1}/${list.length}</span><button data-next ${i === list.length - 1 ? "disabled" : ""} aria-label="Next">›</button></span></div>
      <div class="label">${label}</div>
      <div class="head"><div class="ic asset ${live && d?.status !== "undone" ? "acted" : ""}" style="--rc:${riskHex(p.risk)}">${icon(p.asset.type)}</div>
        <div><h3>${title}</h3><div class="where">${p.name} · ${S.DISTRICTS[p.district].name}</div></div></div>
      <div class="chips">
        <span class="chip">${icon("f-" + s.icon)}Rain <b>${s.peak} mm/h</b> at ${fmtT(s.peakT)}</span>
        <span class="chip">${icon("humidity")}Humidity <b>${s.humidity}%</b></span>
        <span class="chip">${icon("soil")}Soil <b>${s.soil}%</b></span>
        <span class="chip">${icon("canal")}Sewer fill <b>${p.fill}%</b></span>
      </div>
      <div class="tree">${tree}</div>
      <div class="prob"><div class="lbl"><span>Flood <b>${pr}%</b></span><span>No flood <b>${100 - pr}%</b></span></div><div class="bar"><i style="width:${pr}%"></i></div></div>
      ${verify}
      ${controls}`;
  }

  function openWarning(id) {
    state.page = id; state.adjusting = false;
    openWarnings();
    const p = night.points.find((x) => x.id === id);
    map.easeTo({ center: [p.lng, p.lat], duration: 500 });
    renderPanel(true);
  }
  $("#decision").addEventListener("click", (e) => {
    const row = e.target.closest("[data-open]");
    if (row) { openWarning(row.dataset.open); return; }
    const list = warnings(), i = list.findIndex((p) => p.id === state.page), p = list[i];
    const b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-back")) { state.page = null; state.adjusting = false; renderPanel(true); return; }
    if (!p) return;
    if (b.hasAttribute("data-prev")) { openWarning(list[i - 1].id); return; }
    if (b.hasAttribute("data-next")) { openWarning(list[i + 1].id); return; }
    if (b.hasAttribute("data-keep")) { state.dec[p.id] = { ...state.dec[p.id], status: "kept" }; toast("Kept · logged as a correct decision"); }
    if (b.hasAttribute("data-undo")) { state.dec[p.id] = { status: "undone" }; state.adjusting = false; toast(`Undone · ${p.asset.name} back to normal`); }
    if (b.hasAttribute("data-redo")) { delete state.dec[p.id]; }
    if (b.hasAttribute("data-adjust")) { state.adjusting = true; }
    if (b.hasAttribute("data-cancel")) { state.adjusting = false; }
    if (b.hasAttribute("data-apply")) { state.dec[p.id] = { status: "adjusted", value: +$("#adjVal").value }; state.adjusting = false; toast(`Adjusted · ${titleOf(p)}`); }
    renderPanel(true);
  });

  /* ---------- simulator panel ---------- */
  function renderScenarios() {
    $("#scenarios").innerHTML = Object.values(S.SCENARIOS).map((s) =>
      `<button class="${s.id === state.scenario ? "on" : ""}" data-sc="${s.id}">${icon("f-" + s.icon)}${s.label}</button>`).join("");
  }
  function slotIcon(mm, t) {
    if (mm >= 20) return "f-storm";
    if (mm >= 5) return "f-rain";
    if (mm >= 0.8) return "f-drizzle";
    if (mm >= 0.2) return "f-cloud";
    return t >= 9 ? "f-cloud" : "f-clear";
  }
  function renderForecast() {
    const s = scen();
    let html = "";
    for (let k = 0; k <= 6; k++) {
      const t0 = k * 2;
      let mm = 0; for (let t = t0 - 1; t < t0 + 1; t += 0.1) mm = Math.max(mm, S.rainAt(s, t));
      const cur = Math.abs(state.t - t0) <= 1 || (k === 6 && state.t > 11);
      html += `<div class="${cur ? "cur" : ""}"><span>${fmtT(t0).slice(0, 2)}h</span>${icon(slotIcon(mm, t0))}<b>${mm < 0.2 ? "0" : mm.toFixed(mm < 10 ? 1 : 0)}</b></div>`;
    }
    $("#forecast").innerHTML = html;
  }
  let lastSlot = -1;
  function renderNow() {
    const s = scen(), t = state.t;
    $("#clock").textContent = fmtT(t);
    $("#time").value = t;
    const fill = Math.round(s.fill + 60 * flowNow());
    $("#now").innerHTML = `
      <div><span>Rain now</span><b class="num">${S.rainAt(s, t).toFixed(1)} mm/h</b></div>
      <div><span>Humidity</span><b class="num">${Math.min(99, Math.round(s.humidity - 6 + 6 * Math.min(1, S.rainAt(s, t) / 5)))}%</b></div>
      <div><span>Sewer fill</span><b class="num" style="color:${fill >= 100 ? C.hi : fill >= 75 ? C.mid : "inherit"}">${fill}%</b></div>`;
    const slot = Math.round(t / 2);
    if (slot !== lastSlot) { lastSlot = slot; renderForecast(); }
  }

  $("#scenarios").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sc]"); if (!b || b.dataset.sc === state.scenario) return;
    state.scenario = b.dataset.sc;
    night = S.simulateNight(scen());
    state.dec = {}; state.page = null; state.adjusting = false; state.t = 0; stop();
    if (popup) popup.remove();
    renderScenarios();
    if (map.getSource("sewer")) { map.getSource("sewer").setData({ type: "FeatureCollection", features: edgeFeatures() }); buildMarkers(); }
    lastSlot = -1;
    render(true);
  });

  /* ---------- legend ---------- */
  function renderLegend() {
    // short labels for the desktop bar, longer ones for the phone list
    const it = (ic, cls, short, long = short, wide = false) => `<div class="it${wide ? " wide" : ""}"><div class="ic ${cls}">${icon(ic)}</div><span class="l-short">${short}</span><span class="l-long">${long}</span></div>`;
    $("#legendBody").innerHTML = `
      <div class="grp">${it("rain", "s-active", "Rain")}${it("humidity", "s-active", "Humidity")}${it("soil", "s-active", "Soil")}${it("canal", "s-active", "Canal", "Canal level")}</div>
      <div class="grp">${it("insewer", "vs", "In-sewer", "In-sewer sensor")}</div>
      <div class="grp">${it("gate", "asset", "Gate", "Floodgate")}${it("weir", "asset", "Weir")}${it("tank", "asset", "Tank", "Storage tank")}${it("pump", "asset", "Pump")}</div>
      <div class="grp"><div class="it wide"><span class="pipe-key"><i style="--c:#c2c7ca"></i><i style="--c:#cbbdf0"></i><i style="--c:#a283e8"></i></span><span>Pipe flood risk</span></div><div class="it wide"><i class="heat-key"></i><span>Past floods</span></div></div>`;
    $("#legendBody").querySelectorAll(".asset").forEach((el) => el.style.setProperty("--rc", "#8b989a"));
  }

  /* ---------- layer toggles ---------- */
  function applyLayerToggles() {
    const L = state.layers;
    const vis = (id, on) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    const water = PIPE_STYLES[pipeStyle].water;
    PIPE_LAYERS.forEach((id) => vis(id, L.sewer && (water || !["pipe-water", "pipe-ripple"].includes(id))));
    vis("heat", L.heat);
    mk.sensors.forEach((x) => (x.el.style.display = L.sensors ? "" : "none"));
    Object.values(mk.vs).forEach((x) => (x.el.style.display = L.sensors ? "" : "none"));
    Object.values(mk.assets).forEach((x) => (x.el.style.display = L.assets ? "" : "none"));
  }
  function renderToggles() {
    const T = [["sewer", "pipe", "Pipes"], ["sensors", "sensor", "Sensors"], ["assets", "gate", "Controls"], ["heat", "flood", "Floods"]];
    $("#layers").innerHTML = T.map(([k, ic, l]) => `<button class="${state.layers[k] ? "on" : ""}" data-layer="${k}" aria-pressed="${state.layers[k]}" title="Show ${l.toLowerCase()}">${icon(ic)}<span>${l}</span></button>`).join("");
  }
  $("#layers").addEventListener("click", (e) => { const b = e.target.closest("[data-layer]"); if (!b) return; state.layers[b.dataset.layer] = !state.layers[b.dataset.layer]; renderToggles(); applyLayerToggles(); });

  /* ---------- render + playback ---------- */
  function render(full) {
    if (full) { renderForecast(); panelKey = ""; }
    renderNow();
    updateMarkers();
    renderPanel();
    if (map.getSource("rain")) map.getSource("rain").setData(rainGeo(state.t));
  }
  function setT(t) { state.t = Math.max(0, Math.min(S.T_END, t)); render(); }
  let lastTs = 0;
  function loop(ts) {
    if (!state.playing) return;
    state.t += lastTs ? ((ts - lastTs) / 1000) * 0.45 : 0; // whole night ≈ 27 s
    lastTs = ts;
    if (state.t >= S.T_END) { state.t = S.T_END; stop(); }
    render();
    if (state.playing) requestAnimationFrame(loop);
  }
  function play() {
    if (state.t >= S.T_END) { state.t = 0; state.dec = {}; state.page = null; } state.playing = true; lastTs = 0; $("#playBtn").classList.add("on"); requestAnimationFrame(loop); }
  function stop() { state.playing = false; $("#playBtn").classList.remove("on"); }
  $("#playBtn").addEventListener("click", () => (state.playing ? stop() : play()));
  $("#time").addEventListener("input", (e) => { stop(); setT(+e.target.value); });
  document.addEventListener("keydown", (e) => { if (e.code === "Space" && e.target === document.body) { e.preventDefault(); state.playing ? stop() : play(); } });

  /* ---------- collapsible panels ---------- */
  function setCollapsed(el, on) {
    el.classList.toggle("collapsed", on);
    const ctl = el.querySelector("[aria-expanded]");
    if (ctl) ctl.setAttribute("aria-expanded", String(!on));
    syncScrim();
  }
  const isOpen = (el) => !el.classList.contains("collapsed");
  const ctrl = $(".control"), warn = $("#decision"), legend = $("#legend");

  // On phones the warnings slide over the main panel: opening them closes it, closing them brings it back.
  let ctrlWasOpen = false;
  function openWarnings() {
    if (isOpen(warn)) return;
    if (mobile()) { ctrlWasOpen = isOpen(ctrl); setCollapsed(ctrl, true); }
    setCollapsed(warn, false);
  }
  function closeWarnings() {
    if (!isOpen(warn)) return;
    setCollapsed(warn, true);
    if (mobile() && ctrlWasOpen) setCollapsed(ctrl, false);
  }
  const toggleWarnings = () => (isOpen(warn) ? closeWarnings() : openWarnings());
  function syncScrim() { const sc = $("#scrim"); if (sc) sc.classList.toggle("show", mobile() && isOpen(warn)); }

  $("#ctrlToggle").addEventListener("click", () => mobile() && setCollapsed(ctrl, isOpen(ctrl)));
  $("#wbar").addEventListener("click", () => mobile() && toggleWarnings());
  $("#wbar").addEventListener("keydown", (e) => { if (mobile() && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggleWarnings(); } });
  $("#railWarn").addEventListener("click", toggleWarnings);
  $("#scrim").addEventListener("click", closeWarnings);
  const toggleLegend = () => mobile() && setCollapsed(legend, isOpen(legend));
  $("#legendHead").addEventListener("click", toggleLegend);
  $("#legendHead").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleLegend(); } });
  if (mobile()) { setCollapsed(ctrl, true); setCollapsed(warn, true); setCollapsed(legend, true); }
  // leaving phone size: everything open again, as on desktop
  window.addEventListener("resize", () => { if (!mobile()) [ctrl, warn, legend].forEach((el) => setCollapsed(el, false)); });

  let tt;
  function toast(msg) { const el = $("#toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => el.classList.remove("show"), 2000); }

  renderScenarios();
  renderToggles();
  renderLegend();
  render(true);
})();
