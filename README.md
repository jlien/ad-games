# Ad Games

A collection of original, playable browser & mobile PWA games, hosted on GitHub Pages.

**Play:** https://jlien.github.io/ad-games/

| Game | Link | About |
| --- | --- | --- |
| Chess | https://jlien.github.io/ad-games/chess/ | Classic chess against an Elo-matched AI |
| Tidebloom | https://jlien.github.io/ad-games/tidebloom/ | Crowd-multiplier through a moonlit water garden — 12 levels + Endless |
| Muster Lane | https://jlien.github.io/ad-games/musterlane/ | Squad lane shooter — 25 stages + Endless |
| Sudoku | https://jlien.github.io/ad-games/sudoku/ | Unique-solution 9×9 puzzles with long-press / double-tap note mode |
| Lexi | https://jlien.github.io/ad-games/lexi/ | 5-letter word puzzle with Daily and Unlimited modes, fully offline |
| Revline | https://jlien.github.io/ad-games/revline/ | Slingshot launch, 3D hills and ramp jumps, rockets, garage upgrades, offline PWA |
| Vials | https://jlien.github.io/ad-games/vials/ | Original potion-sort puzzle — 60 levels, Daily, and Endless |

All games are purely static client-side PWAs with offline support. Open a game once while online, then it boots and plays in airplane mode. Each game's service worker only manages caches with its own prefix (`chess-`, `tidebloom-`, `muster-lane-`, `sudoku-`, `lexi-`, `revline-`, `vials-`). The collection landing page uses `ad-games-root-` so the games can share the jlien.github.io origin safely.

Game service workers are registered under each game's folder (`/ad-games/chess/`, and so on). Browsers give the longest matching scope control, so those workers take precedence over the root collection worker at `/ad-games/`.
