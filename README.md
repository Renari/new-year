# Midnight 2027

[Open the map on GitHub Pages](https://renari.github.io/new-year/)

The gold line moves west as midnight reaches each longitude. Land darkens at local midnight according to time zone boundaries. The lights are illustrative.

The 25-hour sweep runs from December 31, 2026 at 10:00 UTC through January 1, 2027 at 11:00 UTC. After the last crossing, press **Play** to replay the sweep or drag the timeline to any point.

## Run and edit

Open [docs/index.html](docs/index.html) in a browser. The page includes the map, time zone data, flags, styles and scripts, so it also works offline.

- `src/layout.html` contains the markup and styles.
- `src/app.js` renders the map and handles playback, tickers and display settings.
- `src/data.js` contains the 37 crossing times, projected map paths and embedded flags.

Rebuild with Python 3 using only the standard library.

```sh
python3 build.py
```

Commit the source edits and regenerated `docs/index.html` together. GitHub Pages publishes the `docs/` directory from `main` on push.

## Data and credits

Country outlines come from [Natural Earth](https://www.naturalearthdata.com/). Simplified land time zone boundaries come from [Time Zone Boundary Builder](https://github.com/evansiroky/timezone-boundary-builder), derived from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived time zone data in [src/data.js](src/data.js) is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Flags are from [Noto Emoji](https://github.com/googlefonts/noto-emoji).
