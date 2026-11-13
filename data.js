/* =========================================================
   Smart Sewage Management — simulated data + model
   Everything in this file is SIMULATED for the prototype.
   Locations are approximate; capacities, costs and history
   are illustrative, not real Amsterdam figures.
   ========================================================= */

// Small seeded random generator so the demo looks the same on every load
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261113);
const rnd = (a, b) => a + (b - a) * rand();
const sigmoid = (z) => 1 / (1 + Math.exp(-z));

/* ---------- Weather scenarios ---------- */
// Hourly rain is a smooth bump: peak intensity at a given hour, with a width
function rainCurve(peak, at, width, base = 0) {
  return Array.from({ length: 24 }, (_, h) => {
    const v = base + peak * Math.exp(-0.5 * ((h - at) / width) ** 2);
    return Math.round(v * 10) / 10;
  });
}

const SCENARIOS = {
  light: {
    id: "light", label: "Light showers", level: "light",
    title: "Light showers, low risk",
    text: "Scattered showers through the afternoon and evening. Soils are fairly dry and the sewer has plenty of room. No action expected.",
    hourly: rainCurve(3.2, 8, 2.4, 0.05),
    antecedent: 6, soil: 48, canal: -2, fill: 31, turbidity: 9, conductivity: -3,
  },
  heavy: {
    id: "heavy", label: "Heavy rain", level: "heavy",
    title: "Storm with heavy rain",
    text: "A band of thunderstorms reaches Amsterdam from the south-west this afternoon. After a wet week the soil can hold little more, so most rain will run straight into the sewer.",
    hourly: rainCurve(17, 7, 1.15, 0.1),
    antecedent: 22, soil: 74, canal: 4, fill: 46, turbidity: 38, conductivity: -14,
  },
  cloudburst: {
    id: "cloudburst", label: "Cloudburst", level: "extreme",
    title: "Cloudburst warning",
    text: "A slow-moving storm cell could drop a month's worth of rain in a few hours. Overflows in the old centre are likely; early action can limit how much spills into the canals.",
    hourly: rainCurve(46, 6, 0.72, 0.1),
    antecedent: 12, soil: 66, canal: 5, fill: 41, turbidity: 71, conductivity: -26,
  },
};
for (const s of Object.values(SCENARIOS)) {
  s.total = Math.round(s.hourly.reduce((a, b) => a + b, 0));
  s.peak = Math.max(...s.hourly);
  s.peakHour = s.hourly.indexOf(s.peak);
}

/* ---------- Districts ---------- */
// combined = share of combined sewer (rain + wastewater in one pipe), capacity in mm/h
const DISTRICTS = [
  { id: "centrum",   name: "Centrum",   combined: 0.92, capacity: 20, fillFactor: 1.10, center: [52.3730, 4.8930] },
  { id: "west",      name: "West",      combined: 0.62, capacity: 24, fillFactor: 1.02, center: [52.3780, 4.8650] },
  { id: "zuid",      name: "Zuid",      combined: 0.55, capacity: 25, fillFactor: 1.00, center: [52.3510, 4.8850] },
  { id: "oost",      name: "Oost",      combined: 0.50, capacity: 26, fillFactor: 0.98, center: [52.3600, 4.9300] },
  { id: "noord",     name: "Noord",     combined: 0.22, capacity: 32, fillFactor: 0.90, center: [52.3950, 4.9200] },
  { id: "nieuwwest", name: "Nieuw-West",combined: 0.25, capacity: 30, fillFactor: 0.90, center: [52.3620, 4.8050] },
  { id: "zuidoost",  name: "Zuidoost",  combined: 0.10, capacity: 35, fillFactor: 0.85, center: [52.3150, 4.9600] },
];
const DISTRICT = Object.fromEntries(DISTRICTS.map((d) => [d.id, d]));

