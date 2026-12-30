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
load('skins.js');
load('storage.js');
load('qvapay.js');
load('game.js');

const cfg = window.RT_CONFIG;
const Skins = window.RTSkins;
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

test('storage: monedas locales, compra y equipamiento de skins persisten', () => {
  localStorage.clear();
  let s = Store.load();
  assert.equal(s.coins, 0);
  assert.deepEqual(s.ownedSkins.truck, ['classic']);
  assert.equal(s.equippedSkins.truck, 'classic');
  s = Store.addCoins(s, 10);
  Store.addCoins(s, -5); // los negativos se ignoran
  assert.equal(s.coins, 10);
  const price = Skins.price('truck', 'fire');
  assert.ok(price > 10, 'la skin de prueba debe costar más de 10 monedas');
  assert.equal(Store.buySkin(s, 'truck', 'fire', price), false, 'no debe comprar sin monedas');
  assert.equal(s.coins, 10);
  assert.deepEqual(s.ownedSkins.truck, ['classic']);
  Store.addCoins(s, price - s.coins + 3);
  assert.equal(s.coins, price + 3);
  assert.equal(Store.buySkin(s, 'truck', 'fire', price), true);
  assert.equal(s.coins, 3);
  assert.equal(s.equippedSkins.truck, 'fire');
  assert.equal(Store.buySkin(s, 'truck', 'fire', price), false, 'no se compra dos veces');
  // Persistencia en localStorage
  const loaded = Store.load();
  assert.equal(loaded.coins, 3);
  assert.ok(loaded.ownedSkins.truck.includes('fire'));
  assert.equal(loaded.equippedSkins.truck, 'fire');
  // Equipar comprado / rechazar no comprado / categoría inválida
  assert.equal(Store.equipSkin(s, 'truck', 'classic'), true);
  assert.equal(Store.load().equippedSkins.truck, 'classic');
  assert.equal(Store.equipSkin(s, 'truck', 'gold'), false);
  assert.equal(Store.buySkin(s, 'nope', 'x', 0), false);
  assert.equal(Store.equipSkin(s, 'nope', 'x'), false);
  // Todas las categorías del catálogo se pueden comprar con sus monedas
  for (const cat of Skins.CATEGORY_ORDER) {
    const paid = Skins.items(cat).find(it => it.price > 0 && !s.ownedSkins[cat].includes(it.id));
    if (!paid) continue;
    const add = paid.price - s.coins;
    if (add > 0) Store.addCoins(s, add);
    assert.equal(Store.buySkin(s, cat, paid.id, paid.price), true, `no compró ${cat}/${paid.id}`);
    assert.equal(Store.load().equippedSkins[cat], paid.id);
  }
});

test('storage: estado antiguo sin monedero ni skins se migra y sanea valores inválidos', () => {
  localStorage.clear();
  const month = new Date().toISOString().slice(0, 7);
  localStorage.setItem('truckracing_state_v1', JSON.stringify({
    month, credits: 2, paidRacesThisMonth: 3, bestScore: 50, ranking: []
  }));
  let s = Store.load();
  assert.equal(s.credits, 2);
  assert.equal(s.bestScore, 50);
  assert.equal(s.coins, 0);
  assert.equal(s.equippedSkins.truck, 'classic');
  assert.deepEqual(s.ownedSkins.style, ['classic']);
  // Basura / negativos / skins no poseídas
  localStorage.setItem('truckracing_state_v1', JSON.stringify({
    month, credits: 0, coins: -40,
    ownedSkins: { truck: ['classic', 'fire'], road: 'roto' },
    equippedSkins: { truck: 'gold', road: 'sunset' }
  }));
  s = Store.load();
  assert.equal(s.coins, 0);
  assert.equal(s.equippedSkins.truck, 'classic', 'no puede equipar una skin no poseída');
  assert.equal(s.equippedSkins.road, 'classic');
  assert.deepEqual(s.ownedSkins.road, ['classic']);
  assert.deepEqual(s.ownedSkins.truck, ['classic', 'fire']);
});

test('catálogo de skins: todas las categorías tienen clásica gratis y precios válidos', () => {
  assert.deepEqual(Skins.CATEGORY_ORDER, ['truck', 'road', 'traffic', 'style']);
  for (const cat of Skins.CATEGORY_ORDER) {
    const items = Skins.items(cat);
    assert.ok(items.length >= 3, `${cat} tiene pocos skins`);
    const classic = items.find(it => it.id === 'classic');
    assert.ok(classic, `${cat} sin skin clásica`);
    assert.equal(classic.price, 0);
    const ids = new Set();
    for (const it of items) {
      assert.ok(it.id && !ids.has(it.id), `id duplicado/vacío en ${cat}`);
      ids.add(it.id);
      assert.ok(it.name && it.desc, `skin incompleta en ${cat}/${it.id}`);
      assert.ok(Number.isFinite(it.price) && it.price >= 0, `precio inválido en ${cat}/${it.id}`);
    }
    assert.equal(Skins.get(cat, 'no-existe').id, 'classic', 'desconocido debe caer a clásica');
    assert.equal(Skins.price(cat, 'no-existe'), Infinity);
  }
  // La clásica conserva exactamente los colores originales del juego
  assert.deepEqual(Skins.get('truck', 'classic').body, ['#7dd3fc', '#3b82f6', '#1d4ed8']);
  assert.deepEqual(Skins.get('road', 'classic').asphalt, ['#343a44', '#555d69', '#343a44']);
  assert.equal(Skins.get('road', 'classic').edgeA, '#facc15');
  assert.equal(Skins.get('road', 'classic').edgeB, '#1f2937');
  assert.equal(Skins.get('traffic', 'classic').trucks.length, 4);
  assert.equal(Skins.get('traffic', 'classic').tanks.length, 3);
});

