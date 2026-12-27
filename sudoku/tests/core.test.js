"use strict";

const Core = require("../js/sudoku.js");
const Hints = require("../js/hints.js");
const Stats = require("../js/stats.js");

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

function countClues(grid) {
  return grid.reduce((n, v) => n + (v ? 1 : 0), 0);
}

function testGenerator() {
  const diffs = ["easy", "medium", "hard", "expert"];
  for (const diff of diffs) {
    for (let n = 0; n < 3; n++) {
      const t0 = Date.now();
      const g = Core.generatePuzzle(diff, 1000 + n * 17 + diff.length);
      const ms = Date.now() - t0;
      assert(g.puzzle.length === 81, diff + " puzzle length");
      assert(Core.isValidComplete(g.solution), diff + " solution invalid");
      for (let i = 0; i < 81; i++) {
        if (g.puzzle[i]) assert(g.puzzle[i] === g.solution[i], diff + " clue mismatch");
      }
      const solutions = Core.countSolutions(g.puzzle, 2);
      assert(solutions === 1, diff + " expected unique solution, got " + solutions);
      const solved = Core.solve(g.puzzle);
      assert(solved && solved.every((v, i) => v === g.solution[i]), diff + " solver mismatch");
      const clues = countClues(g.puzzle);
      const spec = Core.DIFFICULTY[diff];
      assert(clues >= spec.minClues - 2, diff + " too few clues: " + clues);
      console.log("  " + diff + " #" + (n + 1) + ": " + clues + " clues, unique, " + ms + "ms");
    }
  }
}

function emptyIndex(game) {
  for (let i = 0; i < 81; i++) if (!game.puzzle[i]) return i;
  return -1;
}

function testNotesConflictsUndo() {
  const generated = Core.generatePuzzle("easy", 42);
  const game = Core.createGame(generated);
  const i = emptyIndex(game);
  assert(i >= 0, "need an empty cell");

  Core.selectCell(game, i);
  Core.setNoteMode(game, true);
  assert(game.noteMode, "note mode on");
  Core.applyDigit(game, 1);
  Core.applyDigit(game, 5);
  assert(game.notes[i] & Core.bit(1), "note 1 set");
  assert(game.notes[i] & Core.bit(5), "note 5 set");
  Core.applyDigit(game, 1);
  assert(!(game.notes[i] & Core.bit(1)), "note 1 toggled off");
  assert(game.noteMode, "stays in note mode");

  // Place a correct value in a peer and confirm auto-prune.
  const peer = Core.PEERS[i].find((p) => !game.puzzle[p] && p !== i);
  assert(peer != null, "need empty peer");
  game.notes[peer] = Core.bit(5) | Core.bit(7);
  Core.setNoteMode(game, false);
  Core.selectCell(game, i);
  const value = game.solution[i];
  Core.applyDigit(game, value);
  assert(game.values[i] === value, "placed value");
  assert(game.notes[i] === 0, "notes cleared on place");
  assert(!(game.notes[peer] & Core.bit(value)) || value !== 5, "peer note pruned when matching");
  if (value === 5) assert(!(game.notes[peer] & Core.bit(5)), "peer 5 pruned");
  else {
    // Force a prune check with a known digit.
    game.notes[peer] |= Core.bit(value);
    Core.prunePeerNotes(game.notes, i, value);
    assert(!(game.notes[peer] & Core.bit(value)), "manual prune");
  }

  // Conflict: put the same digit in a peer.
  const clashPeer = Core.PEERS[i].find((p) => !game.puzzle[p]);
  game.values[clashPeer] = value;
  const bad = Core.conflicts(game.values);
  assert(bad[i] && bad[clashPeer], "conflict detected");

  assert(Core.undo(game), "undo works");
  // After undo of the placement, clashPeer was mutated outside history; restore via another undo path.
  const game2 = Core.createGame(generated);
  const a = emptyIndex(game2);
  Core.selectCell(game2, a);
  Core.applyDigit(game2, game2.solution[a]);
  assert(game2.values[a] === game2.solution[a], "placed");
  Core.undo(game2);
  assert(game2.values[a] === 0, "undo restored empty");

  Core.selectCell(game2, a);
  Core.setNoteMode(game2, true);
  Core.applyDigit(game2, 3);
  Core.undo(game2);
  assert(game2.notes[a] === 0, "undo restored notes");
}

function wrongDigit(game, i) {
  const correct = game.solution[i];
  return correct === 9 ? 1 : correct + 1;
}