/* ---------- Overflow points (CSOs) and the asset that can act on them ---------- */
// asset.type: tank (storage tank), pump (pumping station), weir (adjustable weir / gate)
const OVERFLOWS = [
  { id: "OV-01", name: "Brouwersgracht",      district: "centrum",  lat: 52.3812, lng: 4.8875, water: "Brouwersgracht", bias: 0.4,  asset: { type: "weir", name: "Weir BR-2", volume: 900 } },
  { id: "OV-02", name: "Prinsengracht Noord", district: "centrum",  lat: 52.3765, lng: 4.8838, water: "Prinsengracht",  bias: 0.3,  asset: { type: "tank", name: "Storage tank Westermarkt", volume: 2400 } },
  { id: "OV-03", name: "Oudeschans",          district: "centrum",  lat: 52.3720, lng: 4.9045, water: "Oudeschans",     bias: 0.2,  asset: { type: "pump", name: "Pumping station Nieuwmarkt", volume: 1600 } },
  { id: "OV-04", name: "Lijnbaansgracht",     district: "centrum",  lat: 52.3640, lng: 4.8820, water: "Lijnbaansgracht",bias: 0.0,  asset: { type: "weir", name: "Gate LG-1", volume: 700 } },
  { id: "OV-05", name: "Amstel – Hortus",     district: "centrum",  lat: 52.3660, lng: 4.9070, water: "Amstel",         bias: -0.2, asset: { type: "tank", name: "Storage tank Plantage", volume: 1800 } },
  { id: "OV-06", name: "Westerpark",          district: "west",     lat: 52.3865, lng: 4.8745, water: "Westerkanaal",   bias: 0.3,  asset: { type: "tank", name: "Storage tank Westerpark", volume: 3200 } },
  { id: "OV-07", name: "Kostverlorenvaart",   district: "west",     lat: 52.3735, lng: 4.8580, water: "Kostverlorenvaart", bias: 0.0, asset: { type: "pump", name: "Pumping station De Baarsjes", volume: 1400 } },
  { id: "OV-08", name: "De Pijp",             district: "zuid",     lat: 52.3545, lng: 4.8950, water: "Boerenwetering", bias: 0.2,  asset: { type: "weir", name: "Weir BW-3", volume: 800 } },
  { id: "OV-09", name: "Vondelpark",          district: "zuid",     lat: 52.3580, lng: 4.8700, water: "Vondelpark ponds", bias: -0.3, asset: { type: "tank", name: "Storage tank Overtoom", volume: 2000 } },
  { id: "OV-10", name: "Oosterpark",          district: "oost",     lat: 52.3595, lng: 4.9195, water: "Singelgracht",   bias: 0.1,  asset: { type: "pump", name: "Pumping station Oosterpark", volume: 1500 } },
  { id: "OV-11", name: "Indische Buurt",      district: "oost",     lat: 52.3635, lng: 4.9420, water: "Lozingskanaal",  bias: -0.2, asset: { type: "weir", name: "Gate IB-2", volume: 600 } },
  { id: "OV-12", name: "Buiksloterham",       district: "noord",    lat: 52.3910, lng: 4.9085, water: "Johan van Hasseltkanaal", bias: 0.0, asset: { type: "pump", name: "Pumping station Buiksloot", volume: 1700 } },
  { id: "OV-13", name: "Slotervaart",         district: "nieuwwest",lat: 52.3590, lng: 4.8250, water: "Sloterplas",     bias: 0.0,  asset: { type: "weir", name: "Weir SV-1", volume: 700 } },
  { id: "OV-14", name: "Bijlmer",             district: "zuidoost", lat: 52.3170, lng: 4.9550, water: "Gaasperplas",    bias: -0.1, asset: { type: "tank", name: "Storage tank Bijlmer", volume: 2500 } },
];

/* ---------- The prediction model ----------
   A logistic model on normalised features. In a real system the weights are
   learned from history and updated after every verified event. */
const MODEL = {
  intercept: -6.8,
  weights: {
    intensity: 2.6,     // peak rain / district capacity
    antecedent: 1.6,    // rain in previous 72 h
    fill: 2.2,          // sewer fill from cheap level sensors
    soil: 1.2,          // soil saturation
    turbidity: 0.9,     // first-flush signal (being tested)
    conductivity: 0.5,  // dilution signal (being tested)
    combined: 1.2,      // share of combined sewer
  },
  // relative importance shown on the Learning page (sums to 1)
  importance: [
    { name: "Peak rain intensity", v: 0.31 },
    { name: "Rain in last 72 h", v: 0.17 },
    { name: "Sewer fill (LoRa level)", v: 0.17 },
    { name: "Soil saturation", v: 0.12 },
    { name: "Combined-sewer share", v: 0.09 },
    { name: "Turbidity spike", v: 0.08, test: true },
    { name: "Canal level", v: 0.04 },
    { name: "Conductivity drop", v: 0.02, test: true },
  ],
};

