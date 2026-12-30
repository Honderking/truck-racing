// Tests sin dependencias (node:test). Cubren economía, almacenamiento,
// puente QvaPay y reglas principales del motor del juego.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const JS = path.join(ROOT, 'js');

// --- Entorno mínimo tipo navegador ---
const store = new Map();
global.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
  clear: () => store.clear()
};

function fakeCtx() {
  const target = {
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 40 })
  };
  return new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      return () => {};
    },
    set(t, prop, value) { t[prop] = value; return true; }
  });
}

const listeners = {};
global.window = {
  addEventListener: (name, cb) => { (listeners[name] ||= []).push(cb); },
  dispatch: (name, ev) => (listeners[name] || []).forEach(cb => cb(ev)),
  RT_CONFIG: null
};
global.requestAnimationFrame = () => 1;
global.fetch = async () => { throw new Error('fetch no configurado en el test'); };

function load(file) {
  vm.runInThisContext(fs.readFileSync(path.join(JS, file), 'utf8'), { filename: file });
}

load('config.js');
load('storage.js');
load('qvapay.js');
load('game.js');

const cfg = window.RT_CONFIG;
const Store = window.RTStore;
const Qva = window.RTQvaPay;
const Game = window.RTGame;

// ---------------------------------------------------------------- economía
test('config: precio y reparto 50/50 sin fondos externos', () => {
  assert.equal(cfg.PRICE_PER_RACE, 0.1);
  assert.equal(cfg.OWNER_SHARE, 0.5);
  assert.equal(cfg.POOL_SHARE, 0.5);
  assert.equal(cfg.OWNER_SHARE + cfg.POOL_SHARE, 1);
  assert.deepEqual(cfg.PRIZE_SPLIT, [0.6, 0.3, 0.1]);
  assert.ok(Math.abs(cfg.PRIZE_SPLIT.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.equal(cfg.LANES, 3);
  assert.equal(cfg.LIVES, 3);
});

test('config: ejemplo 100 carreras x $0.10 reparte $5.00 / $5.00 y premios 3.00/1.50/0.50', () => {
  const total = 100 * cfg.PRICE_PER_RACE;
  const owner = total * cfg.OWNER_SHARE;
  const pool = total * cfg.POOL_SHARE;
  assert.ok(Math.abs(total - 10) < 1e-9);
  assert.ok(Math.abs(owner - 5) < 1e-9);
  assert.ok(Math.abs(pool - 5) < 1e-9);
  assert.deepEqual(cfg.PRIZE_SPLIT.map(p => +(pool * p).toFixed(2)), [3, 1.5, 0.5]);
});

// ------------------------------------------------------------ almacenamiento
test('storage: addCredit/useCredit no permiten créditos negativos', () => {
  localStorage.clear();
  let s = Store.load();
  assert.equal(s.credits, 0);
  assert.equal(Store.useCredit(s), false);
  s = Store.addCredit(s, 2);
  assert.equal(s.credits, 2);
  assert.equal(s.paidRacesThisMonth, 2);
  assert.equal(Store.useCredit(s), true);
  assert.equal(s.credits, 1);
  assert.equal(Store.useCredit(s), true);
  assert.equal(Store.useCredit(s), false);
  assert.equal(s.credits, 0);
});

test('storage: ranking ordenado, máximo 10 y mejor puntaje', () => {
  localStorage.clear();
  let s = Store.load();
  for (let i = 0; i < 15; i++) Store.submitScore(s, { name: 'P' + i, score: i * 10, date: '2026-12-0' + (i % 9 + 1) });
  s = Store.load();
  assert.equal(s.ranking.length, 10);
  assert.equal(s.ranking[0].score, 140);
  assert.equal(s.bestScore, 140);
});

test('storage: reset mensual conserva mejor puntaje', () => {
  localStorage.clear();
  const s = Store.load();
  s.month = '2020-01';
  s.paidRacesThisMonth = 7;
  s.bestScore = 999;
  s.ranking = [{ name: 'X', score: 999, date: '2020-01-01' }];
  Store.save(s);
  const loaded = Store.load();
  assert.equal(loaded.paidRacesThisMonth, 0);
  assert.equal(loaded.ranking.length, 0);
  assert.equal(loaded.bestScore, 999);
});

// ------------------------------------------------------------------ QvaPay
test('qvapay: detecta SDK y modo local no llama a fetch', async () => {
  assert.equal(Qva.isInQvaPay(), false);
  const res = await Qva.buyRaceCredit();
  assert.deepEqual(res, { ok: false, reason: 'local_mode' });
});

test('qvapay: pollConfirmation espera webhook (paid) y falla en timeout', async () => {
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return { ok: true, json: async () => ({ paid: calls >= 3, credits: calls >= 3 ? 1 : 0 }) };
  };
  const ok = await Qva.pollConfirmation('abc', 5, 0);
  assert.equal(ok.ok, true);
  assert.equal(ok.credits, 1);
  assert.equal(calls, 3);

  calls = 0;
  global.fetch = async () => ({ ok: true, json: async () => ({ paid: false }) });
  const bad = await Qva.pollConfirmation('abc', 2, 0);
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'timeout');
  global.fetch = originalFetch;
});

