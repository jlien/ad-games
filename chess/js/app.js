/* Chess app — board UI, game flow, Elo tracking. */
"use strict";

const $ = (id) => document.getElementById(id);
// \uFE0E forces text (non-emoji) presentation so CSS color applies to pawns etc.
const PIECE_GLYPH = { k: "♚\uFE0E", q: "♛\uFE0E", r: "♜\uFE0E", b: "♝\uFE0E", n: "♞\uFE0E", p: "♟\uFE0E" };
const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/* ---------- persistent state ---------- */
const store = {
  get rating() { return +(localStorage.getItem("chess_rating") || 1200); },
  set rating(v) { localStorage.setItem("chess_rating", v); },
  get games() { return JSON.parse(localStorage.getItem("chess_games") || "[]"); },
  set games(v) { localStorage.setItem("chess_games", JSON.stringify(v)); },
  get sound() { return localStorage.getItem("chess_sound") !== "0"; },
  set sound(v) { localStorage.setItem("chess_sound", v ? "1" : "0"); },
  get playerColor() { return localStorage.getItem("chess_color") || "w"; },
  set playerColor(v) { localStorage.setItem("chess_color", v); },
  get aiMode() { return localStorage.getItem("chess_aimode") || "auto"; },
  set aiMode(v) { localStorage.setItem("chess_aimode", v); },
  get fixedElo() { return +(localStorage.getItem("chess_fixedelo") || 1200); },
  set fixedElo(v) { localStorage.setItem("chess_fixedelo", v); },
};

let game = new Chess();
let worker = new Worker("js/engine-worker.js");
let selected = null;      // selected square
let legalTargets = [];    // verbose moves from selected
let lastMoveSquares = []; // [from, to]
let playerColor = store.playerColor;
let thinking = false;
let gameOver = false;
let pendingPromotion = null; // {from, to}
let hintSquares = [];

/* ---------- Elo ---------- */
function expectedScore(a, b) { return 1 / (1 + Math.pow(10, (b - a) / 400)); }

function applyElo(result) {
  // result: 1 player win, 0.5 draw, 0 loss. AI rating depends on mode.
  const aiElo = aiEffectiveElo();
  const K = 32;
  const exp = expectedScore(store.rating, aiElo);
  const delta = Math.round(K * (result - exp));
  store.rating = Math.max(100, store.rating + delta);
  return { delta, aiElo };
}

function aiEffectiveElo() {
  if (store.aiMode === "fixed") return store.fixedElo;
  // auto: plays at exactly the player's current rating
  return store.rating;
}

/* ---------- board rendering ---------- */
function orientationIsFlipped() { return playerColor === "b"; }

function squareName(row, col) {
  // row 0 = top of the rendered board
  const r = orientationIsFlipped() ? row : 7 - row;
  const f = orientationIsFlipped() ? 7 - col : col;
  return "abcdefgh"[f] + (r + 1);
}

function renderBoard() {
  const board = $("board");
  board.innerHTML = "";
  const checkSq = inCheckSquare();

  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const sq = squareName(row, col);
      const div = document.createElement("div");
      const file = sq.charCodeAt(0) - 97;
      const rank = +sq[1];
      div.className = "square " + ((file + rank) % 2 === 0 ? "dark" : "light");
      div.dataset.square = sq;

      if (lastMoveSquares.includes(sq)) div.classList.add("last-move");
      if (selected === sq) div.classList.add("selected");
      if (hintSquares.includes(sq)) div.classList.add("selected");

      const piece = game.get(sq);
      if (piece) {
        const span = document.createElement("span");
        span.className = "piece " + piece.color;
        span.textContent = PIECE_GLYPH[piece.type];
        div.appendChild(span);
      }

      if (checkSq === sq) div.classList.add("in-check");

      // move destination dots
      const target = legalTargets.find(m => m.to === sq);
      if (target) {
        const dot = document.createElement("div");
        dot.className = "move-dot" + (target.captured || target.flags.includes("e") ? " capture" : "");
        div.appendChild(dot);
      }

      // coordinates on edge squares
      const isBottomRow = orientationIsFlipped() ? row === 0 : row === 7;
      const isLeftCol = orientationIsFlipped() ? col === 7 : col === 0;
      if (isBottomRow) {
        const c = document.createElement("span");
        c.className = "coord";
        c.textContent = sq[0];
        div.appendChild(c);
      } else if (isLeftCol) {
        const c = document.createElement("span");
        c.className = "coord";
        c.textContent = sq[1];
        div.appendChild(c);
      }

      div.addEventListener("click", onSquareClick);
      board.appendChild(div);
    }
  }
}

