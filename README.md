# Smart Sewage Management — prototype

**How might we help municipalities better prevent sewage overflow in high-risk cities?**

A clickable prototype of an AI-supported early-warning tool for sewer overflows, set in Amsterdam. It was made as a concept for the Wilo *Smart Sewer Management* case (AI for Business).

> ⚠️ All data is **simulated**. Locations are approximate; capacities, costs, history and model weights are illustrative. Nothing is connected to real sensors.

## The concept

1. **Sense cheaply.** Many low-power LoRaWAN nodes sit on or near the surface: rain gauges, ultrasonic level sensors in manhole lids, and simple water-quality probes. No one needs to enter the sewer to install them.
2. **Predict.** The model combines the weather forecast with those readings and with similar past events, giving an overflow risk per overflow point hours ahead.
3. **Act early.** It suggests coarse, pre-emptive actions: empty storage tanks, adjust weirs or gates, or run pumping stations ahead of the peak. An operator approves each one.
4. **Verify & refine.** A small number of precise in-sewer sensors check whether each action was needed, and guide the fine-grained professional adjustment.
5. **Learn.** Each verified outcome trains the model. Better predictions mean fewer expensive sensors are needed.

## What's in the prototype

| Page | Shows |
|---|---|
| **Overview** | 24 h rain forecast, city-wide and per-district overflow risk, predicted sewer fill with and without actions, similar past events, current sensor conditions (incl. turbidity / conductivity precursor signals) |
| **Network map** | Overflow points coloured by risk, cheap nodes, verification sensors, and a rain cell you can play through the next 24 h |
| **Actions** | Recommended interventions with timing, risk before/after and storage freed; approve or dismiss |
| **Learning loop** | Warning accuracy over time, what the model weighs, how many expensive sensors are needed, and a verification log |
| **Sensors** | Every sensor with type, latest reading, battery and cost |
| **How it works** | The concept in five steps |

Use the **Scenario** switch at the top (Light showers / Heavy rain / Cloudburst) to see the whole tool respond.

## Run locally

It's a plain static site — no build step.

```bash
# from this folder
python3 -m http.server 8000
# open http://localhost:8000
```

(Opening `index.html` directly also works in most browsers.)

## Publish on GitHub Pages

1. Create a new repository on GitHub (e.g. `smart-sewage-management`).
2. Upload all files in this folder to the repository root (or push them with git):
   ```bash
   git init
   git add .
   git commit -m "Smart Sewage Management prototype"
   git branch -M main
   git remote add origin https://github.com/<your-username>/smart-sewage-management.git
   git push -u origin main
   ```
3. In the repository go to **Settings → Pages**, set **Source** to *Deploy from a branch*, choose `main` and `/ (root)`, and save.
4. After a minute the site is live at `https://<your-username>.github.io/smart-sewage-management/`.

## Files

```
index.html        page structure
styles.css        white / teal styling
data.js           simulated Amsterdam data + the risk model
app.js            rendering and interaction
assets/logo.svg   app icon
vendor/           Leaflet 1.9.4 (map) and Chart.js 4 (charts), bundled so the site works without CDNs
```

Map tiles: © OpenStreetMap contributors, © CARTO.

## Tweaking

- **Scenarios** (rain amounts, soil, sewer fill, water-quality signals): `SCENARIOS` in `data.js`
- **Overflow points and their tanks/pumps/weirs**: `OVERFLOWS` in `data.js`
- **Model weights**: `MODEL` in `data.js`
- **Colours**: CSS variables at the top of `styles.css`
