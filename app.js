/* =========================================================
   Smart Sewage Management — app logic
   ========================================================= */
(() => {
  const S = window.SSM;
  const $ = (sel, el = document) => el.querySelector(sel);
  const fmt = new Intl.NumberFormat("en-GB");
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  const state = {
    scenario: "heavy",
    approved: new Set(),
    dismissed: new Set(),
    mapHour: 0,
    sensorFilter: "all",
    selected: null,
  };

  /* ---------- time helpers ---------- */
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const hourLabel = (h) => {
    const d = new Date(now.getTime() + h * 3600e3);
    return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  };
  const dayLabel = (h) => {
    const d = new Date(now.getTime() + h * 3600e3);
    return d.getDate() !== now.getDate() ? "tomorrow " : "";
  };

  /* ---------- status ---------- */
  function status(p) {
    if (p < 0.25) return { cls: "s-ok", label: "Low", color: css("--ok") };
    if (p < 0.5) return { cls: "s-watch", label: "Watch", color: css("--watch") };
    if (p < 0.75) return { cls: "s-high", label: "High", color: css("--high") };
    return { cls: "s-severe", label: "Severe", color: css("--severe") };
  }
  const pct = (p) => Math.min(99, Math.max(1, Math.round(p * 100)));
  const chip = (p) => { const s = status(p); return `<span class="status-chip ${s.cls}">${s.label}</span>`; };

  /* ---------- icons ---------- */
  const ICON = {
    tank: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6"/><path d="M5 13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/></svg>',
    pump: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><path d="M12 12 8 6.5M12 12l6 1.5M12 12l-2 6.5"/><circle cx="12" cy="12" r="1.5"/></svg>',
    weir: '<svg viewBox="0 0 24 24"><path d="M3 19h18"/><path d="M7 19V9h10v10"/><path d="M7 13h10"/><path d="M3 6c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/></svg>',
  };

  /* ---------- core computations ---------- */
  const scen = () => S.SCENARIOS[state.scenario];

  function buildActions() {
    const s = scen();
    const analogs = S.similarEvents(s, 3);
    const overflowed = analogs.filter((a) => a.e.overflow).length;
    return S.OVERFLOWS
      .map((o) => ({ o, risk: S.predictRisk(s, o) }))
      .filter((x) => x.risk >= 0.45)
      .sort((a, b) => b.risk - a.risk)
      .slice(0, 8)
      .map(({ o, risk }) => {
        const a = o.asset;
        const startH = Math.max(0, s.peakHour - (a.type === "tank" ? 4 : 3));
        let title, how, volume;
        if (a.type === "tank") {
          title = `Pre-empty ${a.name}`;
          how = `Pump down to 20% before ${hourLabel(startH + 2)}`;
          volume = Math.round(a.volume * 0.75);
        } else if (a.type === "pump") {
          title = `Run ${a.name} at full capacity`;
          how = `From ${hourLabel(startH)} until the peak has passed`;
          volume = a.volume;
        } else if (a.name.startsWith("Gate")) {
          title = `Partly close ${a.name}`;
          how = `Hold water in the pipes from ${hourLabel(startH)}`;
          volume = a.volume;
        } else {
          title = `Raise crest of ${a.name}`;
          how = `Use pipe storage from ${hourLabel(startH)}`;
          volume = a.volume;
        }
        return {
          id: o.id, o, risk, title, how, volume, type: a.type,
          due: hourLabel(startH),
          confidence: risk > 0.75 && overflowed >= 2 ? "High" : risk > 0.6 ? "Medium" : "Low",
          why: `Peak ${s.peak} mm/h at ${hourLabel(s.peakHour)} · ${overflowed} of 3 similar past events overflowed` +
               (s.turbidity > 30 ? " · turbidity spike upstream" : ""),
        };
      });
  }

  // risk for a point, taking approved actions into account
  function riskNow(o) {
    const mit = state.approved.has(o.id) ? 1.9 : 0;
    return S.predictRisk(scen(), o, mit);
  }

  function districtRisks() {
    return S.DISTRICTS.map((d) => {
      const pts = S.OVERFLOWS.filter((o) => o.district === d.id);
      const risks = pts.map(riskNow);
      const max = Math.max(...risks);
      return { d, risk: max, count: pts.length, hot: risks.filter((r) => r >= 0.5).length };
    }).sort((a, b) => b.risk - a.risk);
  }

  function cityRisk() {
    let num = 0, den = 0;
    for (const o of S.OVERFLOWS) {
      const w = S.DISTRICT[o.district].combined + 0.15;
      num += w * riskNow(o); den += w;
    }
    return num / den;
  }

  /* =========================================================
     OVERVIEW
     ========================================================= */
  let rainChart, fillChart;

  function renderHero() {
    const s = scen();
    const hero = $("#hero");
    hero.dataset.level = s.level;
    hero.style.setProperty("--rain-opacity", s.level === "light" ? 0.15 : s.level === "heavy" ? 0.38 : 0.6);
    $("#heroTitle").textContent = s.title;
    $("#heroText").textContent = s.text;
    $("#hsRain").textContent = `${s.total} mm`;
    $("#hsPeak").textContent = `${s.peak} mm/h`;
    $("#hsPeakTime").textContent = `${dayLabel(s.peakHour)}${hourLabel(s.peakHour)}`;
    $("#hsAnte").textContent = `${s.antecedent} mm`;

    const labels = s.hourly.map((_, h) => (h === 0 ? "Now" : hourLabel(h)));
    const colors = s.hourly.map((v, h) => (h === s.peakHour ? css("--teal-300") : "rgba(255,255,255,0.55)"));
    if (!rainChart) {
      rainChart = new Chart($("#rainChart"), {
        type: "bar",
        data: { labels, datasets: [{ label: "Rain", data: s.hourly, backgroundColor: colors, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: "bottom", barPercentage: 0.62, categoryPercentage: 0.9 }] },
        options: {
          maintainAspectRatio: false,
          animation: { duration: 500 },
          plugins: {
            legend: { display: false },
            tooltip: { displayColors: false, callbacks: { title: (i) => i[0].label, label: (c) => `${c.parsed.y} mm/h expected` } },
          },
          scales: {
            x: { grid: { display: false }, border: { display: false }, ticks: { color: "rgba(255,255,255,.7)", maxRotation: 0, autoSkip: true, maxTicksLimit: 8, font: { size: 11 } } },
            y: { grid: { color: "rgba(255,255,255,.08)" }, border: { display: false }, ticks: { color: "rgba(255,255,255,.55)", maxTicksLimit: 4, font: { size: 10.5 }, callback: (v) => `${v} mm/h` }, beginAtZero: true },
          },
        },
      });
    } else {
      rainChart.data.labels = labels;
      rainChart.data.datasets[0].data = s.hourly;
      rainChart.data.datasets[0].backgroundColor = colors;
      rainChart.update();
    }
  }

  function renderRisk() {
    const cr = cityRisk();
    $("#cityRisk").textContent = pct(cr);
    $("#cityMeter").style.width = `${pct(cr)}%`;
    $("#cityMeter").style.background = status(cr).color;
    $("#cityChip").outerHTML = `<span class="status-chip ${status(cr).cls}" id="cityChip">${status(cr).label}</span>`;
    const hot = S.OVERFLOWS.filter((o) => riskNow(o) >= 0.5).length;
    const approvedTxt = state.approved.size ? ` · ${state.approved.size} action${state.approved.size > 1 ? "s" : ""} approved` : "";
    $("#cityRiskSub").textContent = `${hot} of ${S.OVERFLOWS.length} overflow points above 50%${approvedTxt}`;

    $("#districtList").innerHTML = districtRisks().slice(0, 4).map(({ d, risk, count, hot }) => `
      <div class="district" data-district="${d.id}" title="Show on map">
        <div><div class="sub">Amsterdam</div><div class="name">${d.name}</div></div>
        <div class="pct">${pct(risk)}<small>%</small></div>
        <div class="sub">${hot} of ${count} points at risk · ${Math.round(d.combined * 100)}% combined sewer</div>
        <div>${chip(risk)}</div>
      </div>`).join("");
    document.querySelectorAll(".district").forEach((el) =>
      el.addEventListener("click", () => {
        const pts = S.OVERFLOWS.filter((o) => o.district === el.dataset.district).sort((a, b) => riskNow(b) - riskNow(a));
        state.selected = pts[0].id;
        location.hash = "#map";
      })
    );
  }

  function renderFill() {
    const s = scen();
    const d = S.DISTRICT.centrum;
    const acts = buildActions().filter((a) => a.o.district === "centrum" && !state.dismissed.has(a.id));
    const preEmpty = Math.min(45, acts.length * 9);
    const base = S.simulateFill(s, d, 0);
    const withA = S.simulateFill(s, d, preEmpty);
    const labels = base.map((_, h) => (h === 0 ? "Now" : hourLabel(h)));
    const grey = "#8a9a9c";
    const teal = css("--teal-500");

    $("#fillLegend").innerHTML = `
      <span><i class="dash" style="color:${grey}"></i>No action</span>
      <span><i style="background:${teal}"></i>With recommended actions${acts.length ? "" : " (none needed)"}</span>
      <span><i class="dash" style="color:${css("--severe")}"></i>Overflow threshold</span>`;

    const datasets = [
      { label: "No action", data: base, borderColor: grey, borderDash: [5, 4], borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, tension: 0.35 },
      { label: "With recommended actions", data: withA, borderColor: teal, backgroundColor: "rgba(0,156,130,.08)", fill: "origin", borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 5, tension: 0.35 },
    ];
    const ymax = Math.max(120, Math.ceil(Math.max(...base) / 20) * 20 + 10);
    if (!fillChart) {
      fillChart = new Chart($("#fillChart"), {
        type: "line",
        data: { labels, datasets },
        options: {
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${Math.round(c.parsed.y)}%${c.parsed.y > 100 ? " — spills" : ""}` } },
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: css("--ink-3"), maxRotation: 0, autoSkip: true, maxTicksLimit: 9, font: { size: 11 } } },
            y: { min: 0, max: ymax, grid: { color: "rgba(6,63,68,.06)" }, border: { display: false }, ticks: { color: css("--ink-3"), stepSize: 20, font: { size: 11 }, callback: (v) => `${v}%` } },
          },
        },
        plugins: [{
          id: "threshold",
          afterDatasetsDraw(chart) {
            const { ctx, chartArea: a, scales: { y } } = chart;
            const py = y.getPixelForValue(100);
            ctx.save();
            ctx.fillStyle = "rgba(194,47,60,0.05)";
            ctx.fillRect(a.left, a.top, a.right - a.left, py - a.top);
            ctx.strokeStyle = css("--severe"); ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
            ctx.setLineDash([]); ctx.fillStyle = css("--severe"); ctx.font = "600 11px " + css("--font");
            ctx.textAlign = "right"; ctx.fillText("Overflow into canals above this line", a.right - 4, py - 6);
            ctx.restore();
          },
        }],
      });
    } else {
      fillChart.data.labels = labels;
      fillChart.data.datasets[0].data = base;
      fillChart.data.datasets[1].data = withA;
      fillChart.options.scales.y.max = ymax;
      fillChart.update();
    }
  }

  function renderActionPreview() {
    const acts = buildActions().filter((a) => !state.dismissed.has(a.id));
    const el = $("#actionPreview");
    if (!acts.length) { el.innerHTML = `<div class="empty">No action needed — the sewer can handle this rain.</div>`; return; }
    el.innerHTML = acts.slice(0, 3).map((a) => `
      <div class="mini-action">
        <div class="ic">${ICON[a.type]}</div>
        <div><strong>${a.title}</strong><span class="muted">${a.o.name} · start ${a.due} · ${state.approved.has(a.id) ? "✓ approved" : `${pct(a.risk)}% risk`}</span></div>
      </div>`).join("") +
      (acts.length > 3 ? `<a class="link" href="#actions">+ ${acts.length - 3} more</a>` : "");
  }

  function renderAnalogs() {
    const s = scen();
    const list = S.similarEvents(s, 3);
    const df = { day: "numeric", month: "short", year: "numeric" };
    $("#analogs").innerHTML = list.map(({ e, sim }) => `
      <div class="analog">
        <div class="row-between"><span class="date">${e.date.toLocaleDateString("en-GB", df)}</span><span class="sim">${sim}% similar</span></div>
        <div class="sim-bar"><i style="width:${sim}%"></i></div>
        <dl>
          <dt>Peak intensity</dt><dd>${e.peak} mm/h</dd>
          <dt>Total rain</dt><dd>${e.total} mm</dd>
          <dt>Rain previous 72 h</dt><dd>${e.antecedent} mm</dd>
          <dt>Soil saturation</dt><dd>${e.soil}%</dd>
          <dt>Sewer fill at start</dt><dd>${e.fill}%</dd>
          <dt>Turbidity change</dt><dd>+${e.turbidity}%</dd>
        </dl>
        <div class="outcome">${e.overflow
          ? `<span class="status-chip s-severe">Overflow</span> &nbsp;${fmt.format(e.volume)} m³ spilled`
          : `<span class="status-chip s-ok">No overflow</span>`}
          <div class="muted tiny" style="margin-top:4px">${e.verified ? "Confirmed by verification sensor" : "From operator logbook (before verification sensors)"}</div>
        </div>
      </div>`).join("");
  }

  function spark(end, start, n = 12) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const v = start + (end - start) * t * t + Math.sin(i * 1.7) * Math.abs(end - start) * 0.06;
      pts.push(v);
    }
    const min = Math.min(...pts), max = Math.max(...pts), r = max - min || 1;
    const d = pts.map((v, i) => `${i ? "L" : "M"}${(i / (n - 1)) * 100},${24 - ((v - min) / r) * 20}`).join(" ");
    return `<svg class="spark" viewBox="0 0 100 26" preserveAspectRatio="none"><path d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
  }

  function renderConditions() {
    const s = scen();
    const tiles = [
      { label: "Sewer fill (avg.)", v: s.fill, unit: "%", delta: "38 manhole level nodes", sp: spark(s.fill, s.fill * 0.75) },
      { label: "Soil saturation", v: s.soil, unit: "%", delta: s.soil > 70 ? "Little room to absorb rain" : "Can still absorb rain", sp: spark(s.soil, s.soil - 8) },
      { label: "Canal level vs target", v: (s.canal > 0 ? "+" : "") + s.canal, unit: "cm", delta: "Target −0.40 m NAP", sp: spark(s.canal, s.canal - 4) },
      { label: "Rain last 72 h", v: s.antecedent, unit: "mm", delta: "12 rain gauges", sp: spark(s.antecedent, 0) },
      { label: "Turbidity", v: "+" + s.turbidity, unit: "%", delta: "vs. dry-weather baseline", sp: spark(s.turbidity, 0), flag: s.turbidity > 30 ? "First-flush signal" : "" },
      { label: "Conductivity", v: s.conductivity, unit: "%", delta: "vs. dry-weather baseline", sp: spark(s.conductivity, 0), flag: s.conductivity < -10 ? "Dilution signal" : "" },
    ];
    $("#condGrid").innerHTML = tiles.map((t) => `
      <div class="cond ${t.flag ? "flag" : ""}">
        <span class="label">${t.label}</span>
        <span class="big">${t.v}<small> ${t.unit}</small></span>
        ${t.flag ? `<span class="tag">⚠ ${t.flag}</span>` : `<span class="delta">${t.delta}</span>`}
        ${t.sp}
      </div>`).join("");
  }

  /* =========================================================
     ACTIONS
     ========================================================= */
  function renderActions() {
    const acts = buildActions();
    const open = acts.filter((a) => !state.dismissed.has(a.id) && !state.approved.has(a.id)).length;
    const badge = $("#navBadge");
    badge.textContent = open;
    badge.dataset.zero = open ? "0" : "1";
    $("#bellDot").classList.toggle("show", open > 0);

    const approved = acts.filter((a) => state.approved.has(a.id));
    $("#kpiVolume").textContent = `${fmt.format(approved.reduce((t, a) => t + a.volume, 0))} m³`;
    $("#kpiPoints").textContent = `${approved.length} of ${acts.length}`;

    const el = $("#actionList");
    if (!acts.length) {
      el.innerHTML = `<div class="card empty" style="grid-column:1/-1">No actions recommended for this forecast. The model will keep watching the sensors and the forecast.</div>`;
      return;
    }
    el.innerHTML = acts.map((a) => {
      const isA = state.approved.has(a.id), isD = state.dismissed.has(a.id);
      const after = S.predictRisk(scen(), a.o, 1.9);
      return `
      <article class="card action ${isA ? "approved" : ""} ${isD ? "dismissed" : ""}">
        <div class="top">
          <div class="ic">${ICON[a.type]}</div>
          <div style="flex:1;min-width:0">
            <div class="row-between"><h3>${a.title}</h3>${chip(a.risk)}</div>
            <div class="where">${a.o.id} · ${a.o.name} → ${a.o.water} · ${S.DISTRICT[a.o.district].name}</div>
          </div>
        </div>
        <div class="facts">
          <div><span class="label">Start</span><span class="big">${a.due}</span></div>
          <div><span class="label">Risk now → after</span><span class="big">${pct(a.risk)}% → ${pct(after)}%</span></div>
          <div><span class="label">Storage freed</span><span class="big">${fmt.format(a.volume)} m³</span></div>
        </div>
        <p class="why"><b>${a.how}.</b> ${a.why}. Confidence: <b>${a.confidence}</b>.</p>
        <div class="btns">
          ${isA || isD
            ? `<button class="btn btn-ghost small" data-undo="${a.id}">Undo</button>`
            : `<button class="btn btn-primary" data-approve="${a.id}">Approve</button><button class="btn btn-ghost" data-dismiss="${a.id}">Dismiss</button>`}
          <span class="state">${isA ? "✓ Sent to operations · verification pending" : isD ? "Dismissed — logged for learning" : "Awaiting operator"}</span>
        </div>
      </article>`;
    }).join("");
  }

  document.addEventListener("click", (ev) => {
    const t = ev.target.closest("[data-approve],[data-dismiss],[data-undo]");
    if (!t) return;
    if (t.dataset.approve) { state.approved.add(t.dataset.approve); toast("Action approved — sent to operations. Verification sensors will check the outcome."); }
    if (t.dataset.dismiss) { state.dismissed.add(t.dataset.dismiss); toast("Dismissed. The outcome will still be logged so the model can learn."); }
    if (t.dataset.undo) { state.approved.delete(t.dataset.undo); state.dismissed.delete(t.dataset.undo); }
    renderAll();
  });

  /* =========================================================
     MAP
     ========================================================= */
  let map, layers = {}, rainCells = [], csoMarkers = {};

  function initMap() {
    if (map) return;
    map = L.map("map", { zoomControl: true, attributionControl: true }).setView([52.367, 4.895], 12);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
      subdomains: "abcd", maxZoom: 19,
    }).addTo(map);

    layers.rain = L.layerGroup().addTo(map);
    layers.cheap = L.layerGroup().addTo(map);
    layers.verify = L.layerGroup().addTo(map);
    layers.cso = L.layerGroup().addTo(map);

    for (const s of S.SENSORS) {
      const t = S.SENSOR_TYPES[s.type];
      if (s.type === "verify") {
        L.marker([s.lat, s.lng], { icon: L.divIcon({ className: "", html: '<div class="vsensor"></div>', iconSize: [16, 16] }) })
          .bindTooltip(`<b>${s.id}</b> · ${t.label}<br>At ${s.near}`, { className: "tt" }).addTo(layers.verify);
      } else {
        L.circleMarker([s.lat, s.lng], { radius: 3.5, color: "#fff", weight: 1, fillColor: css("--teal-500"), fillOpacity: 0.9 })
          .bindTooltip(`<b>${s.id}</b> · ${t.label}<br>Battery ${s.battery}% · seen ${s.lastSeen} min ago`, { className: "tt" }).addTo(layers.cheap);
      }
    }
    L.control.layers(null, {
      "Rain cell": layers.rain, "Overflow points": layers.cso,
      "Cheap LoRaWAN nodes": layers.cheap, "Verification sensors": layers.verify,
    }, { position: "bottomright", collapsed: true }).addTo(map);

    $("#mapLegend").innerHTML = `
      <strong style="font-size:12.5px">Legend</strong>
      <div class="li"><span class="sym"><svg viewBox="0 0 14 14" style="width:14px;height:14px"><circle cx="7" cy="7" r="6" fill="${css("--severe")}" stroke="#fff" stroke-width="2"/></svg></span>Overflow point (colour = risk)</div>
      <div class="li"><span class="sym"><svg viewBox="0 0 14 14" style="width:14px;height:14px"><circle cx="7" cy="7" r="3.5" fill="${css("--teal-500")}" stroke="none"/></svg></span>Cheap LoRaWAN node (${S.SENSORS.filter((s) => s.type !== "verify").length})</div>
      <div class="li"><span class="sym"><div class="vsensor" style="width:10px;height:10px"></div></span>Verification sensor (${S.SENSORS.filter((s) => s.type === "verify").length})</div>
      <div class="li"><span class="sym"><svg viewBox="0 0 14 14" style="width:14px;height:14px"><circle cx="7" cy="7" r="6" fill="rgba(10,81,87,.35)" stroke="none"/></svg></span>Forecast rain cell</div>
      <div class="li muted tiny" style="gap:4px">${["s-ok", "s-watch", "s-high", "s-severe"].map((c, i) => `<span class="status-chip ${c}">${["Low", "Watch", "High", "Severe"][i]}</span>`).join("")}</div>`;

    $("#mapTime").addEventListener("input", (e) => { state.mapHour = +e.target.value; drawRain(); });
    let timer = null;
    $("#playBtn").addEventListener("click", () => {
      if (timer) { clearInterval(timer); timer = null; $("#playBtn").textContent = "▶ Play forecast"; return; }
      $("#playBtn").textContent = "❚❚ Pause";
      timer = setInterval(() => {
        state.mapHour = (state.mapHour + 1) % 24;
        $("#mapTime").value = state.mapHour;
        drawRain();
      }, 450);
    });
  }

  function drawRain() {
    const s = scen();
    const h = state.mapHour;
    layers.rain.clearLayers();
    const centre = [52.372, 4.895];
    const step = [0.018, 0.03]; // moves SW → NE
    const pos = [centre[0] + (h - s.peakHour) * step[0], centre[1] + (h - s.peakHour) * step[1]];
    const intensity = s.hourly[h] / Math.max(s.peak, 1);
    const scale = s.level === "light" ? 0.5 : 1;
    [[5200, 0.10], [3400, 0.16], [1800, 0.24]].forEach(([r, o]) =>
      L.circle(pos, { radius: r * (0.6 + 0.6 * scale), stroke: false, fillColor: css("--teal-800"), fillOpacity: o * (0.25 + intensity) }).addTo(layers.rain)
    );
    $("#mapTimeLabel").textContent = `${h === 0 ? "Now" : dayLabel(h) + hourLabel(h)} · ${s.hourly[h]} mm/h`;
  }

  function renderMap() {
    if (!map) return;
    layers.cso.clearLayers();
    csoMarkers = {};
    for (const o of S.OVERFLOWS) {
      const r = riskNow(o);
      const st = status(r);
      const m = L.circleMarker([o.lat, o.lng], {
        radius: o.id === state.selected ? 13 : 10, color: "#fff", weight: o.id === state.selected ? 4 : 2.5,
        fillColor: st.color, fillOpacity: 0.95,
      }).bindTooltip(`<b>${o.id} ${o.name}</b><br>${pct(r)}% overflow risk · ${st.label}`, { className: "tt", direction: "top", offset: [0, -8] });
      m.on("click", () => { state.selected = o.id; renderMap(); });
      m.addTo(layers.cso);
      csoMarkers[o.id] = m;
    }
    drawRain();
    renderMapSide();
  }

  function renderMapSide() {
    const s = scen();
    const list = [...S.OVERFLOWS].sort((a, b) => riskNow(b) - riskNow(a));
    const sel = S.OVERFLOWS.find((o) => o.id === state.selected);
    let detail = "";
    if (sel) {
      const r = riskNow(sel);
      const vs = S.SENSORS.find((x) => x.type === "verify" && x.near === sel.name);
      const nodes = S.SENSORS.filter((x) => x.type !== "verify" && x.near === sel.name).length;
      const act = buildActions().find((a) => a.id === sel.id);
      detail = `
        <div class="detail">
          <div class="row-between"><strong>${sel.id} · ${sel.name}</strong>${chip(r)}</div>
          <dl>
            <dt>Overflow risk</dt><dd>${pct(r)}%</dd>
            <dt>Discharges into</dt><dd>${sel.water}</dd>
            <dt>District</dt><dd>${S.DISTRICT[sel.district].name}</dd>
            <dt>Controllable asset</dt><dd>${sel.asset.name}</dd>
            <dt>Cheap nodes nearby</dt><dd>${nodes}</dd>
            <dt>Verification sensor</dt><dd>${vs ? vs.id : "None — model-only"}</dd>
          </dl>
          ${act ? `<div class="mini-action" style="background:#fff"><div class="ic">${ICON[act.type]}</div><div><strong>${act.title}</strong><span class="muted">${state.approved.has(act.id) ? "✓ approved" : `start ${act.due}`}</span></div></div>
                   ${state.approved.has(act.id) ? "" : `<button class="btn btn-primary small" data-approve="${act.id}">Approve action</button>`}`
                : `<span class="muted small">No action needed at this point for ${s.label.toLowerCase()}.</span>`}
        </div>`;
    }
    $("#mapSide").innerHTML = `
      <h3>Overflow points</h3>
      <p class="muted small">Click a point on the map or in the list.</p>
      ${detail}
      <div class="csso-list">${list.map((o) => `
        <div class="csso ${o.id === state.selected ? "sel" : ""}" data-cso="${o.id}">
          <span class="n">${o.id} · ${o.name}</span>${chip(riskNow(o))}
          <span class="s">${S.DISTRICT[o.district].name} → ${o.water}</span><span class="s" style="text-align:right">${pct(riskNow(o))}%</span>
        </div>`).join("")}</div>`;
    document.querySelectorAll("[data-cso]").forEach((el) => el.addEventListener("click", () => {
      state.selected = el.dataset.cso;
      const o = S.OVERFLOWS.find((x) => x.id === state.selected);
      map.flyTo([o.lat, o.lng], 14, { duration: 0.6 });
      renderMap();
    }));
  }

  /* =========================================================
     LEARNING
     ========================================================= */
  let precisionChart;
  function renderLearning() {
    if (!precisionChart) {
      const teal = css("--teal-500");
      precisionChart = new Chart($("#precisionChart"), {
        type: "line",
        data: {
          labels: S.PRECISION.map((p) => p.month.toLocaleDateString("en-GB", { month: "short", year: "2-digit" })),
          datasets: [{ label: "Warnings confirmed", data: S.PRECISION.map((p) => p.v), borderColor: teal, backgroundColor: "rgba(0,156,130,.08)", fill: "origin", borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, tension: 0.3 }],
        },
        options: {
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { label: (c) => `${c.parsed.y}% of warnings were needed` } } },
          scales: {
            x: { grid: { display: false }, ticks: { color: css("--ink-3"), maxRotation: 0, autoSkip: true, maxTicksLimit: 8, font: { size: 11 } } },
            y: { min: 0, max: 100, grid: { color: "rgba(6,63,68,.06)" }, border: { display: false }, ticks: { color: css("--ink-3"), stepSize: 25, callback: (v) => `${v}%`, font: { size: 11 } } },
          },
        },
        plugins: [{
          id: "endLabel",
          afterDatasetsDraw(chart) {
            const meta = chart.getDatasetMeta(0);
            const pt = meta.data[meta.data.length - 1];
            const first = meta.data[0];
            const { ctx } = chart;
            ctx.save();
            ctx.font = "600 12px " + css("--font"); ctx.fillStyle = css("--ink");
            ctx.textAlign = "right";
            ctx.fillText(`${S.PRECISION[S.PRECISION.length - 1].v}% now`, pt.x - 6, pt.y - 10);
            ctx.textAlign = "left"; ctx.fillStyle = css("--ink-3");
            ctx.fillText(`${S.PRECISION[0].v}% at start`, first.x + 4, first.y + 18);
            ctx.restore();
          },
        }],
      });
    }

    $("#importance").innerHTML = S.MODEL.importance.map((f) => `
      <div class="imp-row ${f.test ? "test" : ""}">
        <span>${f.name}${f.test ? '<span class="tst">TESTING</span>' : ""}</span>
        <div class="bar"><i style="width:${(f.v / 0.31) * 100}%"></i></div>
        <span class="v">${Math.round(f.v * 100)}%</span>
      </div>`).join("");

    const { verifyBefore, verifyNow } = S.SENSOR_ECON;
    const cheapN = S.SENSORS.filter((s) => s.type !== "verify").length;
    const cheapCost = S.SENSORS.filter((s) => s.type !== "verify").reduce((t, s) => t + S.SENSOR_TYPES[s.type].cost, 0);
    const vCost = S.SENSOR_TYPES.verify.cost;
    $("#sensorEcon").innerHTML = `
      <div class="econ-row"><span class="lbl">Without the cheap layer + model</span><div class="dots">${Array.from({ length: verifyBefore }, () => "<i></i>").join("")}</div></div>
      <div class="econ-row"><span class="lbl">With it, today</span><div class="dots">${Array.from({ length: verifyBefore }, (_, i) => `<i class="${i < verifyNow ? "" : "gone"}"></i>`).join("")}</div></div>
      <div class="econ-sum">
        <div><span class="label">Verification sensors</span><span class="big">${verifyBefore} → ${verifyNow}</span></div>
        <div><span class="label">Cheap nodes (${cheapN})</span><span class="big">€${fmt.format(Math.round(cheapCost / 1000))}k</span></div>
        <div><span class="label">Saved on verification</span><span class="big">€${fmt.format(((verifyBefore - verifyNow) * vCost) / 1000)}k</span></div>
      </div>
      <p class="muted tiny">Illustrative costs: cheap node €250–520, verification sensor ≈ €${fmt.format(vCost)} installed. Excludes maintenance, which is far higher for in-sewer sensors.</p>`;

    const res = {
      needed: '<span class="status-chip s-ok">Needed</span>',
      notneeded: '<span class="status-chip s-watch">Not needed</span>',
      partial: '<span class="status-chip s-high">Partly helped</span>',
      missed: '<span class="status-chip s-severe">Missed</span>',
    };
    $("#verifyTable").innerHTML = `
      <thead><tr><th>Date</th><th>Overflow point</th><th class="num">Predicted risk</th><th>Action</th><th>Verified result</th></tr></thead>
      <tbody>${S.VERIFY_LOG.map((r) => `
        <tr><td>${new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td><td>${r.point}</td><td class="num">${r.risk}%</td><td>${r.action}</td>
        <td>${res[r.result]}<div class="muted tiny" style="margin-top:3px">${r.detail}</div></td></tr>`).join("")}
      </tbody>`;
  }

  /* =========================================================
     SENSORS
     ========================================================= */
  function reading(sn) {
    const s = scen();
    const r = ((parseInt(sn.id.slice(3), 10) * 37) % 17) / 17; // stable per-sensor variation
    switch (sn.type) {
      case "rain": return `${(s.hourly[0] * (0.6 + r)).toFixed(1)} mm/h`;
      case "level": return `${Math.round(s.fill * (0.75 + r * 0.5))}% full`;
      case "quality": return `${Math.round(18 * (1 + s.turbidity / 100) * (0.8 + r * 0.4))} NTU`;
      case "verify": return `${Math.max(2, Math.round((100 - s.fill) * (0.8 + r * 0.4)))} cm below weir`;
    }
  }

  function renderSensors() {
    const cheap = S.SENSORS.filter((s) => s.type !== "verify");
    const ver = S.SENSORS.filter((s) => s.type === "verify");
    const avgB = Math.round(cheap.reduce((t, s) => t + s.battery, 0) / cheap.length);
    $("#sensorKpis").innerHTML = `
      <div class="kpi"><span class="label">Cheap LoRaWAN nodes</span><span class="big">${cheap.length}</span></div>
      <div class="kpi"><span class="label">Verification sensors</span><span class="big">${ver.length}</span></div>
      <div class="kpi"><span class="label">Avg. battery (cheap nodes)</span><span class="big">${avgB}%</span></div>`;

    const opts = [["all", "All"], ["rain", "Rain gauges"], ["level", "Level"], ["quality", "Water quality"], ["verify", "Verification"]];
    $("#sensorFilter").innerHTML = opts.map(([k, l]) => `<button class="${state.sensorFilter === k ? "on" : ""}" data-sf="${k}">${l}</button>`).join("");
    document.querySelectorAll("[data-sf]").forEach((b) => b.addEventListener("click", () => { state.sensorFilter = b.dataset.sf; renderSensors(); }));

    const rows = S.SENSORS.filter((s) => state.sensorFilter === "all" || s.type === state.sensorFilter);
    $("#sensorTable").innerHTML = `
      <thead><tr><th>ID</th><th>Type</th><th>Near</th><th>District</th><th>Latest reading</th><th>Power</th><th class="num">Last seen</th><th class="num">Unit cost</th></tr></thead>
      <tbody>${rows.map((s) => {
        const t = S.SENSOR_TYPES[s.type];
        return `<tr>
          <td><b>${s.id}</b></td>
          <td><span class="type-tag"><i class="${s.type === "verify" ? "v" : ""}"></i>${t.label}</span></td>
          <td>${s.near}</td><td>${S.DISTRICT[s.district].name}</td>
          <td>${reading(s)}</td>
          <td>${s.battery == null ? '<span class="muted">Mains power</span>' : `<span class="batt"><i style="width:${s.battery}%"></i></span>${s.battery}%`}</td>
          <td class="num">${s.lastSeen} min ago</td>
          <td class="num">€${fmt.format(t.cost)}</td>
        </tr>`;
      }).join("")}</tbody>`;
  }

  /* =========================================================
     SHELL: scenario, routing, toast, clock
     ========================================================= */
  function renderScenarioSeg() {
    $("#scenarioSeg").innerHTML = Object.values(S.SCENARIOS)
      .map((s) => `<button role="radio" aria-checked="${s.id === state.scenario}" class="${s.id === state.scenario ? "on" : ""}" data-sc="${s.id}">${s.label}</button>`).join("");
    document.querySelectorAll("[data-sc]").forEach((b) => b.addEventListener("click", () => {
      if (state.scenario === b.dataset.sc) return;
      state.scenario = b.dataset.sc;
      state.approved.clear(); state.dismissed.clear();
      state.mapHour = Math.max(0, scen().peakHour - 1);
      $("#mapTime").value = state.mapHour;
      renderScenarioSeg();
      renderAll();
      toast(`Scenario: ${scen().label} — forecast and predictions updated`);
    }));
  }

  function renderAll() {
    renderHero();
    renderRisk();
    renderFill();
    renderActionPreview();
    renderAnalogs();
    renderConditions();
    renderActions();
    renderMap();
    renderSensors();
  }

  function route() {
    const page = (location.hash || "#overview").slice(1);
    const valid = ["overview", "map", "actions", "learning", "sensors", "concept"];
    const p = valid.includes(page) ? page : "overview";
    document.querySelectorAll(".page").forEach((el) => (el.hidden = el.id !== `page-${p}`));
    document.querySelectorAll(".nav a").forEach((a) => a.classList.toggle("active", a.dataset.page === p));
    if (p === "map") {
      initMap();
      setTimeout(() => {
        map.invalidateSize();
        renderMap();
        const o = S.OVERFLOWS.find((x) => x.id === state.selected);
        if (o) map.setView([o.lat, o.lng], 14);
      }, 30);
    }
    if (p === "learning") renderLearning();
    window.scrollTo({ top: 0 });
  }

  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
  }

  $("#bellBtn").addEventListener("click", () => {
    const n = buildActions().filter((a) => !state.approved.has(a.id) && !state.dismissed.has(a.id)).length;
    if (n) { toast(`${n} recommendation${n > 1 ? "s" : ""} waiting for approval`); location.hash = "#actions"; }
    else toast("No open recommendations");
  });

  function tick() {
    $("#clock").textContent = new Date().toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  Chart.defaults.font.family = css("--font");
  state.mapHour = Math.max(0, scen().peakHour - 1);
  $("#mapTime").value = state.mapHour;
  renderScenarioSeg();
  renderAll();
  route();
  tick(); setInterval(tick, 30e3);
  window.addEventListener("hashchange", route);
})();