function inCheckSquare() {
  if (!game.in_check()) return null;
  const turn = game.turn();
  for (let r = 1; r <= 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = "abcdefgh"[f] + r;
      const p = game.get(sq);
      if (p && p.type === "k" && p.color === turn) return sq;
    }
  }
  return null;
}

function renderCaptured() {
  const hist = game.history({ verbose: true });
  const takenByWhite = [];
  const takenByBlack = [];
  for (const m of hist) {
    if (!m.captured) continue;
    // m.color is mover; captured piece is opposite color
    if (m.color === "w") takenByWhite.push(m.captured);
    else takenByBlack.push(m.captured);
  }
  const sum = arr => arr.reduce((a, p) => a + PIECE_VALUE[p], 0);

  function rowHTML(pieces, colorOfPieces) {
    // sort by value desc
    const order = { q: 0, r: 1, b: 2, n: 3, p: 4 };
    return pieces.sort((a, b) => order[a] - order[b])
      .map(p => `<span class="piece-inline ${colorOfPieces}">${PIECE_GLYPH[p]}</span>`).join("");
  }

  const topColor = playerColor === "w" ? "b" : "w"; // opponent pieces shown top
  const myCaptures = playerColor === "w" ? takenByWhite : takenByBlack;
  const oppCaptures = playerColor === "w" ? takenByBlack : takenByWhite;
  const mySum = sum(myCaptures), oppSum = sum(oppCaptures);
  let adv = "";
  if (mySum > oppSum) adv = ` +${mySum - oppSum}`;
  else if (oppSum > mySum) adv = ` +${oppSum - mySum}`;

  $("captured-top").innerHTML =
    `<span class="piece-inline ${topColor}">${rowHTML(oppCaptures, topColor)}</span>` +
    (oppSum > mySum ? `<small style="font-size:11px;margin-left:6px">${oppSum - mySum}</small>` : "");
  const bottomColor = playerColor === "w" ? "w" : "b";
  $("captured-bottom").innerHTML =
    `<span class="piece-inline ${bottomColor}">${rowHTML(myCaptures, bottomColor)}</span>` +
    (mySum > oppSum ? `<small style="font-size:11px;margin-left:6px">${mySum - oppSum}</small>` : "");
}

function renderMoveList() {
  const ol = $("move-list");
  const hist = game.history();
  ol.innerHTML = "";
  for (let i = 0; i < hist.length; i += 2) {
    const li = document.createElement("li");
    const n = i / 2 + 1;
    li.innerHTML = `<span class="mvnum">${n}.</span> ${hist[i]} ${hist[i + 1] || ""}`;
    ol.appendChild(li);
  }
  ol.scrollTop = ol.scrollHeight;
}

function renderEval() {
  // simple material-based eval display from the live engine is costly;
  // use material balance as the visible bar (engine cp arrives on AI moves)
  let mat = 0;
  for (let r = 1; r <= 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = game.get("abcdefgh"[f] + r);
      if (p && p.type !== "k") mat += (p.color === "w" ? 1 : -1) * PIECE_VALUE[p.type];
    }
  }
  const pct = Math.max(3, Math.min(97, 50 + mat * 5));
  $("eval-fill").style.height = pct + "%";
  $("eval-label").textContent = (mat > 0 ? "+" : "") + mat;
}

function renderAll() {
  renderBoard();
  renderCaptured();
  renderMoveList();
  renderEval();
  $("player-rating").innerHTML = `You: <b>${store.rating}</b>`;
  const aiElo = aiEffectiveElo();
  $("ai-rating").innerHTML = `AI: <b>${aiElo}</b>`;
  $("ai-mode-label").textContent = store.aiMode === "fixed" ? "fixed" : "auto";
  updateStatus();
}