// ------------------------------------------------------------------- motor
function newGame(opts = {}) {
  const ctx = fakeCtx();
  const canvas = { width: 420, height: 800, getContext: () => ctx, addEventListener() {} };
  return new Game(canvas, { onHud: () => {}, onGameOver: () => {}, ...opts });
}

function running(game) {
  game.state = 'running';
  game.spawnTimer = 1e9; // sin spawns automáticos durante el test
  game.entities = [];
}

test('motor: estado inicial y carril central', () => {
  const g = newGame();
  assert.equal(g.state, 'idle');
  assert.equal(g.lives, cfg.LIVES);
  assert.equal(g.player.lane, 1);
  assert.equal(g.entities.length, 0);
  assert.equal(g.scenery.length, 18);
});

test('motor: cambios de carril se limitan a 0..2', () => {
  const g = newGame();
  running(g);
  g.move(1);
  assert.equal(g.player.lane, 2);
  g.move(1);
  assert.equal(g.player.lane, 2);
  g.move(-1); g.move(-1);
  assert.equal(g.player.lane, 0);
  g.move(-1);
  assert.equal(g.player.lane, 0);
});

test('motor: nunca se bloquean los 3 carriles', () => {
  const g = newGame();
  running(g);
  for (let i = 0; i < 400; i++) {
    g.distance = i * 100;
    g.entities = [];
    g._spawnPattern();
    const blocked = new Set(g.entities.filter(e => g._isObstacle(e)).map(e => e.lane));
    assert.ok(blocked.size <= 2, 'bloqueó más de 2 carriles');
    assert.ok(blocked.size < cfg.LANES, 'bloqueó los 3 carriles');
  }
});

test('motor: bache quita puntos y baja velocidad, pero no quita vida', () => {
  const g = newGame();
  running(g);
  g.score = 100;
  const p = g.player;
  g.entities.push(g._makeEntity('pothole', p.lane, p.y));
  g.update(0.016);
  assert.equal(g.lives, cfg.LIVES);
  assert.ok(p.slow > 0);
  assert.ok(g.score < 100);
});

test('motor: chocar con camión cuesta 1 vida e invulnerabilidad', () => {
  const g = newGame();
  running(g);
  const p = g.player;
  g.entities.push(g._makeEntity('truck', p.lane, p.y));
  g.update(0.016);
  assert.equal(g.lives, cfg.LIVES - 1);
  assert.ok(g.invuln > 0);
});

test('motor: con rampa se sobrevuelan obstáculos sin perder vida', () => {
  const g = newGame();
  running(g);
  const p = g.player;
  p.jump = 1; p.jumpMax = 1;
  const e = g._makeEntity('tank', p.lane, p.y);
  g.entities.push(e);
  g.update(0.016);
  assert.equal(g.lives, cfg.LIVES);
  assert.equal(e.flown, true);
});

test('motor: el scroll avanza siempre hacia adelante (sin retroceso)', () => {
  const g = newGame();
  running(g);
  let prev = g.lineOffset;
  for (let i = 0; i < 60; i++) {
    g.update(0.016);
    assert.ok(g.lineOffset > prev, 'el scroll retrocedió');
    prev = g.lineOffset;
  }
});

test('motor: árboles del mismo lado conservan separación al reciclar', () => {
  const g = newGame();
  running(g);
  for (let i = 0; i < 3000; i++) g.update(0.05);
  for (const side of ['left', 'right']) {
    const ys = g.scenery.filter(s => s.side === side).map(s => s.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) {
      assert.ok(ys[i] - ys[i - 1] >= 40, `árboles juntos en ${side}: ${ys[i - 1]}, ${ys[i]}`);
    }
  }
});

test('motor: tutorial tiene 11 pasos y cubre las mecánicas clave', () => {
  const g = newGame();
  g.state = 'tutorial';
  g._setupTutorial();
  assert.equal(g._tutorialSteps.length, 11);
  const text = g._tutorialSteps.map(s => s.hint).join(' ');
  for (const key of ['moneda', 'camión', 'cisterna', 'Bache', 'Escudo', 'Bonus', 'Rampa', 'Corazón']) {
    assert.ok(text.includes(key), `falta mecánica: ${key}`);
  }
});

test('motor: render dibuja sin lanzar errores', () => {
  const g = newGame();
  running(g);
  g._spawnPattern();
  assert.doesNotThrow(() => g.render());
  // parpadeo de intangibilidad tras un choque
  g.invuln = 1.2;
  assert.doesNotThrow(() => g.render());
});

