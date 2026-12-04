// Ladder Rush — game controller: screens, timer, scoring, input, rendering.
// The ladder logic lives in ladder.js, sounds in sound.js, stats in stats.js.

import { makeLadder, isRealWord, differsByOne, feedback, hitCount } from './ladder.js';
import { hashSeed, mulberry32 } from './random.js';
import { sfx, setMuted, isMuted } from './sound.js';
import { loadStats, saveStats, recordDailyWin, dailyWonToday, todayKey } from './stats.js';
import { stageShot } from './shots.js';

const DIFFICULTY = {
  easy: { label: 'Easy', length: 3, steps: 3, seconds: 90 },
  medium: { label: 'Medium', length: 4, steps: 4, seconds: 90 },
  hard: { label: 'Hard', length: 5, steps: 5, seconds: 120 },
  daily: { label: 'Daily Challenge', length: 4, steps: 4, seconds: 90 },
};

const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const HINTS_PER_ROUND = 2;
const HINT_COST = 15;

const $ = (id) => document.getElementById(id);
const screens = { menu: $('screen-menu'), play: $('screen-play'), end: $('screen-end') };

let stats = loadStats();
let state = null; // the active round, or null on the menu
let timerId = null;
let lastTickSecond = -1;

function showScreen(name) {
  for (const [key, el] of Object.entries(screens)) el.classList.toggle('active', key === name);
  $('timer-wrap').hidden = name !== 'play';
}

function setStatus(text) {
  $('status').textContent = text;
}

function setMessage(text, kind = 'info') {
  const el = $('message');
  el.textContent = text;
  el.className = `message ${kind}`;
}

/** Start a round: pick a fresh ladder from the seeded random stream. */
export function startRound(difficultyKey, seedText = null) {
  const diff = DIFFICULTY[difficultyKey];
  const seed = seedText ?? `${difficultyKey}-${Date.now()}-${Math.random()}`;
  const rand = mulberry32(hashSeed(seed));
  const ladder = makeLadder(diff.length, diff.steps, rand);
  stopTimer();
  state = {
    difficultyKey,
    diff,
    ladder,
    current: ladder.start,
    input: '',
    history: [], // { word, marks } in play order
    score: 0,
    steps: 0,
    streak: 0,
    bestStreak: 0,
    hintsUsed: 0,
    hints: [],
    finished: false,
    won: false,
    remainingMs: diff.seconds * 1000,
    totalMs: diff.seconds * 1000,
    paused: false,
    letterMarks: {}, // letter -> best mark seen ('hit' > 'near' > 'miss')
  };
  renderHud();
  renderGoal();
  renderLadder();
  renderCurrent();
  renderKeyboard();
  setMessage('Type your next step — change one letter.');
  $('hint-line').textContent = '';
  showScreen('play');
  setStatus(`Round started. Climb from ${ladder.start} to ${ladder.target}.`);
  renderTimer();
  startTimer();
  return state;
}

/** Stop the countdown (round over, quit, or a staged screenshot). */
export function stopTimer() {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
}

export function pauseTimer() {
  if (state) state.paused = true;
  stopTimer();
}

function startTimer() {
  lastTickSecond = -1;
  timerId = setInterval(() => {
    if (!state || state.paused || state.finished) return;
    state.remainingMs -= 100;
    const secondsLeft = Math.ceil(state.remainingMs / 1000);
    if (secondsLeft <= 10 && secondsLeft !== lastTickSecond && secondsLeft > 0) {
      lastTickSecond = secondsLeft;
      sfx.tick();
    }
    renderTimer();
    if (state.remainingMs <= 0) endRound(false, 'Time ran out!');
  }, 100);
}

function renderTimer() {
  if (!state) return;
  const pct = Math.max(0, (state.remainingMs / state.totalMs) * 100);
  const fill = $('timer-fill');
  fill.style.width = `${pct}%`;
  fill.classList.toggle('low', state.remainingMs <= 10000);
  $('timer-text').textContent = `${Math.ceil(state.remainingMs / 1000)}s left · ${state.diff.label} · shortest climb: ${state.ladder.shortest} steps`;
}

