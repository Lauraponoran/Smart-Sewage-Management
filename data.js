/* =========================================================
   Smart Sewage Management V2 — simulated data + model
   ALL DATA IS SIMULATED. The sewer network is a simplified
   schematic along main streets, not the real Amsterdam network.
   ========================================================= */

const START_HOUR = 21;   // timeline runs 21:00 → 09:00
const T_END = 12;        // hours on the timeline
const T_OFFICE = 11.5;   // 08:30, office opens

/* ---------- Weather scenarios (one night) ---------- */
const SCENARIOS = {
  light: {
    id: "light", label: "Light rain", humidity: 78, icon: "drizzle", peakT: 5.5, peak: 3.4, width: 1.6,
    antecedent: 6, soil: 48, fill: 31, turbidity: 9, conductivity: -3,
    summary: "Scattered showers after midnight. Dry soil and plenty of room in the sewer.",
  },
  heavy: {
    id: "heavy", label: "Heavy rain", humidity: 92, icon: "rain", peakT: 5, peak: 17.4, width: 0.9,
    antecedent: 22, soil: 74, fill: 46, turbidity: 38, conductivity: -14,
    summary: "Thunderstorms around 02:00 after a wet week. Soil is nearly saturated, so most rain runs straight into the sewer.",
  },
  cloudburst: {
    id: "cloudburst", label: "Cloudburst", humidity: 96, icon: "storm", peakT: 5, peak: 46, width: 0.6,
    antecedent: 12, soil: 66, fill: 41, turbidity: 71, conductivity: -26,
    summary: "A slow storm cell may drop a month of rain in a few hours. Overflows are likely; acting early limits the spill.",
  },
};
function rainAt(s, t) {
  return 0.05 + s.peak * Math.exp(-0.5 * ((t - s.peakT) / s.width) ** 2);
}
for (const s of Object.values(SCENARIOS)) {
  let tot = 0;
  for (let t = 0; t < T_END; t += 0.05) tot += rainAt(s, t) * 0.05;
  s.total = Math.round(tot);
}

/* ---------- Districts ---------- */
const DISTRICTS = {
  centrum:   { name: "Centrum",    combined: 0.92, capacity: 20, fillFactor: 1.10 },
  west:      { name: "West",       combined: 0.62, capacity: 24, fillFactor: 1.02 },
  zuid:      { name: "Zuid",       combined: 0.55, capacity: 25, fillFactor: 1.00 },
  oost:      { name: "Oost",       combined: 0.50, capacity: 26, fillFactor: 0.98 },
  noord:     { name: "Noord",      combined: 0.22, capacity: 32, fillFactor: 0.90 },
  nieuwwest: { name: "Nieuw-West", combined: 0.25, capacity: 30, fillFactor: 0.90 },
};

/* ---------- Simplified sewer network ---------- */
const NODES = {
  WWTP: [52.4040, 4.8150], SLD: [52.3890, 4.8380], HWG: [52.3870, 4.8600], WPK: [52.3860, 4.8760],
  HPL: [52.3828, 4.8840], CS: [52.3785, 4.8990], DAM: [52.3731, 4.8926], WMK: [52.3748, 4.8838],
  NMK: [52.3727, 4.9005], WLP: [52.3675, 4.9030], RMB: [52.3663, 4.8960], LDP: [52.3642, 4.8828],
  VDP: [52.3612, 4.8700], JPH: [52.3675, 4.8600], BEL: [52.3780, 4.8450], SLV: [52.3590, 4.8250],
  OSD: [52.3590, 4.8000], MSP: [52.3575, 4.8815], PIJ: [52.3555, 4.8945], RAI: [52.3410, 4.8890],
  ZAS: [52.3380, 4.8730], WSP: [52.3610, 4.9075], PLT: [52.3668, 4.9135], OSP: [52.3595, 4.9200],
  AST: [52.3465, 4.9180], IND: [52.3635, 4.9420], BKH: [52.3905, 4.9090], NRD: [52.3990, 4.9230],
};
const EDGES = [
  ["WWTP", "SLD", 3], ["SLD", "HWG", 3], ["HWG", "WPK", 3], ["WPK", "HPL", 3], ["HPL", "CS", 2], ["HPL", "WMK", 2],
  ["CS", "DAM", 2], ["DAM", "WMK", 1], ["CS", "NMK", 2], ["NMK", "WLP", 1], ["DAM", "RMB", 1], ["RMB", "WLP", 1],
  ["WMK", "LDP", 2], ["RMB", "LDP", 1], ["LDP", "VDP", 2], ["VDP", "JPH", 1], ["JPH", "HWG", 2], ["BEL", "SLD", 2],
  ["BEL", "JPH", 1], ["SLV", "BEL", 2], ["OSD", "SLV", 1], ["LDP", "MSP", 1], ["MSP", "PIJ", 1], ["RMB", "PIJ", 1],
  ["PIJ", "RAI", 1], ["MSP", "ZAS", 1], ["ZAS", "RAI", 1], ["WLP", "WSP", 2], ["WSP", "PLT", 1], ["PLT", "NMK", 1],
  ["WSP", "OSP", 2], ["OSP", "IND", 1], ["OSP", "AST", 1], ["PIJ", "AST", 1], ["CS", "BKH", 2], ["BKH", "NRD", 1],
  ["VDP", "SLV", 1],
]; // third value = pipe size class (3 = main trunk)

