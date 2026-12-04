// The ladder engine: word ladders, validity, and Wordle-style feedback.
// A ladder is a chain of real words where each step changes exactly one letter.
// The twist of Ladder Rush: every guess is scored against the TARGET word, so
// green/amber tiles tell you how close the whole ladder is, not just the last word.

import { WORDS_BY_LENGTH, WORD_SET } from './words.js';
import { pick } from './random.js';

/** The clean word list for a length: de-duplicated and exactly that long. */
export function wordsOf(length) {
  const seen = new Set();
  const out = [];
  for (const w of WORDS_BY_LENGTH[length] ?? []) {
    if (w.length === length && !seen.has(w)) {
      seen.add(w);
      out.push(w);
    }
  }
  return out;
}

/** True when `a` and `b` differ in exactly one letter. */
export function differsByOne(a, b) {
  if (a.length !== b.length) return false;
  let diffs = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      diffs += 1;
      if (diffs > 1) return false;
    }
  }
  return diffs === 1;
}

/** All real words one letter away from `word`. */
export function neighbours(word, pool) {
  const out = [];
  for (const w of pool) {
    if (differsByOne(word, w)) out.push(w);
  }
  return out;
}

/**
 * Breadth-first search from `start` over the pool. Returns a map of
 * word -> distance (in steps) from `start`.
 */
export function bfsDistances(start, pool) {
  const poolSet = new Set(pool);
  const dist = new Map([[start, 0]]);
  const queue = [start];
  while (queue.length > 0) {
    const cur = queue.shift();
    const d = dist.get(cur);
    for (const w of neighbours(cur, pool)) {
      if (!poolSet.has(w) || dist.has(w)) continue;
      dist.set(w, d + 1);
      queue.push(w);
    }
  }
  return dist;
}

/**
 * Build a fresh ladder: pick a target, then a start word `steps` away from it.
 * Retries with new targets until one has a word at the wanted distance.
 * Returns { start, target, steps, shortest }.
 */
export function makeLadder(length, steps, rand) {
  const pool = wordsOf(length);
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const target = pick(rand, pool);
    const dist = bfsDistances(target, pool);
    const atDistance = [];
    for (const [word, d] of dist) {
      if (d === steps) atDistance.push(word);
    }
    if (atDistance.length === 0) continue;
    const start = pick(rand, atDistance);
    return { start, target, steps, shortest: steps };
  }
  // Fallback (practically unreachable with these lists): a short known ladder.
  const fallback = { 3: ['cat', 'dog', 3], 4: ['cold', 'warm', 4], 5: ['stone', 'money', 5] }[length] ?? ['cold', 'warm', 4];
  return { start: fallback[0], target: fallback[1], steps: fallback[2], shortest: fallback[2] };
}

/** True when `word` is a real word of the right length. */
export function isRealWord(word) {
  return WORD_SET.has(word);
}

/**
 * Feedback for a guess against the target, Wordle-style:
 * 'hit' = right letter, right spot; 'near' = letter is in the target but in
 * another spot; 'miss' = letter not in the target. Handles repeated letters
 * the way Wordle does (a letter can only be 'near' as many times as the
 * target contains it, after hits are counted).
 */
export function feedback(guess, target) {
  const marks = new Array(guess.length).fill('miss');
  const remaining = {};
  for (let i = 0; i < target.length; i += 1) {
    if (guess[i] === target[i]) marks[i] = 'hit';
    else remaining[target[i]] = (remaining[target[i]] ?? 0) + 1;
  }
  for (let i = 0; i < guess.length; i += 1) {
    if (marks[i] === 'hit') continue;
    const letter = guess[i];
    if (remaining[letter] > 0) {
      marks[i] = 'near';
      remaining[letter] -= 1;
    }
  }
  return marks;
}

/** How many letters of `guess` are hits against the target. */
export function hitCount(guess, target) {
  let n = 0;
  for (let i = 0; i < guess.length; i += 1) if (guess[i] === target[i]) n += 1;
  return n;
}