test('motor: la velocidad aumenta con la distancia (sensación de aceleración)', () => {
  const g = newGame();
  running(g);
  const v0 = g.speed;
  for (let i = 0; i < 300; i++) g.update(1 / 60);
  assert.ok(g.speed > v0 + 30, `no acelera: ${v0} -> ${g.speed}`);
});

test('motor: rozar un obstáculo en carril contiguo suma combo sin quitar vida', () => {
  const g = newGame();
  running(g);
  const p = g.player;
  g.entities.push(g._makeEntity('truck', 2, p.y - 300));
  for (let i = 0; i < 120; i++) g.update(1 / 60);
  assert.equal(g.lives, cfg.LIVES);
  assert.equal(g.combo, 1);
  assert.ok(g.multiplier >= 1);
});

test('motor: hito cada 500 m (forzado) da bonus y aviso', () => {
  const g = newGame();
  running(g);
  g.nextMilestone = 100;
  g.distance = 90;
  const scoreBefore = g.score;
  g.update(0.05);
  assert.ok(g.messages.some(m => m.text.includes('m!')), 'sin aviso de hito');
  assert.ok(g.score > scoreBefore + 20, 'sin bonus de hito');
});

test('motor: el combo se reinicia al chocar', () => {
  const g = newGame();
  running(g);
  g._addCombo(); g._addCombo(); g._addCombo();
  assert.equal(g.multiplier, 2);
  const p = g.player;
  g.entities.push(g._makeEntity('truck', p.lane, p.y));
  g.update(0.016);
  assert.equal(g.combo, 0);
  assert.equal(g.multiplier, 1);
});

test('motor: al perder la última vida hay derrape hacia un árbol con humo antes del game over', () => {
  let over = null;
  const g = newGame({ onGameOver: (r) => { over = r; } });
  running(g);
  g.lives = 1;
  g.invuln = 0;
  const p = g.player;
  const x0 = p.x;
  g._handleCollision(g._makeEntity('truck', p.lane, p.y));
  assert.equal(g.state, 'wreck');
  assert.ok(g.wreck && g.wreck.tree, 'sin secuencia de derrape hacia un árbol');
  let maxSmoke = 0, maxDrift = 0;
  for (let i = 0; i < 150; i++) {
    g.update(1 / 60);
    if (g.wreck) {
      maxSmoke = Math.max(maxSmoke, g.wreck.smoke.length);
      maxDrift = Math.max(maxDrift, Math.abs(p.x - x0));
    }
  }
  assert.ok(maxSmoke > 5, 'sin humo durante el derrape');
  assert.ok(maxDrift > 60, `el coche no derrapó hacia el costado (${maxDrift.toFixed(1)}px)`);
  assert.equal(g.state, 'over');
  assert.ok(over && over.score >= 0, 'no se notificó el game over');
});

test('motor: la velocidad siempre es finita y respeta el tope', () => {
  const g = newGame();
  running(g);
  g.distance = 1e9;
  g.speed = 99999;
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  const cap = cfg.SPEED_CAP;
  assert.ok(Number.isFinite(g.speed), 'velocidad no finita');
  assert.ok(g.speed <= cap + 1e-6, `supera el tope: ${g.speed} > ${cap}`);
});

test('motor: dos camiones alineados siempre llevan una rampa por delante', () => {
  const g = newGame();
  running(g);
  g.distance = 9000; // dificultad > 0.3: permite 2 carriles bloqueados
  const originalRandom = Math.random;
  Math.random = () => 0; // fuerza 2 carriles, camiones y sin convoy extra
  try {
    g._spawnPattern();
  } finally {
    Math.random = originalRandom;
  }
  const trucks = g.entities.filter(e => e.type === 'truck' || e.type === 'tank');
  const lanesBlocked = new Set(trucks.map(e => e.lane));
  assert.equal(lanesBlocked.size, 2, 'se esperaban 2 carriles con camiones');
  const ramps = g.entities.filter(e => e.type === 'ramp');
  assert.equal(ramps.length, 1, 'falta la rampa antes de los camiones');
  const leadingTruckY = Math.min(...trucks.filter(e => e.lane === ramps[0].lane).map(e => e.y));
  assert.ok(ramps[0].y < leadingTruckY, 'la rampa debe estar por delante (más arriba) del primer camión');
});

test('motor: setSoundEnabled persiste la preferencia sin lanzar errores', () => {
  localStorage.clear();
  const g = newGame();
  assert.equal(g.soundEnabled, true);
  g.setSoundEnabled(false);
  assert.equal(g.soundEnabled, false);
  assert.equal(localStorage.getItem('rt_sound'), '0');
  const g2 = newGame();
  assert.equal(g2.soundEnabled, false);
  localStorage.clear();
});
