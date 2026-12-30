// Local storage helpers (demo mode)
(function () {
  const KEY = 'truckracing_state_v1';
  const SKIN_CATS = ['truck', 'road', 'traffic', 'style'];

  function defaultSkins() {
    const owned = {}, equipped = {};
    SKIN_CATS.forEach(cat => { owned[cat] = ['classic']; equipped[cat] = 'classic'; });
    return { owned, equipped };
  }

  function defaultState() {
    const month = new Date().toISOString().slice(0, 7); // YYYY-MM
    const sk = defaultSkins();
    return {
      month,
      credits: 0,
      paidRacesThisMonth: 0,
      bestScore: 0,
      ranking: [], // { name, score, date }
      coins: 0,    // monedas locales del juego (se ganan recogiendo monedas)
      ownedSkins: sk.owned,
      equippedSkins: sk.equipped
    };
  }

  // Asegura que el estado tenga monedero y skins válidos (migra partidas antiguas)
  function ensureSkins(s) {
    if (!s || typeof s !== 'object') return s;
    if (!s.ownedSkins || typeof s.ownedSkins !== 'object') s.ownedSkins = {};
    if (!s.equippedSkins || typeof s.equippedSkins !== 'object') s.equippedSkins = {};
    s.coins = Math.max(0, Math.floor(Number(s.coins) || 0));
    SKIN_CATS.forEach(cat => {
      const owned = Array.isArray(s.ownedSkins[cat]) ? s.ownedSkins[cat].slice() : [];
      if (!owned.includes('classic')) owned.unshift('classic');
      s.ownedSkins[cat] = owned;
      if (!owned.includes(s.equippedSkins[cat])) s.equippedSkins[cat] = 'classic';
    });
    return s;
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const s = { ...defaultState(), ...JSON.parse(raw) };
      // Reset mensual automático de contadores (conserva mejor puntaje, monedas y skins)
      const currentMonth = new Date().toISOString().slice(0, 7);
      if (s.month !== currentMonth) {
        s.month = currentMonth;
        s.paidRacesThisMonth = 0;
        s.ranking = [];
      }
      return ensureSkins(s);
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

  // ---- Monedas y tienda de skins (todo local) ----
  function addCoins(state, n) {
    ensureSkins(state);
    const add = Math.max(0, Math.floor(Number(n) || 0));
    if (add > 0) {
      state.coins += add;
      save(state);
    }
    return state;
  }

  function buySkin(state, category, id, price) {
    ensureSkins(state);
    if (!SKIN_CATS.includes(category)) return false;
    const owned = state.ownedSkins[category];
    if (owned.includes(id)) return false;
    const cost = Math.max(0, Math.floor(Number(price) || 0));
    if (state.coins < cost) return false;
    state.coins -= cost;
    owned.push(id);
    state.equippedSkins[category] = id;
    save(state);
    return true;
  }

  function equipSkin(state, category, id) {
    ensureSkins(state);
    if (!SKIN_CATS.includes(category)) return false;
    if (!state.ownedSkins[category].includes(id)) return false;
    state.equippedSkins[category] = id;
    save(state);
    return true;
  }

  window.RTStore = {
    load, save, addCredit, useCredit, submitScore, defaultState,
    addCoins, buySkin, equipSkin, ensureSkins
  };
})();