function testWrongGuessesAndStrikes() {
  const generated = Core.generatePuzzle("easy", 99);
  const game = Core.createGame(generated);
  assert(game.mistakes === 0, "fresh game has 0 mistakes");
  assert(game.hintsRemaining === 1, "fresh game has 1 hint");
  assert(!game.gameOver, "fresh game is not over");

  const empties = [];
  for (let i = 0; i < 81; i++) if (!game.puzzle[i]) empties.push(i);
  assert(empties.length >= 4, "need empty cells for strike test");

  const a = empties[0];
  Core.selectCell(game, a);
  const wrongA = wrongDigit(game, a);
  assert(wrongA !== game.solution[a], "picked a wrong digit");
  Core.applyDigit(game, wrongA);
  assert(game.values[a] === wrongA, "wrong digit placed");
  assert(Core.isWrongCell(game, a), "wrong cell detected against solution");
  assert(game.mistakes === 1, "first wrong guess increments mistakes");
  assert(!game.gameOver, "one mistake is not game over");

  Core.applyDigit(game, wrongA);
  assert(game.values[a] === 0, "same digit again toggles erase");
  assert(!Core.isWrongCell(game, a), "erase clears wrong cell state");
  assert(game.mistakes === 1, "erase does not refund the strike");

  Core.applyDigit(game, wrongA);
  assert(game.values[a] === wrongA, "re-entering after erase places again");
  assert(game.mistakes === 2, "changing then re-entering a wrong digit penalizes");

  const otherWrong = wrongA === 1 ? 2 : 1;
  if (otherWrong !== game.solution[a]) {
    Core.applyDigit(game, otherWrong);
    assert(game.values[a] === otherWrong, "changed to another digit");
    assert(game.mistakes === 3, "changing to another wrong digit penalizes");
    assert(game.gameOver, "third distinct wrong guess ends the game");
  }

  const gameNotes = Core.createGame(generated);
  const nCell = empties[1];
  Core.selectCell(gameNotes, nCell);
  Core.setNoteMode(gameNotes, true);
  Core.applyDigit(gameNotes, wrongDigit(gameNotes, nCell));
  assert(gameNotes.notes[nCell], "note was written");
  assert(gameNotes.mistakes === 0, "notes never count as mistakes");
  assert(!Core.isWrongCell(gameNotes, nCell), "notes do not mark the cell wrong");

  const strike = Core.createGame(generated);
  for (let k = 0; k < 3; k++) {
    const cell = empties[k];
    Core.selectCell(strike, cell);
    Core.applyDigit(strike, wrongDigit(strike, cell));
  }
  assert(strike.mistakes === 3, "three wrong guesses");
  assert(strike.gameOver, "third strike ends the game");
  const blocked = empties[3];
  Core.selectCell(strike, blocked);
  const blockedOk = Core.applyDigit(strike, strike.solution[blocked]);
  assert(blockedOk === false, "no further entry after game over");
  assert(strike.values[blocked] === 0, "game over board stays frozen");

  const saved = Core.serialize(strike);
  assert(saved.mistakes === 3, "mistakes persist in save");
  assert(saved.gameOver === true, "gameOver persist in save");
  const loaded = Core.deserialize(saved);
  assert(loaded.mistakes === 3, "reload keeps mistakes");
  assert(loaded.gameOver === true, "reload keeps game over");
  Core.selectCell(loaded, blocked);
  assert(Core.applyDigit(loaded, loaded.solution[blocked]) === false, "reload cannot bypass 3-strike");

  Core.resetPuzzle(strike);
  assert(strike.mistakes === 0, "try again resets mistakes");
  assert(strike.gameOver === false, "try again clears game over");
  assert(strike.hintsRemaining === 1, "try again restores free hint");
  assert(strike.elapsedMs === 0, "try again resets timer");
}

function testHints() {
  const generated = Core.generatePuzzle("easy", 7);
  const game = Core.createGame(generated);
  const entitlement = Hints.createEntitlement();
  assert(Hints.remaining(entitlement) === 1, "provider starts with 1 free hint");
  assert(game.hintsRemaining === 1, "game starts with 1 free hint");

  const i = Core.hint(game);
  assert(i >= 0, "first hint fills a cell");
  assert(game.values[i] === game.solution[i], "hint is the solution digit");
  assert(game.hintsUsed === 1, "hint usage counted");
  assert(game.hintsRemaining === 0, "free hint decremented");
  assert(Hints.consume(entitlement) === true, "provider consumes the free hint");
  assert(Hints.canGrant(entitlement) === false, "provider locks at 0");

  const second = Core.hint(game);
  assert(second === -1, "second hint is locked");
  assert(game.hintsRemaining === 0, "hints stay at 0");

  const granted = Hints.grant(entitlement, 1);
  assert(granted === 1, "grant hook can add a future hint");
}

function testStats() {
  const stats = Stats.emptyStats();
  Stats.recordStart(stats, "easy");
  Stats.recordStart(stats, "easy");
  Stats.recordStart(stats, "hard");
  assert(stats.easy.started === 2, "easy starts");
  assert(stats.overall.started === 3, "overall starts");

  let win = Stats.recordWin(stats, "easy", 90000, 0);
  assert(win.newBest === true, "first win is a best time");
  assert(stats.easy.bestMs === 90000, "best time stored");
  assert(stats.easy.perfect === 1, "perfect game counted");
  assert(stats.easy.currentStreak === 1, "streak starts");

  win = Stats.recordWin(stats, "easy", 80000, 1);
  assert(win.newBest === true, "faster win is a new best");
  assert(stats.easy.bestMs === 80000, "best time updated");
  assert(Stats.averageMs(stats.easy) === 85000, "average solve time");
  assert(stats.easy.currentStreak === 2, "win streak grows");
  assert(stats.easy.bestStreak === 2, "best streak tracks");

  win = Stats.recordWin(stats, "easy", 120000, 2);
  assert(win.newBest === false, "slower win is not a best");
  assert(stats.easy.mistakes === 3, "mistakes accumulate");

  Stats.recordLoss(stats, "easy", 3);
  assert(stats.easy.lost === 1, "loss counted");
  assert(stats.easy.currentStreak === 0, "loss resets streak");
  assert(stats.easy.bestStreak === 3, "best streak kept");
  assert(Stats.winRate(stats.easy) === 75, "win rate percent");

  const summary = Stats.summarize(stats.overall);
  assert(summary.won === 3, "overall wins");
  assert(summary.lost === 1, "overall losses");
  assert(summary.bestMs === 80000, "overall best time");
}

function main() {
  console.log("generator uniqueness");
  testGenerator();
  console.log("notes / prune / conflict / undo");
  testNotesConflictsUndo();
  console.log("wrong guesses / 3-strike / notes");
  testWrongGuessesAndStrikes();
  console.log("hints");
  testHints();
  console.log("stats / best times");
  testStats();
  console.log("ok");
}

main();
