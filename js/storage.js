// Local storage helpers (demo mode)
(function () {
  const KEY = 'truckracing_state_v1';

  function defaultState() {
    const month = new Date().toISOString().slice(0, 7); // YYYY-MM
    return {
      month,
      credits: 0,
      paidRacesThisMonth: 0,
      bestScore: 0,
      ranking: [] // { name, score, date }
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const s = { ...defaultState(), ...JSON.parse(raw) };
      // Reset mensual automático de contadores (conserva mejor puntaje local)
      const currentMonth = new Date().toISOString().slice(0, 7);
      if (s.month !== currentMonth) {
        s.month = currentMonth;
        s.paidRacesThisMonth = 0;
        s.ranking = [];
      }
      return s;
    } catch {
      return defaultState();
    }
  }

  function save(state) {
    localStorage.setItem(KEY, JSON.stringify(state));
  }

  function addCredit(state, n = 1) {
    state.credits += n;
    state.paidRacesThisMonth += n;
    save(state);
    return state;
  }

  function useCredit(state) {
    if (state.credits <= 0) return false;
    state.credits -= 1;
    save(state);
    return true;
  }

  function submitScore(state, entry) {
    state.ranking.push(entry);
    state.ranking.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
    state.ranking = state.ranking.slice(0, 10);
    if (entry.score > state.bestScore) state.bestScore = entry.score;
    save(state);
    return state;
  }

  window.RTStore = { load, save, addCredit, useCredit, submitScore, defaultState };
})();
