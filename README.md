# Smart Sewage Management — prototype

**How might we help municipalities better prevent sewage overflow in high-risk cities?**

A one-page prototype set in Amsterdam, made for the Wilo *Smart Sewer Management* case (AI for Business). All data is simulated, and the sewer network is a simplified schematic.

**The idea:**
- Cheap sensors and the weather forecast predict where overflows are likely.
- The system acts on its own overnight: it empties tanks, runs pumps at full capacity, and closes gates or raises weirs.
- A few precise in-sewer sensors then check whether each action was needed.
- When the office opens at 08:30, operators keep or overturn each action.

## Use

Press play (or the space bar) to run the night from 21:00 to 09:00, or drag the timeline. You can switch the scenario at the top left, click any point on the map for details, and toggle light/dark mode at the top right.

## Run locally

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

## Publish on GitHub Pages

1. Create a new repository and upload all files in this folder to its root (or `git init`, commit and push).
2. Go to **Settings → Pages**, choose *Deploy from a branch*, pick `main` and `/ (root)`, then save.
3. The site goes live at `https://<your-username>.github.io/<repo-name>/`.

## Notes

- The map uses [OpenFreeMap](https://openfreemap.org) (OpenStreetMap data), which is free and needs no API key. It's drawn with [MapLibre GL JS](https://maplibre.org), bundled in `vendor/`.
- To change the story, edit `SCENARIOS` and `OVERFLOWS` in `data.js`. Each point's `noise` value decides whether it comes out confirmed, not needed or missed.
