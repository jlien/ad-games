/* Chess AI worker — negamax + alpha-beta + quiescence, Elo-calibrated.
 * Receives: { fen, elo, hint }  Responds: { from, to, promotion, cp, ms, nodes, blunder, hint }
 */
importScripts('../vendor/chess.js');

const PIECE_CP = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Piece-square tables, white's perspective, index 0 = a8 ... 63 = h1
const PST = {
  p: [
     0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 25, 25, 10,  5,  5,
     0,  0,  0, 20, 20,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-20,-20, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0],
  n: [
   -50,-40,-30,-30,-30,-30,-40,-50,
   -40,-20,  0,  0,  0,  0,-20,-40,
   -30,  0, 10, 15, 15, 10,  0,-30,
   -30,  5, 15, 20, 20, 15,  5,-30,
   -30,  0, 15, 20, 20, 15,  0,-30,
   -30,  5, 10, 15, 15, 10,  5,-30,
   -40,-20,  0,  5,  5,  0,-20,-40,
   -50,-40,-30,-30,-30,-30,-40,-50],
  b: [
   -20,-10,-10,-10,-10,-10,-10,-20,
   -10,  0,  0,  0,  0,  0,  0,-10,
   -10,  0,  5, 10, 10,  5,  0,-10,
   -10,  5,  5, 10, 10,  5,  5,-10,
   -10,  0, 10, 10, 10, 10,  0,-10,
   -10, 10, 10, 10, 10, 10, 10,-10,
   -10,  5,  0,  0,  0,  0,  5,-10,
   -20,-10,-10,-10,-10,-10,-10,-20],
  r: [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0],
  q: [
   -20,-10,-10, -5, -5,-10,-10,-20,
   -10,  0,  0,  0,  0,  0,  0,-10,
   -10,  0,  5,  5,  5,  5,  0,-10,
    -5,  0,  5,  5,  5,  5,  0, -5,
     0,  0,  5,  5,  5,  5,  0, -5,
   -10,  5,  5,  5,  5,  5,  0,-10,
   -10,  0,  5,  0,  0,  0,  0,-10,
   -20,-10,-10, -5, -5,-10,-10,-20],
  k: [
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -20,-30,-30,-40,-40,-30,-30,-20,
   -10,-20,-20,-20,-20,-20,-20,-10,
    20, 20,  0,  0,  0,  0, 20, 20,
    20, 30, 10,  0,  0, 10, 30, 20]
};

function mirror(sq) {
  // index 0 = a8; flip vertically for black
  return (7 - Math.floor(sq / 8)) * 8 + (sq % 8);
}

/* Static eval in centipawns, positive = white better.
 * board() is one call returning the full 8x8 — vastly cheaper than 64 get()s. */
function evaluate(game) {
  const board = game.board();
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece) continue;
      const sqIdx = r * 8 + f;
      const val = PIECE_CP[piece.type] + PST[piece.type][piece.color === "w" ? sqIdx : mirror(sqIdx)];
      score += piece.color === "w" ? val : -val;
    }
  }
  return score;
}

const MATE = 100000;

/* Move-list cache keyed by FEN. chess.js moves({verbose:true}) builds SAN for
 * every move — the dominant per-node cost. Iterative deepening revisits the
 * same nodes each pass, so this pays for itself many times over. */
let moveCache = new Map();
function genMoves(game) {
  const key = game.fen();
  let mv = moveCache.get(key);
  if (mv === undefined) {
    mv = game.moves({ verbose: true });
    if (moveCache.size > 200000) moveCache.clear();
    moveCache.set(key, mv);
  }
  return mv;
}

/* ---- time control: search aborts via exception when budget is exhausted ---- */
let searchDeadline = 0;
class SearchAbort extends Error {}
function checkTime() {
  if ((nodes & 255) === 0 && Date.now() > searchDeadline) throw new SearchAbort();
}

/* Negamax: score from the perspective of the side to move. */
let nodes = 0;

const MAX_QDEPTH = 2;