/* ---------- Overflow points (CSOs) and their controllable asset ---------- */
// noise = how the real night differs from the model (unknown to the model; used to simulate outcomes)
const OVERFLOWS = [
  { id: "OV-01", name: "Brouwersgracht",      district: "centrum",   lat: 52.3812, lng: 4.8875, water: "Brouwersgracht",   bias: 0.4,  noise: 0.0,  sensor: "VS-01", asset: { type: "weir", name: "Weir BR-2" } },
  { id: "OV-02", name: "Prinsengracht Noord", district: "centrum",   lat: 52.3765, lng: 4.8838, water: "Prinsengracht",    bias: 0.3,  noise: 0.2,  sensor: "VS-02", asset: { type: "tank", name: "Storage tank Westermarkt" } },
  { id: "OV-03", name: "Oudeschans",          district: "centrum",   lat: 52.3720, lng: 4.9045, water: "Oudeschans",       bias: 0.2,  noise: -0.3, sensor: "VS-03", asset: { type: "pump", name: "Pumping station Nieuwmarkt" } },
  { id: "OV-04", name: "Lijnbaansgracht",     district: "centrum",   lat: 52.3640, lng: 4.8820, water: "Lijnbaansgracht",  bias: 0.0,  noise: 0.3,  sensor: null,    asset: { type: "gate", name: "Floodgate LG-1" } },
  { id: "OV-05", name: "Amstel – Hortus",     district: "centrum",   lat: 52.3660, lng: 4.9070, water: "Amstel",           bias: -0.2, noise: -0.5, sensor: null,    asset: { type: "tank", name: "Storage tank Plantage" } },
  { id: "OV-06", name: "Westerpark",          district: "west",      lat: 52.3865, lng: 4.8745, water: "Westerkanaal",     bias: 0.3,  noise: -0.2, sensor: "VS-04", asset: { type: "tank", name: "Storage tank Westerpark" } },
  { id: "OV-07", name: "Kostverlorenvaart",   district: "west",      lat: 52.3735, lng: 4.8580, water: "Kostverlorenvaart", bias: 0.0, noise: 0.1,  sensor: null,    asset: { type: "pump", name: "Pumping station De Baarsjes" } },
  { id: "OV-08", name: "De Pijp",             district: "zuid",      lat: 52.3545, lng: 4.8950, water: "Boerenwetering",   bias: 0.2,  noise: -1.2, sensor: "VS-05", asset: { type: "weir", name: "Weir BW-3" } },
  { id: "OV-09", name: "Vondelpark",          district: "zuid",      lat: 52.3580, lng: 4.8700, water: "Vondelpark ponds", bias: -0.3, noise: 0.2,  sensor: null,    asset: { type: "tank", name: "Storage tank Overtoom" } },
  { id: "OV-10", name: "Oosterpark",          district: "oost",      lat: 52.3595, lng: 4.9195, water: "Singelgracht",     bias: 0.1,  noise: 0.4,  sensor: "VS-06", asset: { type: "pump", name: "Pumping station Oosterpark" } },
  { id: "OV-11", name: "Indische Buurt",      district: "oost",      lat: 52.3635, lng: 4.9420, water: "Lozingskanaal",    bias: -0.2, noise: -0.4, sensor: null,    asset: { type: "gate", name: "Floodgate IB-2" } },
  { id: "OV-12", name: "Buiksloterham",       district: "noord",     lat: 52.3910, lng: 4.9085, water: "Johan van Hasseltkanaal", bias: 0.0, noise: 1.0, sensor: "VS-07", asset: { type: "pump", name: "Pumping station Buiksloot" } },
  { id: "OV-13", name: "Slotervaart",         district: "nieuwwest", lat: 52.3590, lng: 4.8250, water: "Sloterplas",       bias: 0.0,  noise: -0.3, sensor: null,    asset: { type: "weir", name: "Weir SV-1" } },
];