function updateStatus() {
  const el = $("status");
  if (thinking) {
    el.textContent = "AI is thinking…";
    el.className = "status thinking";
    return;
  }
  el.className = "status";
  if (gameOver && !game.game_over()) {
    el.textContent = "You resigned";
    return;
  }
  if (game.game_over()) {
    el.textContent = gameOverText();
  } else {
    const turn = game.turn() === "w" ? "White" : "Black";
    el.textContent = turn + " to move" + (game.in_check() ? " — check!" : "");
  }
}

function gameOverText() {
  if (game.in_checkmate()) {
    const winner = game.turn() === "w" ? "Black" : "White";
    return `Checkmate — ${winner} wins`;
  }
  if (game.in_stalemate()) return "Draw — stalemate";
  if (game.in_threefold_repetition()) return "Draw — threefold repetition";
  if (game.insufficient_material()) return "Draw — insufficient material";
  if (game.in_draw()) return "Draw — 50-move rule";
  return "Game over";
}

/* ---------- interaction ---------- */
function onSquareClick(e) {
  if (thinking || gameOver) return;
  const sq = e.currentTarget.dataset.square;
  const piece = game.get(sq);

  // promotion pending? ignore board clicks
  if (pendingPromotion) return;

  if (selected) {
    const move = legalTargets.find(m => m.to === sq);
    if (move) {
      if (move.flags.includes("p")) {
        pendingPromotion = { from: selected, to: sq };
        showPromoPicker();
        return;
      }
      makePlayerMove(selected, sq);
      return;
    }
  }

  if (piece && piece.color === game.turn() && piece.color === playerColor) {
    selected = sq;
    legalTargets = game.moves({ square: sq, verbose: true });
  } else {
    selected = null;
    legalTargets = [];
  }
  renderBoard();
}

function showPromoPicker() {
  $("promo-picker").classList.remove("hidden");
}

$("promo-picker").addEventListener("click", (e) => {
  const btn = e.target.closest("button.promo");
  if (!btn || !pendingPromotion) return;
  const piece = btn.dataset.piece;
  const { from, to } = pendingPromotion;
  pendingPromotion = null;
  $("promo-picker").classList.add("hidden");
  makePlayerMove(from, to, piece);
});

function makePlayerMove(from, to, promotion) {
  const mv = game.move({ from, to, promotion: promotion || "q" });
  if (!mv) return;
  selected = null;
  legalTargets = [];
  hintSquares = [];
  lastMoveSquares = [mv.from, mv.to];
  playSound(mv.captured ? "capture" : "move");
  saveGameState();
  renderAll();

  if (checkGameOver()) return;
  if (game.turn() !== playerColor) requestAiMove();
}

/* ---------- AI ---------- */
function requestAiMove(hintOnly = false) {
  if (game.game_over()) return;
  thinking = !hintOnly;
  if (hintOnly) $("btn-hint").disabled = true; else $("btn-hint").disabled = true;
  updateStatus();

  const elo = hintOnly ? Math.max(2000, aiEffectiveElo()) : aiEffectiveElo();
  worker.postMessage({ fen: game.fen(), elo, hint: hintOnly });
  worker.onmessage = (e) => {
    $("btn-hint").disabled = false;
    if (e.data.none) { thinking = false; updateStatus(); return; }
    if (e.data.resign && !e.data.hint) { thinking = false; aiResigns(); return; }
    if (e.data.hint) {
      hintSquares = [e.data.from, e.data.to];
      thinking = false;
      renderBoard();
      updateStatus();
      setTimeout(() => { hintSquares = []; renderBoard(); }, 2500);
      return;
    }
    const mv = game.move({ from: e.data.from, to: e.data.to, promotion: e.data.promotion || "q" });
    thinking = false;
    if (mv) {
      lastMoveSquares = [mv.from, mv.to];
      playSound(mv.captured ? "capture" : "move");
      saveGameState();
      if (typeof e.data.cp === "number") {
        // engine cp is from mover perspective; convert to white-perspective-ish bar
        const whiteCp = mv.color === "w" ? e.data.cp : -e.data.cp;
        const pct = Math.max(3, Math.min(97, 50 + Math.max(-10, Math.min(10, whiteCp / 100)) * 4.7));
        $("eval-fill").style.height = pct + "%";
        $("eval-label").textContent = (whiteCp / 100).toFixed(1);
      }
    }
    renderAll();
    if (!checkGameOver() && game.turn() !== playerColor) {
      // safety: should not happen
      requestAiMove();
    }
  };
}

