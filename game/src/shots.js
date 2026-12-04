// Screenshot staging behind ?shot=howto|play|end. Each scene is a real round
// played forward by an autopilot that always takes a shortest-path step toward
// the target, from a fixed seed, so the frame is what a short game really looks
// like and the same seed always gives the same frame.

import { wordsOf, neighbours, bfsDistances } from './ladder.js';

const SHOT_SEED = 'shot-seed-2026-12-04';

/** The neighbour of `word` that is one step closer to `target`, or null. */
function stepToward(word, target, dist, pool) {
  const d = dist.get(word);
  if (d === undefined || d === 0) return null;
  const better = neighbours(word, pool).filter((w) => dist.get(w) === d - 1);
  if (better.length === 0) return null;
  return better.sort()[0];
}

/** Play `count` autopilot steps in the live game. Returns steps actually taken. */
function autoPlay(game, count) {
  const round = game.state;
  if (!round) return 0;
  const pool = wordsOf(round.ladder.start.length);
  const dist = bfsDistances(round.ladder.target, pool);
  let taken = 0;
  for (let i = 0; i < count; i += 1) {
    const next = stepToward(round.current, round.ladder.target, dist, pool);
    if (!next) break;
    if (!game.submitWord(next)) break;
    taken += 1;
  }
  return taken;
}

/**
 * Set the game to the named scene. 'howto' is the menu with the rules panel;
 * 'play' is a round mid-climb; 'end' is a finished round. Any other name is 'howto'.
 */
export function stageShot(name, game) {
  if (name === 'play' || name === 'end') {
    game.startRound('medium', SHOT_SEED);
    // Freeze the clock so the screenshot is stable.
    game.pauseTimer();
    if (game.state) {
      game.state.remainingMs = 61 * 1000;
      game.renderTimer();
    }
    if (name === 'play') {
      autoPlay(game, 2);
      // Leave a half-typed next guess on the tiles, as a player mid-thought.
      const round = game.state;
      if (round) {
        const pool = wordsOf(round.ladder.start.length);
        const dist = bfsDistances(round.ladder.target, pool);
        const next = stepToward(round.current, round.ladder.target, dist, pool);
        if (next) game.setInput(next.slice(0, 2));
      }
    } else {
      autoPlay(game, 10);
      if (game.state && !game.state.finished) game.endRound(false, 'Time ran out!');
    }
    return;
  }
  // 'howto' (and anything else): the menu screen, which shows the rules.
}