function quiescence(game, alpha, beta, qdepth) {
  nodes++;
  checkTime();
  const sign = game.turn() === 'w' ? 1 : -1;
  const stand = sign * evaluate(game);
  if (qdepth <= 0) return stand;
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  const caps = genMoves(game).filter(m => m.captured);
  caps.sort((a, b) => PIECE_CP[b.captured] - PIECE_CP[a.captured]);
  for (const m of caps) {
    // delta pruning: even winning this capture can't reach alpha — skip
    if (stand + PIECE_CP[m.captured] + 200 < alpha) continue;
    game.move({ from: m.from, to: m.to, promotion: m.promotion });
    const score = -quiescence(game, -beta, -alpha, qdepth - 1);
    game.undo();
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function staticEvalForMover(game) {
  const sign = game.turn() === 'w' ? 1 : -1;
  return sign * evaluate(game);
}

function negamax(game, depth, alpha, beta, useQuiesce) {
  nodes++;
  checkTime();
  // Generate legal moves once per node. Empty move list covers both checkmate
  // and stalemate; 50-move/threefold draws are skipped inside the tree (they
  // are expensive in chess.js and rarely matter at these depths).
  const moves = genMoves(game);
  if (moves.length === 0) return game.in_check() ? -MATE + (100 - depth) : 0;
  if (depth === 0) {
    // moves were already generated; eval directly instead of re-deriving
    const sign = game.turn() === "w" ? 1 : -1;
    return useQuiesce ? quiescence(game, alpha, beta, MAX_QDEPTH) : sign * evaluate(game);
  }
  // cheap ordering: captures (MVV-ish) before quiets, no comparator sort
  const caps = [], quiets = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m.captured || m.promotion) caps.push(m); else quiets.push(m);
  }
  const ordered = caps.length ? caps.concat(quiets) : quiets;
  let best = -Infinity;
  for (let i = 0; i < ordered.length; i++) {
    const m = ordered[i];
    // object move avoids the SAN parse; chess.js matches on from/to/promotion
    game.move({ from: m.from, to: m.to, promotion: m.promotion });
    const score = -negamax(game, depth - 1, -beta, -alpha, useQuiesce);
    game.undo();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

/* ---- Elo-calibrated move selection ---- */
/* depth: max search depth (iterative deepening stops earlier on time budget)
 * budgetMs: wall-clock time cap for the root search */
function eloProfile(elo) {
  const e = Math.max(400, Math.min(2600, elo));
  /* resignP: resign when win probability (logistic of best cp) drops below this.
   * Stronger AI judges positions better and resigns earlier; <1600 never resigns.
   * Depth targets above: iterative deepening + hard budget cap (see below). */
  /* Speeds measured on this Mac (depth_bench.js): d2+quiesce ~5-100ms,
   * d3+quiesce 50ms-1.9s. Phones run 4-5x slower; SearchAbort falls back to
   * the last completed depth, so an over-ambitious depth degrades to d2+q
   * instead of blowing the budget. quiesce stays ON at every tier — hanging
   * a piece to a simple capture was the "too fast and dumb" bug. */
  if (e < 600)  return { depth: 2, budgetMs: 100,  temp: 400, blunder: 0.45, quiesce: true,  resignP: 0 };
  if (e < 800)  return { depth: 2, budgetMs: 100,  temp: 300, blunder: 0.30, quiesce: true,  resignP: 0 };
  if (e < 1000) return { depth: 2, budgetMs: 120,  temp: 250, blunder: 0.15, quiesce: true,  resignP: 0 };
  if (e < 1200) return { depth: 2, budgetMs: 150,  temp: 180, blunder: 0.07, quiesce: true,  resignP: 0 };
  if (e < 1400) return { depth: 2, budgetMs: 150,  temp: 120, blunder: 0.03, quiesce: true,  resignP: 0 };
  if (e < 1600) return { depth: 2, budgetMs: 200,  temp: 90,  blunder: 0.0,  quiesce: true,  resignP: 0 };
  if (e < 1800) return { depth: 3, budgetMs: 600,  temp: 55,  blunder: 0.0,  quiesce: true,  resignP: 0.10 };
  if (e < 2000) return { depth: 3, budgetMs: 900,  temp: 30,  blunder: 0.0,  quiesce: true,  resignP: 0.08 };
  if (e < 2200) return { depth: 3, budgetMs: 1200, temp: 15,  blunder: 0.0,  quiesce: true,  resignP: 0.05 };
  return           { depth: 3, budgetMs: 1500, temp: 0,   blunder: 0.0,  quiesce: true,  resignP: 0.03 };
}

function softmaxPick(scored, temp) {
  if (temp <= 0 || scored.length === 1) {
    let best = scored[0];
    for (const s of scored) if (s.cp > best.cp) best = s;
    return best;
  }
  const maxCp = Math.max(...scored.map(s => s.cp));
  const weights = scored.map(s => Math.exp((s.cp - maxCp) / temp));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < scored.length; i++) {
    r -= weights[i];
    if (r <= 0) return scored[i];
  }
  return scored[scored.length - 1];
}

function pickMove(fen, elo, hintOnly) {
  let game = new Chess(fen);
  if (game.game_over()) return null;
  const prof = eloProfile(elo);
  nodes = 0;
  moveCache = new Map(); // fresh per move: keeps memory bounded, reuse within search

  // deliberate weak move sometimes at low Elo
  if (prof.blunder > 0 && Math.random() < prof.blunder) {
    const moves = game.moves({ verbose: true });
    if (Math.random() < 0.6) {
      const m = moves[Math.floor(Math.random() * moves.length)];
      return { from: m.from, to: m.to, promotion: m.promotion, cp: null, nodes, ms: 0, blunder: 'random' };
    }
    // score depth-1, pick one of the worst half
    const scored = moves.map(m => {
      game.move(m.san);
      const cp = -staticEvalForMover(game); // from original mover's perspective
      game.undo();
      return { move: m, cp };
    });
    scored.sort((a, b) => a.cp - b.cp);
    const pool = scored.slice(0, Math.max(1, Math.floor(scored.length / 2)));
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return { from: pick.move.from, to: pick.move.to, promotion: pick.move.promotion, cp: pick.cp, nodes, ms: 0, blunder: 'weak' };
  }

  const moves = game.moves({ verbose: true });
  moves.sort((a, b) => {
    const sa = (a.captured ? 10 * PIECE_CP[a.captured] - PIECE_CP[a.piece] : 0) + (a.promotion ? 900 : 0);
    const sb = (b.captured ? 10 * PIECE_CP[b.captured] - PIECE_CP[b.piece] : 0) + (b.promotion ? 900 : 0);
    return sb - sa;
  });

  // Iterative deepening with a wall-clock budget: score all moves at depth 1,
  // then deepen. If the budget runs out mid-depth, keep the last complete depth's
  // scores. This bounds AI move time while letting easy positions finish early.
  const deadline = Date.now() + prof.budgetMs;
  searchDeadline = deadline;
  let bestScored = null;
  try {
    for (let d = 1; d <= prof.depth; d++) {
      const scored = [];
      for (const m of moves) {
        game.move(m.san);
        const cp = -negamax(game, d - 1, -Infinity, Infinity, prof.quiesce);
        game.undo();
        scored.push({ move: m, cp });
      }
      scored.sort((a, b) => b.cp - a.cp);
      bestScored = scored;
      if (Date.now() > deadline) break;
    }
  } catch (err) {
    if (!(err instanceof SearchAbort)) throw err;
    // budget exhausted mid-depth: fall back to the last completed depth.
    // The aborted search may have left moves on the stack — rebuild from fen.
    game = new Chess(fen);
    if (!bestScored) {
      // not even depth 1 finished (should be rare) — do a tiny 1-ply eval
      bestScored = moves.map(m => {
        game.move(m.san);
        const cp = -staticEvalForMover(game);
        game.undo();
        return { move: m, cp };
      });
    }
  }
  // AI resignation: if even the best move leaves win probability below the
  // Elo-tier threshold, resign. Skipped for hints, low Elo, and early moves.
  if (!hintOnly && prof.resignP > 0) {
    const fullmove = parseInt((fen.split(" ")[5] || "1"), 10) || 1;
    if (fullmove >= 6) {
      const bestCp = bestScored[0].cp;
      // logistic win probability from the mover's perspective (cp → winning chance)
      const winProb = 1 / (1 + Math.pow(10, -bestCp / 400));
      if (winProb < prof.resignP) {
        return { resign: true, cp: bestCp, nodes, blunder: false };
      }
    }
  }

  const pick = softmaxPick(bestScored, prof.temp);
  return { from: pick.move.from, to: pick.move.to, promotion: pick.move.promotion, cp: pick.cp, nodes, blunder: false };
}

onmessage = function (e) {
  const { fen, elo, hint } = e.data;
  const t0 = Date.now();
  const res = pickMove(fen, elo, !!hint);
  if (res) postMessage({ ...res, ms: Date.now() - t0, hint: !!hint });
  else postMessage({ none: true, hint: !!hint });
};