/* ---------- Prediction model (logistic; learned from history in a real system) ---------- */
const MODEL = {
  intercept: -6.8,
  weights: { intensity: 2.6, antecedent: 1.6, fill: 2.2, soil: 1.2, turbidity: 0.9, conductivity: 0.5, combined: 1.2 },
};
const sigmoid = (z) => 1 / (1 + Math.exp(-z));
function logit(s, o) {
  const d = DISTRICTS[o.district];
  const x = {
    intensity: Math.min(s.peak / d.capacity, 1.8),
    antecedent: s.antecedent / 30,
    fill: (s.fill * d.fillFactor) / 60,
    soil: s.soil / 100,
    turbidity: s.turbidity / 70,
    conductivity: -s.conductivity / 25,
    combined: d.combined,
  };
  let z = MODEL.intercept + o.bias;
  for (const k in MODEL.weights) z += MODEL.weights[k] * x[k];
  return z;
}

const ACT_THRESHOLD = 0.5;   // AI acts on its own above this predicted risk
const MITIGATION = 1.9;      // effect of an action, in logit units

/* ---------- Simulate one night for a scenario ---------- */
function simulateNight(s) {
  const fmtT = (t) => { const mins = Math.round(t * 60), h = (START_HOUR + Math.floor(mins / 60)) % 24, m = mins % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`; };
  const volScale = s.peak / 17;
  let actIdx = 0;
  const points = OVERFLOWS.map((o, i) => {
    const z = logit(s, o);
    const risk = sigmoid(z);
    const acted = risk >= ACT_THRESHOLD;
    const zTrue = z + o.noise;                       // what would really have happened without action
    const zAfter = zTrue - (acted ? MITIGATION : 0); // what really happened
    const spillNoAction = zTrue > 0 ? Math.round((220 + 520 * zTrue) * volScale) : 0;
    const spill = zAfter > 0 ? Math.round((220 + 520 * zAfter) * volScale) : 0;
    const margin = zAfter > 0 ? 0 : Math.max(3, Math.round(-zAfter * 14 + 3)); // cm below weir crest

    let result = null;
    if (o.sensor) {
      if (acted && zTrue > 0 && zAfter <= 0) result = "confirmed";
      else if (acted && zAfter > 0) result = "partly";
      else if (acted && zTrue <= 0) result = "falsealarm";
      else if (!acted && zTrue > 0) result = "missed";
      else result = "quiet";
    }
    const actT = acted ? 0.35 + 0.13 * actIdx++ : null;
    const a = o.asset;
    const actionText = !acted ? null :
      a.type === "tank" ? `Started emptying ${a.name}` :
      a.type === "pump" ? `${a.name} to full capacity` :
      a.type === "gate" ? `Partly closed ${a.name}` : `Raised crest of ${a.name}`;
    const mag = Math.max(30, Math.min(90, Math.round((30 + 90 * (risk - 0.5)) / 10) * 10));
    const act = !acted ? null : actionFor(a, mag);
    const short = act ? act.title : null;
    const fill = Math.round(s.fill * DISTRICTS[o.district].fillFactor);
    const tree = decisionPath(s, o, fill);
    return {
      ...o, risk, acted, actT, short, act, mag, fill, tree, actTime: actT != null ? fmtT(actT) : null, actionText,
      spill, spillNoAction, margin, result,
      validateT: o.sensor ? s.peakT + 1.6 + 0.12 * i : null,
    };
  });
  return { points, fmtT };
}

/* ---------- Actions and their size ---------- */
function actionFor(a, mag) {
  switch (a.type) {
    case "gate": return { title: `${a.name} closed to ${mag}%`, unit: "%", value: mag, min: 0, max: 100, verb: "Closed", label: "closure" };
    case "weir": { const cm = Math.round(mag / 3); return { title: `${a.name} raised ${cm} cm`, unit: " cm", value: cm, min: 0, max: 40, verb: "Raised", label: "crest height" }; }
    case "tank": { const lvl = 100 - mag; return { title: `${a.name.replace("Storage tank", "Tank")} emptied to ${lvl}%`, unit: "%", value: lvl, min: 0, max: 100, verb: "Emptied", label: "target level" }; }
    case "pump": { const cap = Math.min(100, 60 + Math.round(mag / 2)); return { title: `${a.name.replace("Pumping station", "Pump")} to ${cap}% capacity`, unit: "%", value: cap, min: 40, max: 100, verb: "Increased", label: "capacity" }; }
  }
}

/* ---------- Decision tree (explains each decision) ----------
   Each node tests one input; the leaf carries the flood probability. */
function decisionPath(s, o, fill) {
  const comb = Math.round(DISTRICTS[o.district].combined * 100);
  const steps = [];
  const test = (label, value, unit, thr) => { const pass = value >= thr; steps.push({ label, value, unit, thr, pass }); return pass; };
  if (test("Rain forecast", s.peak, " mm/h", 10)) {
    if (test("Soil saturation", s.soil, "%", 65)) {
      if (test("Sewer fill", fill, "%", 45)) test("Combined sewer", comb, "%", 50);
      else test("Humidity", s.humidity, "%", 90);
    } else test("Humidity", s.humidity, "%", 90);
  } else {
    test("Soil saturation", s.soil, "%", 80);
  }
  return steps;
}

/* ---------- Sensors ---------- */
// cheap, above-ground sensors (LoRaWAN)
const SENSOR_TYPES = {
  rain:     { label: "Rain gauge", short: "Rain" },
  humidity: { label: "Humidity & temperature", short: "Humidity" },
  soil:     { label: "Soil moisture", short: "Soil" },
  canal:    { label: "Canal level", short: "Canal" },
};
const CHEAP_SENSORS = [
  ["rain", 52.3770, 4.8905], ["humidity", 52.3705, 4.8870], ["soil", 52.3690, 4.8990], ["canal", 52.3755, 4.8862],
  ["rain", 52.3830, 4.8700], ["soil", 52.3880, 4.8800], ["humidity", 52.3800, 4.8560], ["canal", 52.3700, 4.8545],
  ["rain", 52.3620, 4.8920], ["canal", 52.3590, 4.8985], ["soil", 52.3575, 4.8760], ["humidity", 52.3500, 4.8850],
  ["rain", 52.3640, 4.9230], ["humidity", 52.3700, 4.9160], ["canal", 52.3655, 4.9330], ["soil", 52.3560, 4.9260],
  ["rain", 52.3930, 4.9150], ["canal", 52.3870, 4.9020], ["rain", 52.3600, 4.8400], ["soil", 52.3650, 4.8200],
  ["humidity", 52.3425, 4.8800], ["canal", 52.3480, 4.9100], ["rain", 52.3760, 4.9060], ["soil", 52.3735, 4.8790],
].map(([type, lat, lng], i) => ({ id: `LW-${String(i + 1).padStart(2, "0")}`, type, lat, lng }));

/* ---------- Where floods / overflows happened before (for the heatmap) ---------- */
const FLOOD_HISTORY = (() => {
  let seed = 11;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const g = () => { let u = 0; for (let i = 0; i < 4; i++) u += r(); return (u - 2) / 1.15; }; // ~normal
  const clusters = [
    [52.3730, 4.8930, 0.0045, 0.0075, 90],  // old centre
    [52.3765, 4.8840, 0.0030, 0.0050, 45],  // Jordaan / canal belt west
    [52.3665, 4.8995, 0.0030, 0.0060, 40],  // canal belt south
    [52.3655, 4.8680, 0.0035, 0.0060, 35],  // Oud-West
    [52.3550, 4.8935, 0.0030, 0.0050, 35],  // De Pijp
    [52.3605, 4.9200, 0.0035, 0.0060, 25],  // Oost
    [52.3860, 4.8760, 0.0025, 0.0050, 15],  // Westerpark
    [52.3910, 4.9090, 0.0025, 0.0050, 10],  // Noord (newer)
  ];
  const f = [];
  for (const [lat, lng, sl, sg, n] of clusters)
    for (let i = 0; i < n; i++) f.push({ type: "Feature", properties: { w: 0.4 + r() * 0.6 }, geometry: { type: "Point", coordinates: [lng + g() * sg, lat + g() * sl] } });
  return { type: "FeatureCollection", features: f };
})();

/* ---------- Result wording ---------- */
const RESULTS = {
  confirmed:  { icon: "✓", label: "Needed",     cls: "r-ok",   text: (p) => `${p.margin} cm below weir · ~${p.spillNoAction.toLocaleString("en-GB")} m³ avoided` },
  partly:     { icon: "✓", label: "Reduced",    cls: "r-ok",   text: (p) => `${p.spill.toLocaleString("en-GB")} m³ spilled (~${p.spillNoAction.toLocaleString("en-GB")} without)` },
  falsealarm: { icon: "✗", label: "Not needed", cls: "r-warn", text: (p) => `${p.margin} cm below weir · would not have spilled` },
  missed:     { icon: "!", label: "Missed",     cls: "r-bad",  text: (p) => `${p.spill.toLocaleString("en-GB")} m³ spilled at ${Math.round(p.risk * 100)}% predicted risk` },
  quiet:      { icon: "✓", label: "Correct",    cls: "r-ok",   text: (p) => `No action, no overflow` },
};

window.SSM = { START_HOUR, T_END, T_OFFICE, SCENARIOS, DISTRICTS, NODES, EDGES, OVERFLOWS, RESULTS, SENSOR_TYPES, CHEAP_SENSORS, FLOOD_HISTORY, rainAt, simulateNight };
