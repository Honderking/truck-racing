// Truck Racing - app glue (UI, economy, local demo, QvaPay hooks)
(function () {
  const cfg = window.RT_CONFIG;
  const $ = (id) => document.getElementById(id);

  const els = {
    score: $('score'), distance: $('distance'), lives: $('lives'), level: $('level'),
    overlay: $('overlay'), overlayCard: $('overlayCard'),
    btnLeft: $('btnLeft'), btnRight: $('btnRight'),
    btnPlay: $('btnPlay'), btnTutorial: $('btnTutorial'),
    creditCount: $('creditCount'),
    priceLabel: $('priceLabel'), monthRaces: $('monthRaces'), monthGross: $('monthGross'),
    monthOwner: $('monthOwner'), monthPool: $('monthPool'), prize1: $('prize1'), prize2: $('prize2'), prize3: $('prize3'),
    rankingList: $('rankingList'), modeBadge: $('modeBadge'),
    btnSound: $('btnSound')
  };

  let state = RTStore.load();
  let game = null;
  let pendingAction = null; // 'race' | 'tutorial'

  function money(n) { return '$' + Number(n).toFixed(2); }

  // Opciones SOLO dentro del menú (en modo juego no se muestran)
  function menuExtras() {
    const pool = state.paidRacesThisMonth * cfg.PRICE_PER_RACE * cfg.POOL_SHARE;
    const ranking = state.ranking.length
      ? state.ranking.map((r, i) => `<li>${i === 0 ? '🥇 ' : i === 1 ? '🥈 ' : i === 2 ? '🥉 ' : ''}${r.name} — ${r.score} pts</li>`).join('')
      : '<li class="muted">Aún no hay carreras este mes. Sé el primero.</li>';
    return `
      <details class="menu-details">
        <summary>Cómo se juega</summary>
        <ul class="bullets">
          <li>Desliza el dedo a la izquierda o derecha para cambiar de carril.</li>
          <li>Esquiva camiones, cisternas y obras; los baches te quitan puntos y velocidad.</li>
          <li>Recoge <span class="dot dot-shield"></span> escudo, <span class="dot dot-boost"></span> bonus, <span class="dot dot-coin"></span> monedas, <span class="dot dot-ramp"></span> rampas y <span class="dot dot-heart"></span> corazones.</li>
          <li><strong>Roce y combo:</strong> pasar pegado a un obstáculo o encadenar recogidas sube el multiplicador (hasta x5).</li>
          <li>La velocidad y la dificultad suben con la distancia. Cada 500 m hay bonus.</li>
        </ul>
      </details>
      <details class="menu-details">
        <summary>Bolsa mensual (50/50)</summary>
        <div class="pool-grid">
          <div class="pool-box"><span>Carreras</span><strong>${state.paidRacesThisMonth}</strong></div>
          <div class="pool-box"><span>Recaudado</span><strong>${money(state.paidRacesThisMonth * cfg.PRICE_PER_RACE)}</strong></div>
          <div class="pool-box"><span>Tu parte</span><strong>${money(state.paidRacesThisMonth * cfg.PRICE_PER_RACE * cfg.OWNER_SHARE)}</strong></div>
          <div class="pool-box highlight"><span>Bolsa premios</span><strong>${money(pool)}</strong></div>
        </div>
        <div class="prize-split">
          <div><span>1.º</span><strong>${money(pool * cfg.PRIZE_SPLIT[0])}</strong></div>
          <div><span>2.º</span><strong>${money(pool * cfg.PRIZE_SPLIT[1])}</strong></div>
          <div><span>3.º</span><strong>${money(pool * cfg.PRIZE_SPLIT[2])}</strong></div>
        </div>
      </details>
      <details class="menu-details">
        <summary>Ranking del mes</summary>
        <ol class="ranking">${ranking}</ol>
      </details>
    `;
  }

  function refreshEconomy() {
    const races = state.paidRacesThisMonth;
    const gross = races * cfg.PRICE_PER_RACE;
    const owner = gross * cfg.OWNER_SHARE;
    const pool = gross * cfg.POOL_SHARE;
    els.creditCount.textContent = String(state.credits);
    els.priceLabel.textContent = money(cfg.PRICE_PER_RACE);
    els.monthRaces.textContent = String(races);
    els.monthGross.textContent = money(gross);
    els.monthOwner.textContent = money(owner);
    els.monthPool.textContent = money(pool);
    els.prize1.textContent = money(pool * cfg.PRIZE_SPLIT[0]);
    els.prize2.textContent = money(pool * cfg.PRIZE_SPLIT[1]);
    els.prize3.textContent = money(pool * cfg.PRIZE_SPLIT[2]);
  }

  function refreshRanking() {
    const list = els.rankingList;
    list.innerHTML = '';
    if (!state.ranking.length) {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = 'Aún no hay carreras este mes. Sé el primero.';
      list.appendChild(li);
      return;
    }
    state.ranking.forEach((r, i) => {
      const li = document.createElement('li');
      const medal = i === 0 ? '🥇 ' : i === 1 ? '🥈 ' : i === 2 ? '🥉 ' : '';
      li.textContent = `${medal}${r.name} — ${r.score} pts`;
      list.appendChild(li);
    });
  }

  function showOverlay(html) {
    els.overlayCard.innerHTML = html;
    els.overlay.classList.remove('hidden');
    document.body.classList.add('menu-open');
    document.body.classList.remove('playing');
  }
  function hideOverlay() {
    els.overlay.classList.add('hidden');
    document.body.classList.remove('menu-open');
    document.body.classList.add('playing');
  }

  function showHome() {
    const pool = state.paidRacesThisMonth * cfg.PRICE_PER_RACE * cfg.POOL_SHARE;
    showOverlay(`
      <img class="menu-logo" src="assets/logo.svg" alt="Truck Racing" />
      <p class="micro" style="margin:0 0 6px;color:#93c5fd;letter-spacing:.5px;font-weight:700;">MINI-APP QVAPAY · 1 JUGADOR</p>
      <h1>Truck Racing</h1>
      <p>Esquiva camiones, cisternas, baches y zonas de construcción. Sobrevive y haz el mejor puntaje.</p>
      <div class="stats">
        <div class="stat"><span>Precio por carrera</span><strong>${money(cfg.PRICE_PER_RACE)}</strong></div>
        <div class="stat"><span>Bolsa del mes</span><strong>${money(pool)}</strong></div>
        <div class="stat"><span>Tu mejor puntaje</span><strong>${state.bestScore} pts</strong></div>
        <div class="stat"><span>Créditos</span><strong>${state.credits}</strong></div>
      </div>
      <div class="row">
        <button class="btn secondary" id="ovTutorial">Tutorial gratis</button>
        <button class="btn primary" id="ovPlay">Correr (${money(cfg.PRICE_PER_RACE)})</button>
      </div>
      <p class="micro">50% para ti · 50% bolsa (60/30/10). Sin aportes externos.</p>
      ${menuExtras()}
    `);
    bindOverlayButtons();
  }

  function bindOverlayButtons() {
    const t = document.getElementById('ovTutorial');
    const p = document.getElementById('ovPlay');
    const r = document.getElementById('ovRetry');
    const h = document.getElementById('ovHome');
    const pay = document.getElementById('ovPay');
    if (t) t.onclick = () => startTutorial();
    if (p) p.onclick = () => requestRace();
    if (r) r.onclick = () => requestRace();
    if (h) h.onclick = () => showHome();
    if (pay) pay.onclick = () => doPayAndStart();
  }

  function showPaywall() {
    showOverlay(`
      <p class="micro" style="margin:0 0 6px;color:#fbbf24;font-weight:700;">SE NECESITA 1 CRÉDITO</p>
      <h1>Entrar a la carrera</h1>
      <p>Cada carrera cuesta <strong>${money(cfg.PRICE_PER_RACE)} USD</strong>. El 50% va a la bolsa mensual de premios y el 50% al creador. <strong>No se aportan fondos externos.</strong></p>
      <div class="stats">
        <div class="stat"><span>Precio</span><strong>${money(cfg.PRICE_PER_RACE)}</strong></div>
        <div class="stat"><span>Bolsa del mes</span><strong>${money(state.paidRacesThisMonth * cfg.PRICE_PER_RACE * cfg.POOL_SHARE)}</strong></div>
      </div>
      <div class="row">
        <button class="btn secondary" id="ovTutorial">Tutorial gratis</button>
        <button class="btn primary" id="ovPay">Pagar ${money(cfg.PRICE_PER_RACE)} y correr</button>
      </div>
      <p class="micro">${cfg.MODE === 'local' ? 'Demo local: el pago se simula y suma a la bolsa local.' : 'El pago se confirma por webhook de QvaPay.'}</p>
      ${menuExtras()}
    `);
    bindOverlayButtons();
  }

  function startTutorial() {
    hideOverlay();
    game.start('tutorial');
  }

  async function requestRace() {
    if (state.credits > 0) {
      startRace();
      return;
    }
    showPaywall();
  }

  async function doPayAndStart() {
    // Modo local: simulamos un pago confirmado. Modo qvapay: factura + payInvoice + confirmación por webhook.
    if (cfg.MODE === 'qvapay') {
      try {
        showOverlay(`<h1>Procesando pago...</h1><p>Confirma el pago en QvaPay. Acreditamos la carrera cuando el webhook lo confirme.</p>`);
        const res = await RTQvaPay.buyRaceCredit();
        if (!res.ok) {
          showOverlay(`<h1>Pago no confirmado</h1><p>No se pudo confirmar el pago (${res.reason || 'error'}). Si ya pagaste, se acreditará al confirmarse el webhook.</p><div class="row"><button class="btn secondary" id="ovHome">Volver</button></div>`);
          bindOverlayButtons();
          return;
        }
        // el backend ya acreditó el crédito; reflejamos localmente
        state.credits = (res.credits != null) ? res.credits : (state.credits + 1);
        state.paidRacesThisMonth += 1;
        RTStore.save(state);
        refreshEconomy();
        startRace();
      } catch (err) {
        console.error(err);
        showOverlay(`<h1>Error de pago</h1><p>${String(err.message || err)}</p><div class="row"><button class="btn secondary" id="ovHome">Volver</button></div>`);
        bindOverlayButtons();
      }
      return;
    }

    // Demo local: "pago" simulado
    state = RTStore.addCredit(state, 1);
    refreshEconomy();
    startRace();
  }

  function startRace() {
    if (state.credits <= 0) { showPaywall(); return; }
    const used = RTStore.useCredit(state);
    if (!used) { showPaywall(); return; }
    refreshEconomy();
    hideOverlay();
    game.start('race');
  }

  function onHud(h) {
    els.score.textContent = String(h.score);
    els.distance.textContent = h.distance + ' m';
    // Vidas como corazones: ❤️ llenos + 🤍 vacíos
    els.lives.textContent = '❤️'.repeat(h.lives) + '🤍'.repeat(Math.max(0, cfg.LIVES - h.lives));
    els.level.textContent = h.level;
  }

  function onGameOver(result) {
    if (result.mode === 'tutorial') {
      showOverlay(`
        <h1>¡Tutorial completado!</h1>
        <p>Ya sabes esquivar, recoger potenciadores y usar rampas. ¿Listo para correr de verdad?</p>
        <div class="stats">
          <div class="stat"><span>Puntos</span><strong>${result.score}</strong></div>
          <div class="stat"><span>Distancia</span><strong>${result.distance} m</strong></div>
        </div>
        <div class="row">
          <button class="btn secondary" id="ovHome">Inicio</button>
          <button class="btn primary" id="ovPlay">Correr (${money(cfg.PRICE_PER_RACE)})</button>
        </div>
        ${menuExtras()}
      `);
      bindOverlayButtons();
      return;
    }

    // Guardar puntaje (local). En producción: POST al backend para validar.
    const name = playerName();
    const isRecord = result.score > state.bestScore;
    state = RTStore.submitScore(state, { name, score: result.score, date: new Date().toISOString() });
    refreshRanking();

    const place = state.ranking.findIndex(r => r.score === result.score && r.name === name) + 1;
    const placeText = place > 0 ? `Posición en ranking local: #${place}` : '';
    showOverlay(`
      <p class="micro" style="margin:0 0 6px;color:#f87171;font-weight:700;">CARRERA TERMINADA</p>
      <h1>${result.score} puntos</h1>
      ${isRecord ? '<p class="new-record">¡Nuevo récord personal!</p>' : `<p>${placeText}</p>`}
      <div class="stats">
        <div class="stat"><span>Puntos</span><strong>${result.score}</strong></div>
        <div class="stat"><span>Distancia</span><strong>${result.distance} m</strong></div>
        <div class="stat"><span>Mejor puntaje</span><strong>${state.bestScore}</strong></div>
        <div class="stat"><span>Créditos</span><strong>${state.credits}</strong></div>
      </div>
      <div class="row">
        <button class="btn secondary" id="ovHome">Inicio</button>
        <button class="btn primary" id="ovRetry">${state.credits > 0 ? 'Correr otra vez' : `Pagar ${money(cfg.PRICE_PER_RACE)} y correr`}</button>
      </div>
      ${menuExtras()}
    `);
    bindOverlayButtons();
  }

  function playerName() {
    // En producción usar el nombre verificado por QvaPay (init_data validado en backend)
    return localStorage.getItem('rt_player_name') || 'Tú';
  }

  function wireControls() {
    // Botones táctiles: respuesta inmediata al toque (pointerdown) y repetición al mantener
    function holdButton(el, fn) {
      let repeat = null;
      let delay = null;
      const stop = () => {
        if (delay) { clearTimeout(delay); delay = null; }
        if (repeat) { clearInterval(repeat); repeat = null; }
        el.classList.remove('pressed');
      };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.classList.add('pressed');
        fn();
        delay = setTimeout(() => { repeat = setInterval(fn, 220); }, 320);
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => el.addEventListener(ev, stop));
      // Evitar el click fantasma posterior al pointer en Android
      el.addEventListener('click', (e) => e.preventDefault());
    }
    holdButton(els.btnLeft, () => game.move(-1));
    holdButton(els.btnRight, () => game.move(1));

    els.btnPlay.addEventListener('click', () => requestRace());
    els.btnTutorial.addEventListener('click', () => startTutorial());

    // Sonido (sintetizado en el motor): botón flotante sobre el canvas
    if (els.btnSound && game) {
      const syncSound = () => {
        const on = !!game.soundEnabled;
        els.btnSound.textContent = on ? '🔊' : '🔇';
        els.btnSound.setAttribute('aria-pressed', String(on));
        els.btnSound.classList.toggle('muted', !on);
      };
      els.btnSound.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        game.setSoundEnabled(!game.soundEnabled);
        syncSound();
      });
      syncSound();
    }

    // El deslizamiento táctil ya está en el motor (RTGame._bindInput)

    // Evitar scroll con flechas/espacio durante el juego
    window.addEventListener('keydown', (e) => {
      if (['ArrowLeft','ArrowRight',' ','ArrowUp','ArrowDown'].includes(e.key)) e.preventDefault();
    }, { passive: false });
  }

  async function init() {
    els.modeBadge.textContent = 'Modo: ' + cfg.MODE;
    refreshEconomy();
    refreshRanking();

    game = new RTGame(document.getElementById('game'), { onHud, onGameOver });
    wireControls();
    showHome();

    // QvaPay context (si corre dentro de la mini-app)
    const ctx = await RTQvaPay.safeGetContext();
    if (ctx.inMiniApp) {
      els.modeBadge.textContent = 'Modo: QvaPay' + (cfg.MODE === 'local' ? ' (demo)' : '');
      console.log('QvaPay context', ctx);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