/* ---------- game over ---------- */
function checkGameOver() {
  if (!game.game_over()) return false;
  gameOver = true;
  saveGameState();

  let result, title;
  if (game.in_checkmate()) {
    const loser = game.turn();
    result = loser === playerColor ? 0 : 1;
    title = loser === playerColor ? "You lost" : "You won!";
  } else {
    result = 0.5;
    title = "Draw";
  }
  const { delta, aiElo } = applyElo(result);
  const games = store.games;
  games.push({ date: new Date().toISOString(), result, playerEloBefore: store.rating - delta, aiElo, moves: game.history().length });
  store.games = games;

  const el = $("rating-delta");
  el.textContent = `${delta >= 0 ? "+" : ""}${delta} Elo → ${store.rating}`;
  el.className = "rating-delta " + (delta >= 0 ? "up" : "down");
  $("modal-title").textContent = title;
  $("modal-text").textContent = gameOverText() + ` · AI was ~${aiElo}`;
  $("modal").classList.remove("hidden");
  renderAll();
  return true;
}

/* ---------- sounds ---------- */
function playSound(kind) {
  if (!store.sound) return;
  const el = kind === "capture" ? $("snd-capture") : $("snd-move");
  el.currentTime = 0;
  el.play().catch(() => {});
}

/* ---------- controls ---------- */
$("btn-new").addEventListener("click", () => newGame());

$("btn-undo").addEventListener("click", () => {
  if (thinking) return;
  // undo AI reply + player move (or one ply if game over vs AI)
  game.undo();
  if (game.turn() !== playerColor) game.undo();
  gameOver = false;
  selected = null; legalTargets = []; lastMoveSquares = []; hintSquares = [];
  saveGameState();
  renderAll();
});

$("btn-hint").addEventListener("click", () => {
  if (thinking || gameOver) return;
  requestAiMove(true);
});

$("btn-resign").addEventListener("click", () => {
  if (gameOver || thinking) return;
  // in-page dialog: window.confirm is a silent no-op in standalone PWAs (iOS)
  $("confirm-modal").classList.remove("hidden");
});

$("confirm-yes").addEventListener("click", () => {
  $("confirm-modal").classList.add("hidden");
  endGameByResignation();
});

$("confirm-no").addEventListener("click", () => {
  $("confirm-modal").classList.add("hidden");
});

function endGameByResignation() {
  gameOver = true;
  saveGameState();
  const result = 0; // resignation is always a loss for the player
  const { delta, aiElo } = applyElo(result);
  const games = store.games;
  games.push({ date: new Date().toISOString(), result, playerEloBefore: store.rating - delta, aiElo, moves: game.history().length, resigned: true });
  store.games = games;

  const el = $("rating-delta");
  el.textContent = `${delta >= 0 ? "+" : ""}${delta} Elo → ${store.rating}`;
  el.className = "rating-delta " + (delta >= 0 ? "up" : "down");
  $("modal-title").textContent = "You resigned";
  $("modal-text").textContent = `You resigned · AI was ~${aiElo}`;
  $("modal").classList.remove("hidden");
  renderAll();
}

function aiResigns() {
  if (gameOver) return;
  gameOver = true;
  saveGameState();
  const result = 1; // AI resignation is a win for the player
  const { delta, aiElo } = applyElo(result);
  const games = store.games;
  games.push({ date: new Date().toISOString(), result, playerEloBefore: store.rating - delta, aiElo, moves: game.history().length, ai_resigned: true });
  store.games = games;

  const el = $("rating-delta");
  el.textContent = `${delta >= 0 ? "+" : ""}${delta} Elo → ${store.rating}`;
  el.className = "rating-delta " + (delta >= 0 ? "up" : "down");
  $("modal-title").textContent = "AI resigned";
  $("modal-text").textContent = `The AI resigned — you win · AI was ~${aiElo}`;
  $("modal").classList.remove("hidden");
  renderAll();
}