function features(s, district) {
  return {
    intensity: Math.min(s.peak / district.capacity, 1.8),
    antecedent: s.antecedent / 30,
    fill: (s.fill * district.fillFactor) / 60,
    soil: s.soil / 100,
    turbidity: s.turbidity / 70,
    conductivity: -s.conductivity / 25,
    combined: district.combined,
  };
}

// returns probability of overflow (0..1). mitigation lowers the logit (approved actions)
function predictRisk(s, overflow, mitigation = 0) {
  const d = DISTRICT[overflow.district];
  const x = features(s, d);
  let z = MODEL.intercept + overflow.bias - mitigation;
  for (const k in MODEL.weights) z += MODEL.weights[k] * x[k];
  return sigmoid(z);
}

/* ---------- Sewer fill simulation (simple reservoir) ----------
   fill % over 24 h for a district. preEmpty = % points of storage freed
   before the storm by approved actions. */
const KIN = 2.2, OUT0 = 2.5, OUT1 = 0.10; // inflow per mm, base and level-dependent outflow
function simulateFill(s, district, preEmpty = 0) {
  const out = [];
  let f = s.fill * district.fillFactor;
  const kIn = KIN / (district.capacity / 20);          // % per mm of rain
  const lead = Math.max(1, s.peakHour - 1);
  for (let h = 0; h < 24; h++) {
    // pre-emptying happens in the hours before the peak
    if (preEmpty > 0 && h < lead) f -= preEmpty / lead;
    const outflow = OUT0 + OUT1 * Math.max(0, f - 30); // pumps/treatment take more when fuller
    f = Math.max(12, f + kIn * s.hourly[h] - outflow);
    out.push(Math.round(f * 10) / 10);
  }
  return out;
}

/* ---------- History: past events, used for "similar events" ---------- */
const HISTORY = (() => {
  const events = [];
  const start = new Date("2020-03-01").getTime();
  const end = new Date("2026-10-20").getTime();
  for (let i = 0; i < 90; i++) {
    const kind = rand();
    const peak = kind < 0.55 ? rnd(2, 10) : kind < 0.88 ? rnd(10, 26) : rnd(26, 55);
    const total = peak * rnd(1.4, 2.4);
    const e = {
      date: new Date(start + rand() * (end - start)),
      peak: Math.round(peak * 10) / 10,
      total: Math.round(total),
      antecedent: Math.round(rnd(0, 38)),
      soil: Math.round(rnd(35, 92)),
      fill: Math.round(rnd(25, 62)),
      turbidity: Math.round(Math.max(0, peak * rnd(0.8, 2.0) + rnd(-8, 8))),
      conductivity: -Math.round(Math.max(0, peak * rnd(0.3, 0.7) + rnd(-3, 3))),
    };
    // outcome at the Centrum overflow points according to the "true" process + noise
    const p = predictRisk({ ...e }, OVERFLOWS[0]) ;
    const noisy = sigmoid(Math.log(p / (1 - p)) + rnd(-1.2, 1.2));
    e.overflow = noisy > 0.5;
    e.volume = e.overflow ? Math.round(150 + noisy * peak * rnd(40, 110)) : 0;
    e.verified = e.date > new Date("2023-01-01"); // first verification sensors installed in 2023
    events.push(e);
  }
  return events.sort((a, b) => b.date - a.date);
})();

function similarEvents(s, n = 3) {
  const keys = ["peak", "total", "antecedent", "soil", "fill", "turbidity", "conductivity"];
  const sd = {};
  for (const k of keys) {
    const vals = HISTORY.map((e) => e[k]);
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    sd[k] = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length) || 1;
  }
  const scored = HISTORY.map((e) => {
    let d = 0;
    for (const k of keys) d += ((e[k] - s[k]) / sd[k]) ** 2;
    d = Math.sqrt(d / keys.length);
    return { e, sim: Math.round(100 * Math.exp(-d * 0.55)) };
  });
  return scored.sort((a, b) => b.sim - a.sim).slice(0, n);
}