function renderHud() {
  if (!state) {
    $('hud-score').textContent = '0';
    $('hud-steps').textContent = '0';
    $('hud-streak').textContent = '0';
    return;
  }
  $('hud-score').textContent = String(state.score);
  $('hud-steps').textContent = String(state.steps);
  $('hud-streak').textContent = String(state.streak);
}

function renderGoal() {
  $('goal-start').textContent = state.ladder.start.toUpperCase();
  $('goal-target').textContent = state.ladder.target.toUpperCase();
}

function tileRow(word, marks, extraClass = '') {
  const row = document.createElement('div');
  row.className = `word-row ${extraClass}`;
  for (let i = 0; i < word.length; i += 1) {
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.textContent = word[i] ?? '';
    if (marks) tile.classList.add(marks[i]);
    row.appendChild(tile);
  }
  return row;
}

function renderLadder() {
  const list = $('ladder-list');
  list.innerHTML = '';
  // The start word, unmarked, anchors the ladder.
  list.appendChild(tileRow(state.ladder.start, null));
  for (const entry of state.history) {
    const row = tileRow(entry.word, entry.marks);
    list.appendChild(row);
  }
}

function renderCurrent() {
  const row = $('current-row');
  row.innerHTML = '';
  const n = state.ladder.start.length;
  for (let i = 0; i < n; i += 1) {
    const tile = document.createElement('div');
    tile.className = `tile${state.input[i] ? ' filled' : ''}`;
    tile.textContent = (state.input[i] ?? '').toUpperCase();
    row.appendChild(tile);
  }
}

const MARK_RANK = { miss: 1, near: 2, hit: 3 };

function renderKeyboard() {
  const kb = $('keyboard');
  kb.innerHTML = '';
  for (const rowLetters of KEY_ROWS) {
    const row = document.createElement('div');
    row.className = 'kb-row';
    for (const letter of rowLetters) {
      const key = document.createElement('button');
      key.type = 'button';
      key.className = 'kb-key';
      key.textContent = letter;
      const mark = state.letterMarks[letter];
      if (mark) key.classList.add(mark);
      key.addEventListener('click', () => pressLetter(letter));
      row.appendChild(key);
    }
    kb.appendChild(row);
  }
  const row = document.createElement('div');
  row.className = 'kb-row';
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'kb-key wide';
  back.textContent = '⌫ Del';
  back.addEventListener('click', pressBackspace);
  const enter = document.createElement('button');
  enter.type = 'button';
  enter.className = 'kb-key wide';
  enter.textContent = '⏎ Enter';
  enter.addEventListener('click', submitGuess);
  row.append(back, enter);
  kb.appendChild(row);
}

function pressLetter(letter) {
  if (!state || state.finished) return;
  if (state.input.length >= state.ladder.start.length) return;
  state.input += letter;
  sfx.key();
  renderCurrent();
}

function pressBackspace() {
  if (!state || state.finished) return;
  state.input = state.input.slice(0, -1);
  renderCurrent();
}

/** Submit the current input as the next ladder step. Returns true if accepted. */
export function submitGuess() {
  if (!state || state.finished) return false;
  const guess = state.input.toLowerCase();
  const prev = state.history.length > 0 ? state.history[state.history.length - 1].word : state.ladder.start;
  const n = state.ladder.start.length;

  const reject = (text) => {
    setMessage(text, 'error');
    sfx.bad();
    state.streak = 0;
    renderHud();
    const row = $('current-row');
    row.classList.remove('shake');
    void row.offsetWidth; // restart the shake animation
    row.classList.add('shake');
    setStatus(text);
    return false;
  };

  if (guess.length !== n) return reject(`A step needs ${n} letters.`);
  if (!differsByOne(guess, prev)) return reject(`Change exactly ONE letter from ${prev.toUpperCase()}.`);
  if (!isRealWord(guess)) return reject(`${guess.toUpperCase()} is not in the dictionary.`);
  if (state.history.some((h) => h.word === guess)) return reject(`You already used ${guess.toUpperCase()}.`);

  const marks = feedback(guess, state.ladder.target);
  const hits = hitCount(guess, state.ladder.target);
  const gained = 10 + hits * 2;
  state.score += gained;
  state.steps += 1;
  state.streak += 1;
  state.bestStreak = Math.max(state.bestStreak, state.streak);
  state.history.push({ word: guess, marks });
  for (let i = 0; i < guess.length; i += 1) {
    const letter = guess[i];
    const rank = MARK_RANK[marks[i]];
    const prevRank = MARK_RANK[state.letterMarks[letter] ?? ''] ?? 0;
    if (rank > prevRank) state.letterMarks[letter] = marks[i];
  }
  state.input = '';
  state.current = guess;
  renderHud();
  renderLadder();
  renderCurrent();
  renderKeyboard();

  if (guess === state.ladder.target) {
    sfx.win();
    endRound(true, 'You reached the target!');
    return true;
  }
  if (hits === n - 1) sfx.hit();
  else sfx.good();
  setMessage(`+${gained} — ${hits} green letter${hits === 1 ? '' : 's'} toward ${state.ladder.target.toUpperCase()}.`, 'good');
  setStatus(`Accepted ${guess}. ${hits} letters match the target.`);
  return true;
}

