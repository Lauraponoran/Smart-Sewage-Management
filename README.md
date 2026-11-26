# Smart Sewage Management — prototype

**How might we help municipalities better prevent sewage overflow in high-risk cities?**

A one-page prototype set in Amsterdam, made for the Wilo *Smart Sewer Management* case (AI for Business). All data is simulated, and the sewer network is a simplified schematic.

**The idea:**
- Cheap above-ground sensors (rain, humidity, soil moisture, canal level) and the weather forecast feed a decision tree that predicts flood probability.
- The system acts on its own: it closes floodgates, raises weirs, empties tanks and runs pumps at higher capacity.
- A few precise in-sewer sensors check whether each action was needed.
- An operator can undo, adjust or keep every action.

## Use

- **Top left:** turn layers on and off (pipes, sensors, controls, past-floods heatmap), pick a weather scenario, then press play or drag the time slider.
- **Top right:** each automatic action, with the inputs it was based on, the decision-tree path and the flood probability, plus Undo / Adjust / Keep.
- **Bottom left:** what each icon means.

## Pipe styles

There are five pipe styles. Add one to the URL to switch:

`?pipes=metal` (default) · `?pipes=cartoon` · `?pipes=flow` · `?pipes=concrete` · `?pipes=steel`

To change the default, set `DEFAULT_PIPES` in `app.js`.

## Run locally

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

## Publish on GitHub Pages

1. Create a new repository and upload all files in this folder to its root.
2. Go to **Settings → Pages**, choose *Deploy from a branch*, pick `main` and `/ (root)`, then save.
3. The site goes live at `https://<your-username>.github.io/<repo-name>/`.

## Files

```
index.html      layout
styles.css      styling
app.js          map, pipes, sensors, simulator, decisions
data.js         scenarios, network, sensors, flood history, decision tree
icons.js        icon set (also as separate SVGs in assets/icons/)
vendor/         MapLibre GL JS (map)
```

The map uses [OpenFreeMap](https://openfreemap.org) (OpenStreetMap data), which is free and needs no API key.