/* ---------- Sensors ---------- */
const SENSOR_TYPES = {
  rain:    { label: "Rain gauge",            layer: "cheap", unit: "mm/h", cost: 250 },
  level:   { label: "Manhole level (ultrasonic)", layer: "cheap", unit: "% full", cost: 380 },
  quality: { label: "Water-quality probe",   layer: "cheap", unit: "NTU", cost: 520 },
  verify:  { label: "In-sewer flow & level (radar)", layer: "verify", unit: "cm below weir", cost: 9000 },
};

const SENSORS = (() => {
  const list = [];
  let n = 1;
  const counts = { rain: 12, level: 38, quality: 14 };
  for (const [type, count] of Object.entries(counts)) {
    for (let i = 0; i < count; i++) {
      const ov = OVERFLOWS[Math.floor(rand() * OVERFLOWS.length)];
      const spread = type === "rain" ? 0.02 : 0.009;
      list.push({
        id: `LW-${String(n++).padStart(3, "0")}`, type,
        lat: ov.lat + rnd(-spread, spread), lng: ov.lng + rnd(-spread * 1.6, spread * 1.6),
        near: ov.name, district: ov.district,
        battery: Math.round(rnd(38, 99)),
        lastSeen: Math.round(rnd(1, 28)),
        installed: 2025 + Math.round(rand()),
      });
    }
  }
  // verification sensors at the overflow points where they add most value
  ["OV-01", "OV-02", "OV-03", "OV-06", "OV-08", "OV-10", "OV-12", "OV-07", "OV-04"].forEach((id, i) => {
    const ov = OVERFLOWS.find((o) => o.id === id);
    list.push({
      id: `VS-${String(i + 1).padStart(2, "0")}`, type: "verify",
      lat: ov.lat + 0.0028, lng: ov.lng - 0.0042, near: ov.name, district: ov.district,
      battery: null, lastSeen: Math.round(rnd(1, 5)), installed: 2024,
    });
  });
  return list;
})();

/* ---------- Learning loop ---------- */
// Share of warnings that verification confirmed were needed, per month
const PRECISION = (() => {
  const out = [];
  const d = new Date("2024-07-01");
  let p = 0.5;
  for (let i = 0; i < 28; i++) {
    p = Math.min(0.9, p + 0.014 + rnd(-0.03, 0.03));
    out.push({ month: new Date(d.getFullYear(), d.getMonth() + i, 1), v: Math.round(p * 100) });
  }
  return out;
})();

const VERIFY_LOG = [
  { date: "2026-10-29", point: "OV-02 Prinsengracht Noord", risk: 78, action: "Pre-emptied storage tank", result: "needed",  detail: "Peak 9 cm below weir — overflow avoided" },
  { date: "2026-10-29", point: "OV-06 Westerpark",          risk: 64, action: "Pre-emptied storage tank", result: "needed",  detail: "Peak 14 cm below weir — overflow avoided" },
  { date: "2026-10-14", point: "OV-10 Oosterpark",          risk: 57, action: "Pumping station to full",  result: "notneeded", detail: "Peak 46 cm below weir — would not have spilled" },
  { date: "2026-10-03", point: "OV-01 Brouwersgracht",      risk: 88, action: "Lowered inlet gate",       result: "partial", detail: "Spilled 140 m³ (est. 610 m³ without action)" },
  { date: "2026-09-21", point: "OV-08 De Pijp",             risk: 52, action: "Raised weir crest",        result: "needed",  detail: "Peak 6 cm below weir — overflow avoided" },
  { date: "2026-09-21", point: "OV-12 Buiksloterham",       risk: 41, action: "No action (below threshold)", result: "missed", detail: "Spilled 90 m³ — model now weights soil saturation higher" },
  { date: "2026-09-02", point: "OV-03 Oudeschans",          risk: 61, action: "Pumping station to full",  result: "needed",  detail: "Peak 11 cm below weir — overflow avoided" },
  { date: "2026-08-17", point: "OV-07 Kostverlorenvaart",   risk: 55, action: "Pumping station to full",  result: "notneeded", detail: "Peak 38 cm below weir — would not have spilled" },
];

const SENSOR_ECON = { verifyBefore: 24, verifyNow: 9 };

window.SSM = {
  SCENARIOS, DISTRICTS, DISTRICT, OVERFLOWS, MODEL, HISTORY, SENSORS, SENSOR_TYPES,
  PRECISION, VERIFY_LOG, SENSOR_ECON,
  predictRisk, simulateFill, similarEvents,
};