/** A hint reveals one good next step (a neighbour one step closer to the target). */
let ladderModule = null;
async function getLadderModule() {
  if (!ladderModule) ladderModule = await import('./ladder.js');
  return ladderModule;
}

async function hintWithBfs() {
  if (!state || state.finished) return;
  if (state.hintsUsed >= HINTS_PER_ROUND) {
    setMessage('No hints left this round.', 'error');
    return;
  }
  const mod = await getLadderModule();
  const { wordsOf, neighbours, bfsDistances } = mod;
  const pool = wordsOf(state.ladder.start.length);
  const dist = bfsDistances(state.ladder.target, pool);
  const cur = state.current;
  const curDist = dist.get(cur);
  if (curDist === undefined || curDist === 0) {
    setMessage('No hint available — you are already one step away!', 'info');
    return;
  }
  const better = neighbours(cur, pool).filter((w) => dist.get(w) === curDist - 1);
  if (better.length === 0) {
    setMessage('No hint available right now.', 'info');
    return;
  }
  const next = better.sort()[0];
  state.hintsUsed += 1;
  state.score = Math.max(0, state.score - HINT_COST);
  state.hints.push(next);
  renderHud();
  $('hint-line').textContent = `💡 Hint ${state.hintsUsed}/${HINTS_PER_ROUND}: try ${next.toUpperCase()} next (−${HINT_COST} points)`;
  setMessage(`Hint: ${next.toUpperCase()} is a good next step.`, 'info');
  sfx.hit();
}

/** End the round, show the results, and persist stats. */
export function endRound(won, reason) {
  if (!state || state.finished) return;
  state.finished = true;
  state.won = won;
  stopTimer();
  const timeBonus = won ? Math.ceil(state.remainingMs / 1000) : 0;
  const finishBonus = won ? 50 : 0;
  const parBonus = won && state.steps <= state.ladder.shortest ? 20 : 0;
  const finalScore = state.score + finishBonus + timeBonus + parBonus;
  state.score = finalScore;

  stats.rounds += 1;
  if (won) stats.finished += 1;
  stats.bestScore = Math.max(stats.bestScore, finalScore);
  stats.bestStepStreak = Math.max(stats.bestStepStreak, state.bestStreak);
  if (won && state.difficultyKey === 'daily') stats = recordDailyWin(stats);
  saveStats(stats);

  if (won) sfx.win();
  else sfx.over();

  $('end-title').textContent = won ? '🎉 Ladder climbed!' : '⏰ Out of time!';
  $('end-subtitle').textContent = won
    ? `${reason} ${state.ladder.start.toUpperCase()} → ${state.ladder.target.toUpperCase()} in ${state.steps} steps.`
    : `${reason} The ladder was ${state.ladder.start.toUpperCase()} → ${state.ladder.target.toUpperCase()} — you got ${state.steps} step${state.steps === 1 ? '' : 's'} in.`;
  $('end-score').textContent = String(finalScore);
  const rows = [
    ['Steps', `${state.steps} × 10 + green bonuses`, state.score - finishBonus - timeBonus - parBonus],
    ['Finish bonus', won ? '+50' : '—', finishBonus],
    ['Time bonus', won ? `+${timeBonus} (${Math.ceil(state.remainingMs / 1000)}s left)` : '—', timeBonus],
    ['Shortest-climb bonus', parBonus ? '+20' : '—', parBonus],
  ];
  $('end-breakdown').innerHTML = rows
    .map(([label, detail, value]) => `<div>${label} <span style="color:var(--muted)">(${detail})</span><b>${value ? `+${value}` : '0'}</b></div>`)
    .join('');
  $('end-streak').textContent = state.bestStreak >= 3
    ? `🔥 Best step streak this round: ${state.bestStreak} — nice climbing!`
    : `Best step streak this round: ${state.bestStreak}.`;
  renderHud();
  showScreen('end');
  setStatus(`Round over. ${won ? 'You won' : 'Time ran out'} with ${finalScore} points.`);
}