$("btn-flip").addEventListener("click", () => {
  playerColor = playerColor === "w" ? "b" : "w";
  store.playerColor = playerColor;
  $("play-black").checked = playerColor === "b";
  newGame();
});

$("btn-copy-pgn").addEventListener("click", () => {
  navigator.clipboard.writeText(game.pgn()).then(() => {
    $("btn-copy-pgn").textContent = "Copied!";
    setTimeout(() => $("btn-copy-pgn").textContent = "Copy PGN", 1200);
  });
});

$("ai-mode").addEventListener("change", (e) => {
  store.aiMode = e.target.value;
  $("fixed-elo-row").style.display = e.target.value === "fixed" ? "" : "none";
  renderAll();
});

$("elo-slider").addEventListener("input", (e) => {
  store.fixedElo = +e.target.value;
  $("elo-value").textContent = e.target.value;
  renderAll();
});

$("play-black").addEventListener("change", (e) => {
  playerColor = e.target.checked ? "b" : "w";
  store.playerColor = playerColor;
  newGame();
});

$("sound").addEventListener("change", (e) => { store.sound = e.target.checked; });

$("modal-close").addEventListener("click", () => {
  $("modal").classList.add("hidden");
});

/* ---------- game persistence (survives refresh) ---------- */
function saveGameState() {
  try {
    localStorage.setItem("chess_game", JSON.stringify({
      pgn: game.pgn(),
      playerColor,
      over: gameOver,
    }));
  } catch (e) { /* storage full or unavailable: ignore */ }
}

function loadGameState() {
  try {
    const raw = localStorage.getItem("chess_game");
    if (!raw) return false;
    const s = JSON.parse(raw);
    if (!s.pgn) return false;
    const g = new Chess();
    if (!g.load_pgn(s.pgn)) return false;
    game = g;
    playerColor = s.playerColor === "b" ? "b" : "w";
    gameOver = !!s.over;
    return true;
  } catch (e) {
    return false;
  }
}

/* ---------- init ---------- */
// manual rating entry: Save button, Enter key, and live-on-blur
function saveRating() {
  const el = $("rating-input");
  const v = Math.max(100, Math.min(2600, Math.round(+el.value) || 1200));
  store.rating = v;
  el.value = v;
  const btn = $("rating-save");
  btn.textContent = "Saved ✓";
  setTimeout(() => { btn.textContent = "Save"; }, 1200);
  // update indicators and start a fresh game at the new Elo
  renderAll();
  newGame();
}
$("rating-input").value = store.rating;
$("rating-save").addEventListener("click", saveRating);
$("rating-input").addEventListener("change", saveRating);
$("rating-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); saveRating(); e.target.blur(); }
});

function newGame() {
  game = new Chess();
  gameOver = false;
  selected = null; legalTargets = []; lastMoveSquares = []; hintSquares = [];
  pendingPromotion = null;
  $("modal").classList.add("hidden");
  saveGameState();
  renderAll();
  if (game.turn() !== playerColor && !game.game_over()) requestAiMove();
}

// restore UI state
$("play-black").checked = store.playerColor === "b";
$("sound").checked = store.sound;
$("ai-mode").value = store.aiMode;
if (store.aiMode === "fixed") $("fixed-elo-row").style.display = "";
$("elo-slider").value = store.fixedElo;
$("elo-value").textContent = store.fixedElo;

// restore an in-progress game if one exists (survives refresh)
if (!loadGameState()) {
  newGame();
} else {
  gameOver = gameOver || game.game_over();
  selected = null; legalTargets = []; lastMoveSquares = []; hintSquares = [];
  renderAll();
  if (!gameOver && game.turn() !== playerColor) requestAiMove(); // AI was mid-move
}
