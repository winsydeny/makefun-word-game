// Stats and streaks, kept in localStorage (this browser only).
// Tracks: rounds played, ladders finished, best score, best streak of valid
// steps in one round, and the daily-challenge streak (consecutive days won).

const KEY = 'ladder-rush-stats-v1';

export function loadStats() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blankStats();
    const parsed = JSON.parse(raw);
    return { ...blankStats(), ...parsed };
  } catch {
    return blankStats();
  }
}

function blankStats() {
  return {
    rounds: 0,
    finished: 0,
    bestScore: 0,
    bestStepStreak: 0,
    dailyStreak: 0,
    lastDailyWin: null, // 'YYYY-MM-DD' of the last daily challenge won
    dailyWins: 0,
  };
}

export function saveStats(stats) {
  try {
    localStorage.setItem(KEY, JSON.stringify(stats));
  } catch {
    // Storage full or blocked: stats just don't persist.
  }
}

/** Today's date in the player's local timezone, as YYYY-MM-DD. */
export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Yesterday's key, for checking whether a daily streak continues. */
export function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return todayKey(d);
}

/**
 * Record a daily-challenge win: the streak grows by 1 when yesterday was won,
 * restarts at 1 after a gap, and stays put when today was already won.
 */
export function recordDailyWin(stats) {
  const today = todayKey();
  if (stats.lastDailyWin === today) return stats;
  const continued = stats.lastDailyWin === yesterdayKey();
  const next = {
    ...stats,
    dailyStreak: continued ? stats.dailyStreak + 1 : 1,
    lastDailyWin: today,
    dailyWins: stats.dailyWins + 1,
  };
  saveStats(next);
  return next;
}

export function dailyWonToday(stats) {
  return stats.lastDailyWin === todayKey();
}