function quitToMenu() {
  stopTimer();
  state = null;
  renderHud();
  renderMenuStats();
  showScreen('menu');
}

function renderMenuStats() {
  const daily = dailyWonToday(stats)
    ? `<span class="daily-badge">📅 Daily done today ✓ · ${stats.dailyStreak}-day streak</span>`
    : stats.dailyStreak > 0
      ? `<span class="daily-badge">📅 Daily streak: ${stats.dailyStreak} day${stats.dailyStreak === 1 ? '' : 's'}</span>`
      : '';
  $('stats-line').innerHTML =
    `Rounds played: <b>${stats.rounds}</b> · Ladders finished: <b>${stats.finished}</b> · ` +
    `Best score: <b>${stats.bestScore}</b> · Best step streak: <b>${stats.bestStepStreak}</b>${daily}`;
  const dailyBtn = $('btn-daily');
  dailyBtn.textContent = dailyWonToday(stats) ? '📅 Daily Challenge — done today ✓' : '📅 Daily Challenge';
  dailyBtn.disabled = dailyWonToday(stats);
}

function toggleSound() {
  setMuted(!isMuted());
  const btn = $('btn-sound');
  btn.textContent = isMuted() ? '🔇 Sound off' : '🔊 Sound on';
  btn.setAttribute('aria-pressed', String(!isMuted()));
  if (!isMuted()) sfx.good();
}

function bindEvents() {
  document.querySelectorAll('.diff-card').forEach((card) => {
    card.addEventListener('click', () => startRound(card.dataset.difficulty));
  });
  $('btn-daily').addEventListener('click', () => {
    startRound('daily', `daily-${todayKey()}`);
  });
  $('btn-sound').addEventListener('click', toggleSound);
  $('btn-submit').addEventListener('click', submitGuess);
  $('btn-hint').addEventListener('click', hintWithBfs);
  $('btn-quit').addEventListener('click', quitToMenu);
  $('btn-again').addEventListener('click', () => {
    if (state) startRound(state.difficultyKey, state.difficultyKey === 'daily' ? `daily-${todayKey()}` : null);
  });
  $('btn-menu').addEventListener('click', quitToMenu);
  document.addEventListener('keydown', (event) => {
    if (!state || state.finished || screens.play.classList.contains('active') === false) return;
    if (/^[a-zA-Z]$/.test(event.key)) pressLetter(event.key.toLowerCase());
    else if (event.key === 'Backspace') { event.preventDefault(); pressBackspace(); }
    else if (event.key === 'Enter') submitGuess();
    else if (event.key.toLowerCase() === 'h') hintWithBfs();
  });
}

// ---- boot ----
renderMenuStats();
showScreen('menu');

// Screenshot staging: ?shot=howto | play | end (see shots.js).
const shot = new URLSearchParams(window.location.search).get('shot');
if (shot) {
  const game = {
    startRound,
    submitGuess,
    endRound,
    pauseTimer,
    renderTimer,
    get state() { return state; },
    setInput(word) { if (state) { state.input = word; renderCurrent(); } },
    submitWord(word) {
      if (!state) return false;
      state.input = word;
      return submitGuess();
    },
  };
  stageShot(shot, game);
}
bindEvents();
