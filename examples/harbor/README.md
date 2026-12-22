# Harbor, the example film

Harbor is an invented app: 48 ships, one storm. The routes are really computed in the page (A* over a grid, storm water
costs time), so the film shows a program at work, not a mock-up. The sea, the ports and the ships are made up.

- `site/index.html` is the app. Open it in a browser and type "Reroute everything that is late".
- `demo-video/record.mjs` drives it with real clicks, `film.mjs` is the cut, `script.json` the voice.

The commands are in the [main README](../../README.md#example). `film.mjs` rewrites most of `timeline.json`, so leave that file
out of your commits.
