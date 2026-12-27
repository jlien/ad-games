"use strict";

const Core = require("../js/sudoku.js");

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

function main() {
  console.log("generator uniqueness");
  testGenerator();
  console.log("notes / prune / conflict / undo");
  testNotesConflictsUndo();
  console.log("ok");
}

main();