test('integración: index.html carga skins.js antes del motor y expone la tienda y el monedero', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scripts = ['js/config.js', 'js/skins.js', 'js/storage.js', 'js/qvapay.js', 'js/game.js', 'js/app.js'];
  let prev = -1;
  for (const s of scripts) {
    const idx = html.indexOf(`src="${s}"`);
    assert.ok(idx >= 0, `falta el script ${s}`);
    assert.ok(idx > prev, `${s} está fuera de orden`);
    prev = idx;
  }
  for (const id of ['coinCount', 'coinCountSide', 'btnShop', 'btnSound', 'overlayCard']) {
    assert.ok(html.includes(`id="${id}"`), `falta #${id} en index.html`);
  }
  const css = fs.readFileSync(path.join(ROOT, 'css', 'styles.css'), 'utf8');
  for (const cls of ['.coin-pill', '.shop-card', '.shop-tabs', '.shop-item', '.shop-buy']) {
    assert.ok(css.includes(cls), `falta el estilo ${cls}`);
  }
  const app = fs.readFileSync(path.join(JS, 'app.js'), 'utf8');
  assert.ok(app.includes('addCoins') && app.includes('buySkin') && app.includes('equipSkin'), 'app.js no usa la economía de skins');
  assert.ok(app.includes('showShop'), 'app.js no define la tienda');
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

test('motor: tras el bache la velocidad se recupera poco a poco, sin subida brusca', () => {
  const g = newGame();
  running(g);
  g.distance = 6000; // crucero más alto para notar el efecto
  g.speed = Math.min(cfg.MAX_SPEED, cfg.BASE_SPEED + g.distance * cfg.SPEED_RAMP);
  const p = g.player;
  g.entities.push(g._makeEntity('pothole', p.lane, p.y));
  g.update(1 / 60); // pisa el bache
  assert.ok(p.slow > 0, 'debe activarse la frenada del bache');
  assert.ok(p.speedRecover > 0, 'debe quedar pendiente la recuperación gradual');
  assert.equal(g.lives, cfg.LIVES);
  g.entities = [];
  const targetNow = () => Math.min(cfg.MAX_SPEED, cfg.BASE_SPEED + g.distance * cfg.SPEED_RAMP);
  // Avanzar hasta que termine la frenada del bache
  let guard = 0;
  while (p.slow > 0 && guard++ < 300) g.update(1 / 60);
  assert.equal(p.slow, 0, 'la frenada debe terminar');
  const cruise = targetNow();
  assert.ok(g.speed < cruise - 100, `la velocidad debe seguir baja al acabar la frenada (${g.speed.toFixed(0)} vs ${cruise.toFixed(0)})`);
  // Primeros 0.5 s de recuperación: subida suave, sin salto, y aún lejos del crucero
  let prev = g.speed, maxStep = 0;
  for (let i = 0; i < 30; i++) {
    g.update(1 / 60);
    const step = g.speed - prev;
    maxStep = Math.max(maxStep, step);
    assert.ok(step >= -0.01, 'la velocidad no debería bajar durante la recuperación');
    prev = g.speed;
  }
  assert.ok(maxStep < 8, `subida demasiado brusca tras el bache: ${maxStep.toFixed(1)} px/s en un frame`);
  const afterHalf = targetNow();
  assert.ok(g.speed < afterHalf - 80, `tras 0.5 s aún debe estar recuperándose (${g.speed.toFixed(0)} vs ${afterHalf.toFixed(0)})`);
  // Al terminar la recuperación vuelve cerca de la velocidad de crucero
  guard = 0;
  while (p.speedRecover > 0 && guard++ < 600) g.update(1 / 60);
  assert.equal(p.speedRecover, 0);
  for (let i = 0; i < 90; i++) g.update(1 / 60);
  const expected = targetNow();
  assert.ok(Math.abs(g.speed - expected) < 25, `no recuperó la velocidad: ${g.speed.toFixed(0)} vs ${expected.toFixed(0)}`);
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

// ------------------------------------------- potenciadores sin apilarse
function overlapsY(a, b, pad = 0) {
  return Math.abs(a.y - b.y) < (a.h + b.h) / 2 + pad;
}

test('motor: _placePickup nunca apila potenciadores en el mismo carril', () => {
  const g = newGame();
  running(g);
  const coin = g._placePickup('coin', 1, -150);
  const shield = g._placePickup('shield', 1, -150); // mismo sitio: debe desplazarse
  const heart = g._placePickup('heart', 1, coin.y); // encima de la moneda: debe desplazarse
  const boost = g._placePickup('boost', 1, shield.y - 4); // casi encima del escudo
  const list = [coin, shield, heart, boost];
  assert.equal(g.entities.length, 4);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      assert.ok(!overlapsY(list[i], list[j]),
        `${list[i].type}@${list[i].y.toFixed(1)} se apila con ${list[j].type}@${list[j].y.toFixed(1)}`);
    }
  }
  // No debe desplazar potenciadores de otros carriles (no se solapan horizontalmente)
  const otherLane = g._placePickup('coin', 0, coin.y);
  assert.equal(otherLane.y, coin.y);
});

test('motor: _spawnPattern no coloca potenciadores encima de otros ni de obstáculos', () => {
  const g = newGame();
  running(g);
  const originalRandom = Math.random;
  let seed = 20261230;
  Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pickupTypes = ['shield', 'boost', 'ramp', 'coin', 'heart'];
  try {
    for (let i = 0; i < 500; i++) {
      g.distance = (i % 50) * 400; // recorre todo el rango de dificultad
      g.entities = [];
      g._spawnPattern();
      const pickups = g.entities.filter(e => pickupTypes.includes(e.type));
      const obstacles = g.entities.filter(e => g._isObstacle(e));
      for (let a = 0; a < pickups.length; a++) {
        for (let b = a + 1; b < pickups.length; b++) {
          const p = pickups[a], q = pickups[b];
          if (p.lane !== q.lane) continue;
          assert.ok(!overlapsY(p, q, 1),
            `potenciadores apilados (iter ${i}): ${p.type}@${p.y.toFixed(1)} y ${q.type}@${q.y.toFixed(1)} carril ${p.lane}`);
        }
        for (const o of obstacles) {
          if (pickups[a].lane !== o.lane) continue;
          assert.ok(!overlapsY(pickups[a], o, 1),
            `potenciador sobre obstáculo (iter ${i}): ${pickups[a].type}@${pickups[a].y.toFixed(1)} y ${o.type}@${o.y.toFixed(1)} carril ${o.lane}`);
        }
      }
    }
  } finally {
    Math.random = originalRandom;
  }
});

// ------------------------------------------------ monedas y skins en motor
test('motor: recoger monedas suma al monedero de la carrera y viaja en HUD y game over', () => {
  let hud = null, over = null;
  const g = newGame({ onHud: (h) => { hud = h; }, onGameOver: (r) => { over = r; } });
  running(g);
  const p = g.player;
  g.entities.push(g._makeEntity('coin', p.lane, p.y));
  g.update(1 / 60);
  assert.equal(g.runCoins, 1);
  assert.ok(hud && hud.coins === 1, 'el HUD debe incluir las monedas de la carrera');
  g.entities.push(g._makeEntity('coin', p.lane, p.y));
  g.update(1 / 60);
  assert.equal(g.runCoins, 2);
  // Al terminar la carrera (última vida) se informa el total para guardarlo
  g.lives = 1;
  g.invuln = 0;
  g._handleCollision(g._makeEntity('truck', p.lane, p.y));
  for (let i = 0; i < 200 && g.state !== 'over'; i++) g.update(1 / 60);
  assert.equal(g.state, 'over');
  assert.ok(over, 'no se notificó el game over');
  assert.equal(over.coins, 2);
  // El contador de la carrera se reinicia en la siguiente
  g.reset();
  assert.equal(g.runCoins, 0);
});

test('motor: setSkins aplica el catálogo, cae a clásica si no existe y renderiza todas las skins', () => {
  const g = newGame();
  assert.equal(g.skins.truck.id, 'classic');
  assert.equal(g.skins.road.id, 'classic');
  assert.equal(g.skins.traffic.id, 'classic');
  assert.equal(g.skins.style.id, 'classic');
  // Valores desconocidos o ausentes → skin clásica original
  g.setSkins({ truck: 'no-existe', road: null, traffic: undefined, style: '???' });
  assert.equal(g.skins.truck.id, 'classic');
  assert.equal(g.skins.road.id, 'classic');
  assert.equal(g.skins.traffic.id, 'classic');
  assert.equal(g.skins.style.id, 'classic');
  // Cada skin del catálogo se puede equipar y dibujar sin errores
  for (const cat of Skins.CATEGORY_ORDER) {
    for (const it of Skins.items(cat)) {
      const eq = { ...Skins.DEFAULT_EQUIPPED, [cat]: it.id };
      g.setSkins(eq);
      assert.equal(g.skins[cat].id, it.id, `${cat}/${it.id} no se aplicó`);
      running(g);
      g._spawnPattern();
      g.invuln = 1;
      g.runCoins = 3;
      g.combo = 2; g.multiplier = 2; g.comboTimer = 2;
      assert.doesNotThrow(() => g.render(), `render falló con ${cat}/${it.id}`);
    }
  }
});
