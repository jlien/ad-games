# Chess — self-hosted chess app with Elo-matched AI

Static web app (no backend) served on the Mac mini tailnet.

## Run

```
~/Eng/chess/start.sh >> ~/Eng/chess/server.log 2>&1 &
```

- URL: https://jimmys-mac-mini-1.tail00e0af.ts.net:8448 (Tailscale Serve HTTPS — required
  for offline/PWA; service workers need a secure context, plain-HTTP IP won't register them)
- Plain HTTP: http://100.76.249.112:3420
- Tailscale Serve uses its own listener port (8448) — do NOT replace the `/` route on the
  shared 443 listener (`tailscale serve --bg --https=8448 http://127.0.0.1:3420`)

## Features

- Full chess rules via vendored chess.js 0.10.3 (castling, en passant, promotion, draw detection)
- AI in a Web Worker (negamax + alpha-beta + quiescence, PSTs) — never blocks the UI
- **Elo system**: your rating is stored in localStorage; in "auto" mode the AI plays at
  ~your level (slightly compressed so it stays beatable), and standard Elo +/- updates
  after each game (K=32). "Fixed" mode pins the AI to a chosen 400–2600.
- Move list, captured pieces + material advantage, eval bar, last-move and check highlights
- Hint button (strong engine suggestion, ~2.5s highlight), Undo, Flip board, play as black
- Sound effects (move/capture), PGN copy

## Layout

- `index.html`, `css/style.css`, `js/app.js` — UI
- `js/engine-worker.js` — AI worker (Elo calibration: depth 1–3, blunder rate, softmax temp)
- `vendor/chess.js` — rules library
- `tests/engine_test.js` — headless engine smoke test (`node tests/engine_test.js`)

## Known trade-offs

- Engine max depth 3: chess.js is slow, depth 4 took 100s+/move. Top Elo comes from
  quiescence search + low temperature instead of deeper search.
- Rating lives in localStorage per device/browser (no accounts).
