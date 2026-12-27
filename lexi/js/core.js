/* Lexi core: evaluation, hard mode, daily seeding, stats, sharing, hints. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.LexiCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const WORD_LEN = 5;
  const MAX_GUESSES = 6;
  const EPOCH = "2026-01-01";
  const EXACT = "exact";
  const PRESENT = "present";
  const ABSENT = "absent";
  const RANK = { exact: 3, present: 2, absent: 1 };

  function normalize(word) {
    return String(word || "").trim().toUpperCase();
  }

  function isFiveLetters(word) {
    return /^[A-Z]{5}$/.test(normalize(word));
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function localDateKey(date) {
    const d = date instanceof Date ? date : new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function parseDateKey(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    if (!m) return null;
    return { y: +m[1], mo: +m[2], d: +m[3] };
  }

  function utcDayNumber(key) {
    const p = parseDateKey(key);
    if (!p) return NaN;
    return Math.round(Date.UTC(p.y, p.mo - 1, p.d) / 86400000);
  }

  function daysBetween(fromKey, toKey) {
    return utcDayNumber(toKey) - utcDayNumber(fromKey);
  }

  function addDays(key, delta) {
    const n = utcDayNumber(key) + delta;
    const dt = new Date(n * 86400000);
    return dt.getUTCFullYear() + "-" + pad2(dt.getUTCMonth() + 1) + "-" + pad2(dt.getUTCDate());
  }

  function dailyNumber(dateKey) {
    const days = daysBetween(EPOCH, dateKey || localDateKey());
    return days + 1;
  }

  function dailyWord(dateKey, answers) {
    if (!answers || !answers.length) throw new Error("missing answers");
    const n = dailyNumber(dateKey);
    const idx = ((n - 1) % answers.length + answers.length) % answers.length;
    return answers[idx];
  }

  function msUntilNextLocalMidnight(now) {
    const d = now instanceof Date ? new Date(now.getTime()) : new Date();
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
    return Math.max(0, next.getTime() - d.getTime());
  }

  function formatCountdown(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return pad2(h) + ":" + pad2(m) + ":" + pad2(s);
  }

  /* Mark greens first, then yellows only up to remaining unmatched target letters. */
  function evaluate(guess, answer) {
    const g = normalize(guess);
    const a = normalize(answer);
    if (g.length !== WORD_LEN || a.length !== WORD_LEN) {
      throw new Error("evaluate expects 5-letter words");
    }
    const result = new Array(WORD_LEN).fill(ABSENT);
    const remaining = Object.create(null);
    for (let i = 0; i < WORD_LEN; i++) {
      if (g[i] === a[i]) {
        result[i] = EXACT;
      } else {
        remaining[a[i]] = (remaining[a[i]] || 0) + 1;
      }
    }
    for (let i = 0; i < WORD_LEN; i++) {
      if (result[i] === EXACT) continue;
      const ch = g[i];
      if (remaining[ch] > 0) {
        result[i] = PRESENT;
        remaining[ch]--;
      }
    }
    return result;
  }

  function isWin(marks) {
    return Array.isArray(marks) && marks.length === WORD_LEN && marks.every((m) => m === EXACT);
  }

  function letterCounts(word, marks, kinds) {
    const counts = Object.create(null);
    const w = normalize(word);
    for (let i = 0; i < w.length; i++) {
      if (!kinds || kinds.indexOf(marks[i]) !== -1) {
        counts[w[i]] = (counts[w[i]] || 0) + 1;
      }
    }
    return counts;
  }

  function hardModeError(guess, history, hints) {
    const g = normalize(guess);
    const hintList = Array.isArray(hints) ? hints : [];
    if ((!history || !history.length) && !hintList.length) return null;
    const requiredPos = new Array(WORD_LEN).fill(null);
    const minCount = Object.create(null);

    if (history) {
      for (let h = 0; h < history.length; h++) {
        const row = history[h];
        const word = normalize(row.guess);
        const marks = row.marks;
        for (let i = 0; i < WORD_LEN; i++) {
          if (marks[i] === EXACT) requiredPos[i] = word[i];
        }
        const revealed = letterCounts(word, marks, [EXACT, PRESENT]);
        Object.keys(revealed).forEach(function (ch) {
          minCount[ch] = Math.max(minCount[ch] || 0, revealed[ch]);
        });
      }
    }

    for (let i = 0; i < hintList.length; i++) {
      const hint = hintList[i];
      const pos = hint && hint.pos;
      const letter = normalize(hint && hint.letter);
      if (pos == null || pos < 0 || pos >= WORD_LEN || !/^[A-Z]$/.test(letter)) continue;
      requiredPos[pos] = letter;
      minCount[letter] = Math.max(minCount[letter] || 0, 1);
    }

    for (let i = 0; i < WORD_LEN; i++) {
      if (requiredPos[i] && g[i] !== requiredPos[i]) {
        return ordinal(i + 1) + " letter must be " + requiredPos[i];
      }
    }
    const guessCount = letterCounts(g);
    const letters = Object.keys(minCount);
    for (let i = 0; i < letters.length; i++) {
      const ch = letters[i];
      if ((guessCount[ch] || 0) < minCount[ch]) {
        return minCount[ch] > 1
          ? "Guess must contain " + minCount[ch] + " " + ch + "'s"
          : "Guess must contain " + ch;
      }
    }
    return null;
  }

  function ordinal(n) {
    if (n === 1) return "1st";
    if (n === 2) return "2nd";
    if (n === 3) return "3rd";
    return n + "th";
  }

  function keyboardMarks(history, hints) {
    const keys = Object.create(null);
    if (history) {
      for (let h = 0; h < history.length; h++) {
        const word = normalize(history[h].guess);
        const marks = history[h].marks;
        for (let i = 0; i < WORD_LEN; i++) {
          const ch = word[i];
          const next = marks[i];
          const prev = keys[ch];
          if (!prev || RANK[next] > RANK[prev]) keys[ch] = next;
        }
      }
    }
    const hintList = Array.isArray(hints) ? hints : [];
    for (let i = 0; i < hintList.length; i++) {
      const letter = normalize(hintList[i] && hintList[i].letter);
      if (/^[A-Z]$/.test(letter)) keys[letter] = EXACT;
    }
    return keys;
  }

  function cloneHints(hints) {
    if (!Array.isArray(hints)) return [];
    const out = [];
    const seen = Object.create(null);
    for (let i = 0; i < hints.length; i++) {
      const pos = hints[i] && hints[i].pos;
      const letter = normalize(hints[i] && hints[i].letter);
      if (pos == null || pos < 0 || pos >= WORD_LEN || !/^[A-Z]$/.test(letter)) continue;
      if (seen[pos]) continue;
      seen[pos] = true;
      out.push({ pos: pos | 0, letter: letter });
    }
    return out;
  }

  function greenPositions(history) {
    const known = new Array(WORD_LEN).fill(false);
    if (!history) return known;
    for (let h = 0; h < history.length; h++) {
      const marks = history[h] && history[h].marks;
      if (!marks) continue;
      for (let i = 0; i < WORD_LEN; i++) {
        if (marks[i] === EXACT) known[i] = true;
      }
    }
    return known;
  }

  function unrevealedPositions(game) {
    const known = greenPositions(game && game.history);
    const hints = cloneHints(game && game.hints);
    for (let i = 0; i < hints.length; i++) known[hints[i].pos] = true;
    const open = [];
    for (let i = 0; i < WORD_LEN; i++) if (!known[i]) open.push(i);
    return open;
  }

  function hintAt(game, pos) {
    const hints = cloneHints(game && game.hints);
    for (let i = 0; i < hints.length; i++) {
      if (hints[i].pos === pos) return hints[i];
    }
    return null;
  }

  function applyHint(game, rng) {
    if (!game || game.status !== "playing") {
      return { ok: false, reason: "done", game: game };
    }
    const open = unrevealedPositions(game);
    if (!open.length) {
      return { ok: false, reason: "complete", game: game };
    }
    if ((game.hintsRemaining || 0) <= 0) {
      return { ok: false, reason: "locked", game: game };
    }
    const rand = typeof rng === "function" ? rng : Math.random;
    const pos = open[Math.min(open.length - 1, Math.floor(rand() * open.length))];
    const letter = normalize(game.answer)[pos];
    if (!game.hints) game.hints = [];
    game.hints.push({ pos: pos, letter: letter });
    game.hintsRemaining = Math.max(0, (game.hintsRemaining || 0) - 1);
    game.message = "";
    return { ok: true, reason: "hint", pos: pos, letter: letter, game: game };
  }

  function emptyBucket() {
    return {
      played: 0,
      wins: 0,
      currentStreak: 0,
      maxStreak: 0,
      dist: [0, 0, 0, 0, 0, 0],
      lastDate: null,
      lastWinDate: null,
    };
  }

  function emptyStats() {
    return { daily: emptyBucket(), unlimited: emptyBucket() };
  }

  function cloneStats(stats) {
    const src = stats || emptyStats();
    function copy(b) {
      const base = emptyBucket();
      if (!b) return base;
      return {
        played: b.played | 0,
        wins: b.wins | 0,
        currentStreak: b.currentStreak | 0,
        maxStreak: b.maxStreak | 0,
        dist: [0, 1, 2, 3, 4, 5].map(function (i) { return (b.dist && b.dist[i]) | 0; }),
        lastDate: b.lastDate || null,
        lastWinDate: b.lastWinDate || null,
      };
    }
    return { daily: copy(src.daily), unlimited: copy(src.unlimited) };
  }

  function winPercent(bucket) {
    if (!bucket || !bucket.played) return 0;
    return Math.round((100 * bucket.wins) / bucket.played);
  }

  function refreshDailyStreak(stats, todayKey) {
    const next = cloneStats(stats);
    const today = todayKey || localDateKey();
    const lastWin = next.daily.lastWinDate;
    if (!lastWin) {
      next.daily.currentStreak = 0;
      return next;
    }
    const gap = daysBetween(lastWin, today);
    if (gap > 1) next.daily.currentStreak = 0;
    return next;
  }

  function recordResult(stats, result) {
    const next = cloneStats(stats);
    const mode = result.mode === "daily" ? "daily" : "unlimited";
    const bucket = next[mode];
    const today = result.dateKey || localDateKey();

    if (mode === "daily" && bucket.lastDate === today) return next;

    bucket.played += 1;
    if (result.won) {
      const n = Math.max(1, Math.min(MAX_GUESSES, result.guesses | 0));
      bucket.wins += 1;
      bucket.dist[n - 1] += 1;
      if (mode === "daily") {
        if (bucket.lastWinDate && daysBetween(bucket.lastWinDate, today) === 1) {
          bucket.currentStreak += 1;
        } else {
          bucket.currentStreak = 1;
        }
        bucket.lastWinDate = today;
      } else {
        bucket.currentStreak += 1;
      }
      if (bucket.currentStreak > bucket.maxStreak) bucket.maxStreak = bucket.currentStreak;
    } else {
      bucket.currentStreak = 0;
    }
    bucket.lastDate = today;
    return next;
  }

  function shareSquares(marks, highContrast) {
    const exact = highContrast ? "🟧" : "🟩";
    const present = highContrast ? "🟦" : "🟨";
    return marks.map(function (m) {
      if (m === EXACT) return exact;
      if (m === PRESENT) return present;
      return "⬛";
    }).join("");
  }

  function shareText(opts) {
    const mode = opts.mode === "daily" ? "daily" : "unlimited";
    const score = opts.won ? String(opts.history.length) : "X";
    const title = mode === "daily"
      ? "Lexi #" + opts.number + " " + score + "/6"
      : "Lexi Unlimited " + score + "/6";
    const hard = opts.hardMode ? "*" : "";
    const rows = (opts.history || []).map(function (row) {
      return shareSquares(row.marks, !!opts.highContrast);
    });
    return title + hard + "\n\n" + rows.join("\n");
  }

  function pickUnlimitedWord(answers, recent, rng) {
    const rand = typeof rng === "function" ? rng : Math.random;
    const avoid = new Set((recent || []).map(normalize));
    const pool = answers.filter(function (w) { return !avoid.has(w); });
    const list = pool.length ? pool : answers.slice();
    return list[Math.floor(rand() * list.length)];
  }

  function createGame(opts) {
    return {
      mode: opts.mode === "unlimited" ? "unlimited" : "daily",
      dateKey: opts.dateKey || localDateKey(),
      number: opts.number || dailyNumber(opts.dateKey || localDateKey()),
      answer: normalize(opts.answer),
      current: "",
      history: [],
      status: "playing",
      hardMode: !!opts.hardMode,
      message: "",
      hintsRemaining: 1,
      hints: [],
    };
  }

  function applyLetter(game, letter) {
    if (!game || game.status !== "playing") return game;
    const ch = normalize(letter);
    if (!/^[A-Z]$/.test(ch)) return game;
    if (game.current.length >= WORD_LEN) return game;
    game.current += ch;
    game.message = "";
    return game;
  }

  function applyBackspace(game) {
    if (!game || game.status !== "playing") return game;
    game.current = game.current.slice(0, -1);
    game.message = "";
    return game;
  }

  function submitGuess(game, dict) {
    if (!game || game.status !== "playing") {
      return { ok: false, reason: "done", game: game };
    }
    const guess = normalize(game.current);
    if (guess.length !== WORD_LEN) {
      game.message = "Not enough letters";
      return { ok: false, reason: "short", game: game };
    }
    const guessSet = dict && dict.GUESS_SET ? dict.GUESS_SET : null;
    if (guessSet && !guessSet.has(guess)) {
      game.message = "Not in word list";
      return { ok: false, reason: "invalid", game: game };
    }
    if (game.hardMode) {
      const err = hardModeError(guess, game.history, game.hints);
      if (err) {
        game.message = err;
        return { ok: false, reason: "hard", game: game };
      }
    }
    const marks = evaluate(guess, game.answer);
    game.history.push({ guess: guess, marks: marks });
    game.current = "";
    game.message = "";
    if (isWin(marks)) game.status = "won";
    else if (game.history.length >= MAX_GUESSES) game.status = "lost";
    return { ok: true, reason: game.status, marks: marks, game: game };
  }

  function serializeGame(game) {
    return {
      mode: game.mode,
      dateKey: game.dateKey,
      number: game.number,
      answer: game.answer,
      current: game.current,
      history: game.history,
      status: game.status,
      hardMode: !!game.hardMode,
      hintsRemaining: Math.max(0, game.hintsRemaining == null ? 1 : game.hintsRemaining | 0),
      hints: cloneHints(game.hints),
    };
  }

  function deserializeGame(raw) {
    if (!raw || !isFiveLetters(raw.answer)) return null;
    const game = createGame(raw);
    game.current = normalize(raw.current).slice(0, WORD_LEN);
    game.history = Array.isArray(raw.history) ? raw.history.map(function (row) {
      return { guess: normalize(row.guess), marks: row.marks };
    }) : [];
    game.status = raw.status === "won" || raw.status === "lost" ? raw.status : "playing";
    game.hardMode = !!raw.hardMode;
    game.hints = cloneHints(raw.hints);
    game.hintsRemaining = raw.hintsRemaining == null
      ? Math.max(0, 1 - game.hints.length)
      : Math.max(0, raw.hintsRemaining | 0);
    return game;
  }

  return {
    WORD_LEN: WORD_LEN,
    MAX_GUESSES: MAX_GUESSES,
    EPOCH: EPOCH,
    EXACT: EXACT,
    PRESENT: PRESENT,
    ABSENT: ABSENT,
    normalize: normalize,
    isFiveLetters: isFiveLetters,
    localDateKey: localDateKey,
    daysBetween: daysBetween,
    addDays: addDays,
    dailyNumber: dailyNumber,
    dailyWord: dailyWord,
    msUntilNextLocalMidnight: msUntilNextLocalMidnight,
    formatCountdown: formatCountdown,
    evaluate: evaluate,
    isWin: isWin,
    hardModeError: hardModeError,
    keyboardMarks: keyboardMarks,
    cloneHints: cloneHints,
    greenPositions: greenPositions,
    unrevealedPositions: unrevealedPositions,
    hintAt: hintAt,
    applyHint: applyHint,
    emptyStats: emptyStats,
    cloneStats: cloneStats,
    winPercent: winPercent,
    refreshDailyStreak: refreshDailyStreak,
    recordResult: recordResult,
    shareSquares: shareSquares,
    shareText: shareText,
    pickUnlimitedWord: pickUnlimitedWord,
    createGame: createGame,
    applyLetter: applyLetter,
    applyBackspace: applyBackspace,
    submitGuess: submitGuess,
    serializeGame: serializeGame,
    deserializeGame: deserializeGame,
  };
});
