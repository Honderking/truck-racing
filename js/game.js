// Truck Racing - game engine (canvas, top-down, 3 lanes)
(function () {
  const cfg = window.RT_CONFIG;

  const TYPES = {
    TRUCK: 'truck',
    TANK: 'tank',
    CONE: 'cone',
    POTHOLE: 'pothole',
    SHIELD: 'shield',
    BOOST: 'boost',
    RAMP: 'ramp',
    COIN: 'coin',
    HEART: 'heart'
  };

  // Paleta única del juego (coherente con el logo y la UI: azul/violeta/cian + acentos)
  const PALETTE = {
    cyan: '#22d3ee',
    blue: '#3b82f6',
    violet: '#a78bfa',
    pink: '#f472b6',
    amber: '#fbbf24',
    red: '#ef4444',
    green: '#22c55e'
  };
  const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

  function laneX(lane, road) {
    return road.x + road.laneW * lane + road.laneW / 2;
  }

  function rand(min, max) { return Math.random() * (max - min) + min; }
  function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  class Game {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.opts = opts || {};
      this.w = canvas.width;
      this.h = canvas.height;
      this.onHud = opts.onHud || function () {};
      this.onGameOver = opts.onGameOver || function () {};
      this.setSkins(opts.equippedSkins || {});
      this.state = 'idle'; // idle | running | paused | over | tutorial
      this.soundEnabled = true;
      try { this.soundEnabled = localStorage.getItem('rt_sound') !== '0'; } catch (e) { /* sin storage */ }
      this._audio = null;
      this.reset();
      this._bindInput();
      this._lastTs = 0;
      this._raf = null;
      this.loop = this.loop.bind(this);
    }

    // ------------------------------------------------------------ skins (catálogo local en js/skins.js)
    setSkins(equipped) {
      const lib = window.RTSkins;
      const eq = Object.assign({ truck: 'classic', road: 'classic', traffic: 'classic', style: 'classic' }, equipped || {});
      this.equippedSkins = eq;
      if (!lib) { this.skins = null; return null; }
      this.skins = {
        truck: lib.get('truck', eq.truck),
        road: lib.get('road', eq.road),
        traffic: lib.get('traffic', eq.traffic),
        style: lib.get('style', eq.style)
      };
      return this.skins;
    }

    // ------------------------------------------------------------ audio (WebAudio sintetizado, sin assets)
    _initAudio() {
      if (!this.soundEnabled) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        if (!this._audio) {
          const ac = new AC();
          const master = ac.createGain();
          master.gain.value = 0.85;
          master.connect(ac.destination);
          const osc = ac.createOscillator();
          osc.type = 'sawtooth';
          const osc2 = ac.createOscillator();
          osc2.type = 'triangle';
          const flt = ac.createBiquadFilter();
          flt.type = 'lowpass';
          flt.frequency.value = 420;
          const eng = ac.createGain();
          eng.gain.value = 0;
          osc.connect(flt); osc2.connect(flt);
          flt.connect(eng); eng.connect(master);
          osc.start(); osc2.start();
          this._audio = { ac, master, osc, osc2, flt, eng };
        }
        if (this._audio.ac.state === 'suspended') this._audio.ac.resume();
      } catch (e) { this._audio = null; }
    }

    _updateEngine() {
      const a = this._audio;
      if (!a) return;
      const ratio = clamp((this.speed - cfg.BASE_SPEED) / (cfg.MAX_SPEED - cfg.BASE_SPEED), 0, 1);
      const active = this.state === 'running' || this.state === 'tutorial';
      const t = a.ac.currentTime;
      const freq = 58 + ratio * 86;
      a.osc.frequency.setTargetAtTime(freq, t, 0.08);
      a.osc2.frequency.setTargetAtTime(freq * 0.5, t, 0.08);
      a.flt.frequency.setTargetAtTime(280 + ratio * 980, t, 0.1);
      a.eng.gain.setTargetAtTime(active && this.soundEnabled ? 0.03 + ratio * 0.035 : 0, t, 0.12);
    }

    _sfx(name) {
      const a = this._audio;
      if (!a || !this.soundEnabled || a.ac.state !== 'running') return;
      const ac = a.ac, t0 = ac.currentTime;
      const tone = (f0, f1, dur, type, vol, delay) => {
        const o = ac.createOscillator(), g = ac.createGain();
        const t = t0 + (delay || 0);
        o.type = type || 'sine';
        o.frequency.setValueAtTime(f0, t);
        if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(a.master);
        o.start(t); o.stop(t + dur + 0.03);
      };
      const noise = (dur, vol, cutoff) => {
        const len = Math.max(1, Math.floor(ac.sampleRate * dur));
        const buf = ac.createBuffer(1, len, ac.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ac.createBufferSource();
        src.buffer = buf;
        const f = ac.createBiquadFilter();
        f.type = 'lowpass'; f.frequency.value = cutoff || 900;
        const g = ac.createGain();
        g.gain.setValueAtTime(vol, t0);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(f); f.connect(g); g.connect(a.master);
        src.start(t0);
      };
      switch (name) {
        case 'lane': tone(520, 700, 0.07, 'triangle', 0.05); break;
        case 'coin': tone(1046, 1046, 0.07, 'square', 0.045); tone(1568, 1568, 0.11, 'square', 0.045, 0.06); break;
        case 'shield': tone(392, 784, 0.22, 'sine', 0.08); tone(588, 1176, 0.24, 'triangle', 0.04, 0.04); break;
        case 'boost': tone(523, 784, 0.09, 'square', 0.05); tone(659, 1046, 0.1, 'square', 0.05, 0.07); tone(784, 1568, 0.14, 'square', 0.05, 0.14); break;
        case 'ramp': tone(220, 880, 0.34, 'sawtooth', 0.055); tone(440, 1320, 0.3, 'triangle', 0.04, 0.06); break;
        case 'heart': tone(523, 523, 0.1, 'sine', 0.07); tone(659, 659, 0.1, 'sine', 0.07, 0.09); tone(784, 784, 0.18, 'sine', 0.07, 0.18); break;
        case 'near': tone(880, 1320, 0.07, 'sine', 0.035); break;
        case 'combo': tone(659, 988, 0.1, 'triangle', 0.055); tone(988, 1319, 0.14, 'triangle', 0.055, 0.08); break;
        case 'milestone': tone(784, 784, 0.09, 'triangle', 0.05); tone(1047, 1047, 0.16, 'triangle', 0.05, 0.09); break;
        case 'pothole': noise(0.18, 0.11, 420); tone(120, 60, 0.16, 'sine', 0.09); break;
        case 'crash': noise(0.32, 0.2, 1400); tone(160, 48, 0.28, 'sawtooth', 0.1); break;
        case 'over': tone(392, 196, 0.5, 'triangle', 0.08); tone(294, 147, 0.6, 'sine', 0.06, 0.12); break;
        case 'tutorial': tone(523, 523, 0.09, 'triangle', 0.05); tone(784, 784, 0.16, 'triangle', 0.05, 0.09); break;
      }
    }

    setSoundEnabled(enabled) {
      this.soundEnabled = !!enabled;
      try { localStorage.setItem('rt_sound', this.soundEnabled ? '1' : '0'); } catch (e) { /* sin storage */ }
      if (this.soundEnabled) {
        this._initAudio();
        this._updateEngine();
        this._sfx('coin');
      } else if (this._audio) {
        this._audio.eng.gain.setTargetAtTime(0, this._audio.ac.currentTime, 0.05);
      }
      return this.soundEnabled;
    }

    reset() {
      const roadW = this.w * 0.78;
      this.road = {
        x: (this.w - roadW) / 2,
        w: roadW,
        laneW: roadW / cfg.LANES,
        lanes: cfg.LANES
      };
      const startX = laneX(1, { x: (this.w - roadW) / 2, laneW: roadW / cfg.LANES });
      this.player = {
        lane: 1,
        x: startX,
        targetX: startX,
        tilt: 0,
        bob: 0,
        trail: [],
        y: this.h - 120,
        w: 46,
        h: 78,
        moveCooldown: 0,
        shield: 0,
        jump: 0,
        jumpMax: cfg.JUMP_DURATION,
        jumpBoost: 0,
        slow: 0,
        speedRecover: 0 // tras el bache, tiempo restante de subida gradual de velocidad
      };
      this.entities = [];
      this.particles = [];
      this.scenery = [];
      this.score = 0;
      this.distance = 0; // in px, shown as meters
      this.lives = cfg.LIVES;
      this.heartDistanceMark = cfg.HEART_SPAWN_DISTANCE; // próximo intento de corazón
      this.speed = cfg.BASE_SPEED;
      this.spawnTimer = 0;
      this.spawnInterval = cfg.SPAWN_BASE_MS;
      this.lineOffset = 0;
      this.tutorialStep = 0;
      this.tutorialTimer = 0;
      this.tutorialLaneChanges = 0;
      this.tutorialPicked = false;
      this.tutorialHint = '';
      this.tutorialTarget = null;
      this.tutorialWait = 0;
      this.tutorialElapsedStep = 0;
      this._trailTimer = 0;
      this.messages = [];
      this.invuln = 0;
      this.wreck = null;
      this.runCoins = 0; // monedas recogidas en esta carrera (se guardan al terminar)
      this.combo = 0;
      this.comboTimer = 0;
      this.multiplier = 1;
      this.comboMax = 0;
      this._lastMult = 1;
      this.shake = 0;
      this.flash = 0;
      this.flashColor = '#ffffff';
      this.floaters = [];
      this.time = 0;
      this.nextMilestone = 5000; // cada 500 m
      this._lastHudKey = '';
      this._lastHudT = -1;
      this._initScenery();
    }

    _bindInput() {
      this._keyHandler = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); this.move(-1); }
        if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); this.move(1); }
        if (e.key === ' ' || e.key === 'Enter') {
          if (this.state === 'running') { /* no-op */ }
        }
      };
      window.addEventListener('keydown', this._keyHandler);

      // touch swipe: responde en cuanto se supera el umbral (no espera a soltar el dedo)
      let touchX = null, touchY = null;
      this.canvas.addEventListener('touchstart', (e) => {
        if (e.touches.length) { touchX = e.touches[0].clientX; touchY = e.touches[0].clientY; }
      }, { passive: true });
      this.canvas.addEventListener('touchmove', (e) => {
        if (touchX == null || !e.touches.length) return;
        const x = e.touches[0].clientX, y = e.touches[0].clientY;
        const dx = x - touchX, dy = y - (touchY == null ? y : touchY);
        if (Math.abs(dx) > 22 && Math.abs(dx) >= Math.abs(dy) * 0.8) {
          this.move(dx > 0 ? 1 : -1);
          touchX = x; touchY = y;
        }
      }, { passive: true });
      this.canvas.addEventListener('touchend', (e) => {
        if (touchX == null) return;
        const endX = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : touchX;
        const dx = endX - touchX;
        if (Math.abs(dx) > 25) this.move(dx > 0 ? 1 : -1);
        touchX = null; touchY = null;
      }, { passive: true });
    }

    move(dir) {
      if (this.state !== 'running' && this.state !== 'tutorial') return;
      const prev = this.player.lane;
      const next = clamp(this.player.lane + dir, 0, cfg.LANES - 1);
      if (next === prev) return;
      this.player.lane = next;
      this.player.targetX = laneX(next, this.road);
      this.player.tilt = dir * 0.55; // inclinación visual al cambiar de carril
      if (this.state === 'tutorial') this.tutorialLaneChanges += 1;
      this._spawnBurst(this.player.x, this.player.y + 34, dir < 0 ? '#93c5fd' : '#60a5fa', 10);
      this._spawnBurst(this.player.x, this.player.y + 34, '#e5e7eb', 6);
      this._sfx('lane');
    }

    // ------------------------------------------------------------ combo / feedback
    _addCombo() {
      this.combo += 1;
      this.comboMax = Math.max(this.comboMax || 0, this.combo);
      this.comboTimer = 4;
      this.multiplier = Math.min(5, 1 + Math.floor(this.combo / 3));
      if (this.multiplier > this._lastMult) {
        this._lastMult = this.multiplier;
        this._sfx('combo');
        this._addFloater(this.player.x, this.player.y - 76, `x${this.multiplier}`, PALETTE.amber, 24);
      }
      return this.multiplier;
    }

    _resetCombo() {
      this.combo = 0;
      this.comboTimer = 0;
      this.multiplier = 1;
      this._lastMult = 1;
    }

    _addFloater(x, y, text, color, size) {
      this.floaters.push({ x, y, text, color: color || '#ffffff', size: size || 16, life: 0.9, maxLife: 0.9 });
      if (this.floaters.length > 24) this.floaters.shift();
    }

    start(mode) {
      this.reset();
      this.mode = mode || 'race'; // 'race' | 'tutorial'
      this.state = mode === 'tutorial' ? 'tutorial' : 'running';
      this._lastTs = 0;
      if (mode === 'tutorial') {
        this.tutorialStep = 0;
        this.tutorialTimer = 0;
        this._setupTutorial();
      }
      this._initAudio();
      this._updateEngine();
      this._emitHud();
      if (!this._raf) this._raf = requestAnimationFrame(this.loop);
    }

    pause() {
      if (this.state === 'running') { this.state = 'paused'; this._updateEngine(); this._emitHud(); }
      else if (this.state === 'paused') { this.state = 'running'; this._lastTs = 0; this._updateEngine(); this._emitHud(); if (!this._raf) this._raf = requestAnimationFrame(this.loop); }
    }

    stop() { this.state = 'idle'; this._updateEngine(); }

    _initScenery() {
      // Árboles de autopista: 9 por lado con separación fija (nunca se superponen).
      this.scenery = [];
      const perSide = 9;
      this.treeGap = (this.h + 200) / perSide;
      for (const side of ['left', 'right']) {
        for (let i = 0; i < perSide; i++) {
          this.scenery.push({
            side,
            x: this._sceneryX(side),
            y: -100 + i * this.treeGap + rand(-4, 4),
            scale: rand(0.75, 1.05),
            treeType: Math.floor(Math.random() * 3),
            tone: Math.random()
          });
        }
      }
      this.roadSign = this._newRoadSign(-140 - rand(0, 160));
    }

    _newRoadSign(y) {
      const side = Math.random() < 0.5 ? 'left' : 'right';
      // Más separado del borde de la pista: las franjas rojo/blanco nunca lo tapan.
      const x = side === 'left'
        ? Math.max(30, this._sceneryX('left') - 14)
        : Math.min(this.w - 30, this._sceneryX('right') + 14);
      return {
        side,
        x,
        y,
        kind: Math.random() < 0.55 ? 'billboard' : 'traffic',
        variant: Math.floor(Math.random() * 6),
        scale: rand(0.85, 1.1)
      };
    }

    _sceneryX(side) {
      const r = this.road;
      if (side === 'left') return rand(10, Math.max(20, r.x - 22));
      return rand(Math.min(this.w - 20, r.x + r.w + 22), this.w - 10);
    }

    _spawnBurst(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const a = rand(0, Math.PI * 2);
        const sp = rand(20, 140);
        this.particles.push({
          x: x + rand(-8, 8),
          y: y + rand(-8, 8),
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - rand(10, 50),
          r: rand(2, 5),
          life: rand(0.25, 0.7),
          maxLife: 0.7,
          color
        });
      }
    }

    _drawScenery(s) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(s.scale, s.scale);
      // tronco
      ctx.fillStyle = '#5b3a1e';
      roundRect(ctx, -4, 0, 8, 18, 2, true, false);

      const dark = s.tone < 0.33 ? '#14532d' : s.tone < 0.66 ? '#166534' : '#1e3a2b';
      const mid  = s.tone < 0.33 ? '#16a34a' : s.tone < 0.66 ? '#22a34f' : '#15803d';
      const lit  = s.tone < 0.33 ? '#4ade80' : s.tone < 0.66 ? '#86efac' : '#65a30d';

      if (s.treeType === 0) { // pino
        ctx.fillStyle = dark;
        ctx.beginPath(); ctx.moveTo(0, -28); ctx.lineTo(18, 6); ctx.lineTo(-18, 6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = mid;
        ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(14, -4); ctx.lineTo(-14, -4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = lit;
        ctx.beginPath(); ctx.moveTo(0, -36); ctx.lineTo(7, -14); ctx.lineTo(-5, -14); ctx.closePath(); ctx.fill();
      } else if (s.treeType === 1) { // copa redonda
        ctx.fillStyle = dark;
        ctx.beginPath(); ctx.arc(0, -18, 18, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(-12, -8, 12, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(12, -8, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = mid;
        ctx.beginPath(); ctx.arc(-4, -24, 13, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(10, -18, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = lit;
        ctx.beginPath(); ctx.arc(-7, -27, 6, 0, Math.PI * 2); ctx.fill();
      } else { // ciprés alto
        ctx.fillStyle = dark;
        ctx.beginPath(); ctx.ellipse(0, -24, 11, 28, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = mid;
        ctx.beginPath(); ctx.ellipse(-3, -28, 7, 24, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = lit;
        ctx.beginPath(); ctx.ellipse(-4, -34, 3, 12, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    _drawRoadSign(s) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(s.scale, s.scale);
      // sombra suave para que el cartel se lea siempre, incluso sobre árboles
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 10;

      // poste (siempre)
      const pg = ctx.createLinearGradient(-3, 0, 3, 0);
      pg.addColorStop(0, '#6b7280'); pg.addColorStop(0.5, '#d1d5db'); pg.addColorStop(1, '#6b7280');
      ctx.fillStyle = pg;
      roundRect(ctx, -3, -6, 6, 34, 2, true, false);
      ctx.fillStyle = '#4b5563';
      roundRect(ctx, -8, 22, 16, 5, 2, true, false);

      if (s.kind === 'billboard') {
        const texts = ['TRUCK RACING', 'ZONA 50', 'TURBO', '¡CUIDADO!', 'SALIDA 2', 'PEAJE', 'GASOLINERA', 'RESTAURANTE', 'KM 12'];
        const colors = [
          ['#0ea5a3', '#0f766e', '#ecfeff'],
          ['#2563eb', '#1e3a8a', '#dbeafe'],
          ['#7c3aed', '#4c1d95', '#ede9fe'],
          ['#f59e0b', '#b45309', '#fffbeb'],
          ['#dc2626', '#7f1d1d', '#fee2e2']
        ];
        const c = colors[s.variant % colors.length];
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        roundRect(ctx, -26, -46, 52, 36, 8, true, false);
        const sg = ctx.createLinearGradient(-26, -50, 26, -14);
        sg.addColorStop(0, c[0]); sg.addColorStop(1, c[1]);
        ctx.fillStyle = sg;
        roundRect(ctx, -26, -50, 52, 36, 8, true, false);
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.5;
        roundRect(ctx, -26, -50, 52, 36, 8, false, true);
        ctx.fillStyle = c[2];
        ctx.font = `800 10px ${FONT}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        this._wrapText(ctx, texts[s.variant % texts.length], 0, -35, 46, 12);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        roundRect(ctx, -16, -21, 32, 2, 1, true, false);
      } else {
        // señales de tránsito (una a la vez, variada)
        const v = s.variant % 6;
        ctx.save();
        ctx.translate(0, -34);
        if (v === 0) { // límite 50
          ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 6; ctx.stroke();
          ctx.fillStyle = '#111827'; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('50', 0, 1);
        } else if (v === 1) { // pare
          ctx.fillStyle = '#dc2626'; ctx.beginPath();
          for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; const px = Math.cos(a) * 20, py = Math.sin(a) * 20; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = '#fff'; ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('PARE', 0, 1);
        } else if (v === 2) { // curva
          ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(22, 0); ctx.lineTo(0, 22); ctx.lineTo(-22, 0); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 2; ctx.stroke();
          ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 3; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(8, 12); ctx.quadraticCurveTo(-2, 8, -2, -4); ctx.quadraticCurveTo(-2, -12, 6, -12); ctx.stroke();
        } else if (v === 3) { // flecha
          ctx.fillStyle = '#1d4ed8'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(4, 0); ctx.lineTo(4, -6); ctx.lineTo(12, 2); ctx.lineTo(4, 10); ctx.lineTo(4, 4); ctx.lineTo(-9, 4); ctx.closePath(); ctx.fill();
        } else if (v === 4) { // cuidado
          ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(20, 16); ctx.lineTo(-20, 16); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = '#1f2937'; ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', 0, 6);
        } else { // chevrón
          ctx.fillStyle = '#f8fafc'; roundRect(ctx, -20, -18, 40, 36, 5, true, false);
          ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 2; roundRect(ctx, -20, -18, 40, 36, 5, false, true);
          ctx.fillStyle = '#1d4ed8';
          ctx.beginPath(); ctx.moveTo(-12, -12); ctx.lineTo(-2, 0); ctx.lineTo(-12, 12); ctx.lineTo(-6, 12); ctx.lineTo(4, 0); ctx.lineTo(-6, -12); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(10, 0); ctx.lineTo(0, 12); ctx.lineTo(6, 12); ctx.lineTo(16, 0); ctx.lineTo(6, -12); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    _setupTutorial() {
      // Tutorial por acciones: cada paso termina cuando el jugador LO HACE.
      this.entities = [];
      this.speed = 200;
      this.spawnInterval = 999999; // sin spawns automáticos
      this.tutorialStep = 0;
      this.tutorialLaneChanges = 0;
      this.tutorialPicked = false;
      this.tutorialHint = '';
      this.tutorialTarget = null;
      this.tutorialWait = 0;
      this.tutorialElapsedStep = 0;

      this._tutorialSteps = [
        {
          hint: '1/11 · Desliza a la derecha (o ▶) para cambiar de carril',
          target: 2,
          start: () => { this.tutorialLaneChanges = 0; },
          done: () => this.tutorialLaneChanges > 0,
          hold: 0.6
        },
        {
          hint: '2/11 · Recoge la moneda: suma puntos. El bonus rosa da +120',
          target: 2,
          start: () => { this.tutorialPicked = false; const e = this._spawnFixed(2, TYPES.COIN, -60); e.tutorialMark = true; },
          done: () => this.tutorialPicked,
          hold: 0.7
        },
        {
          hint: '3/11 · Esquiva el camión: chocar cuesta 1 vida. Muévete a la izquierda',
          target: 1,
          start: () => { const e = this._spawnFixed(2, TYPES.TRUCK, -100); e.tutorialObstacle = true; },
          done: () => !this.entities.some(e => e.tutorialObstacle && !e.dead),
          hold: 0.7
        },
        {
          hint: '4/11 · El camión cisterna también quita vida. Muévete a la derecha',
          target: 2,
          start: () => { const e = this._spawnFixed(1, TYPES.TANK, -100); e.tutorialObstacle = true; },
          done: () => !this.entities.some(e => e.tutorialObstacle && !e.dead),
          hold: 0.7
        },
        {
          hint: '5/11 · Bache: -40 puntos y menos velocidad (no quita vida). Esquívalo',
          target: 1,
          start: () => { const e = this._spawnFixed(2, TYPES.POTHOLE, -100); e.tutorialObstacle = true; },
          done: () => !this.entities.some(e => e.tutorialObstacle && !e.dead),
          hold: 0.7
        },
        {
          hint: '6/11 · Zona de construcción: bloquea el carril y quita vida',
          target: 2,
          start: () => { const e = this._spawnFixed(1, TYPES.CONE, -100); e.tutorialObstacle = true; },
          done: () => !this.entities.some(e => e.tutorialObstacle && !e.dead),
          hold: 0.7
        },
        {
          hint: '7/11 · Escudo azul: absorbe el próximo golpe',
          target: 2,
          start: () => { this.tutorialPicked = false; const e = this._spawnFixed(2, TYPES.SHIELD, -60); e.tutorialMark = true; },
          done: () => this.tutorialPicked,
          hold: 0.7
        },
        {
          hint: '8/11 · Bonus rosa: +120 puntos al instante',
          target: 2,
          start: () => { this.tutorialPicked = false; const e = this._spawnFixed(2, TYPES.BOOST, -60); e.tutorialMark = true; },
          done: () => this.tutorialPicked,
          hold: 0.7
        },
        {
          hint: '9/11 · Rampa morada: saltas y sobrevuelas CUALQUIER obstáculo',
          target: 2,
          start: () => { this.tutorialPicked = false; const e = this._spawnFixed(2, TYPES.RAMP, -60); e.tutorialMark = true; },
          done: () => this.tutorialPicked,
          hold: 1.1
        },
        {
          hint: '10/11 · Corazón: repone 1 vida si ya perdiste una (aparece por distancia)',
          target: 2,
          start: () => { this.tutorialPicked = false; const e = this._spawnFixed(2, TYPES.HEART, -60); e.tutorialMark = true; },
          done: () => this.tutorialPicked,
          hold: 0.9
        },
        {
          hint: '11/11 · Más distancia = más velocidad y obstáculos (nunca los 3 carriles). Menú solo al inicio o al perder. ¡A correr!',
          target: null,
          start: () => {},
          done: () => true,
          hold: 2.4
        }
      ];
    }

    _spawnFixed(lane, type, yOffset) {
      const e = this._makeEntity(type, lane, -100 + yOffset);
      this.entities.push(e);
      return e;
    }

    _msg(text, color) {
      this.messages.push({ text, color: color || '#60a5fa', ttl: 2600 });
    }

    _endTutorial() {
      this.state = 'over';
      this._emitHud();
      this.onGameOver({
        score: Math.floor(this.score),
        distance: Math.floor(this.distance / 10),
        mode: 'tutorial',
        reason: 'tutorial_done',
        coins: this.runCoins
      });
    }

    _makeEntity(type, lane, y) {
      const base = { type, lane, y, w: 44, h: 70, dead: false, flown: false };
      switch (type) {
        case TYPES.TRUCK: return { ...base, w: 48, h: 90, color: '#f97316', variant: Math.floor(Math.random() * 4) };
        case TYPES.TANK:  return { ...base, w: 52, h: 84, color: '#84cc16', variant: Math.floor(Math.random() * 3) }; // camión cisterna
        case TYPES.CONE:  return { ...base, w: 42, h: 42, color: '#f59e0b' };
        case TYPES.POTHOLE: return { ...base, w: 50, h: 36, color: '#6b7280' };
        case TYPES.SHIELD: return { ...base, w: 36, h: 36, color: '#22d3ee', label: 'ESCUDO' };
        case TYPES.BOOST:  return { ...base, w: 36, h: 36, color: '#f472b6', label: 'PUNTOS' };
        case TYPES.RAMP:   return { ...base, w: 46, h: 50, color: '#a78bfa', label: 'RAMPA' };
        case TYPES.COIN:   return { ...base, w: 30, h: 30, color: '#facc15', label: '$' };
        case TYPES.HEART:  return { ...base, w: 34, h: 34, color: '#ef4444', label: 'VIDA' };
        default: return base;
      }
    }

    // Coloca un potenciador (o rampa) sin que quede encima de otra entidad en el mismo carril.
    // Si el sitio está ocupado, lo sube (queda más arriba = aparece antes) hasta hallar hueco.
    _placePickup(type, lane, y) {
      const probe = this._makeEntity(type, lane, y);
      let py = y;
      for (let i = 0; i < 24; i++) {
        let nextY = py;
        for (const e of this.entities) {
          if (e.dead || e.lane !== lane) continue;
          const minGap = (e.h + probe.h) / 2 + 14;
          if (Math.abs(e.y - py) < minGap) nextY = Math.min(nextY, e.y - minGap);
        }
        if (nextY === py) break;
        py = nextY;
      }
      const e = this._makeEntity(type, lane, py);
      this.entities.push(e);
      return e;
    }

    _spawnPattern() {
      // Never block all lanes. Pick 1 or 2 lanes to occupy.
      const lanes = [0, 1, 2];
      // shuffle
      for (let i = lanes.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }

      const difficulty = Math.min(1, this.distance / 12000); // 0..1 (sube con la distancia)
      const maxBlock = difficulty > 0.3 ? 2 : 1; // antes puede haber 2 carriles bloqueados
      const blockCount = 1 + (Math.random() < (0.18 + difficulty * 0.62) ? (maxBlock - 1) : 0);
      const blocked = new Set(lanes.slice(0, Math.min(blockCount, cfg.LANES - 1))); // siempre deja >=1 libre

      const blockedInfo = [];
      for (const lane of blocked) {
        const type = this._pickObstacle(difficulty);
        const y = -120 - rand(0, 60);
        this.entities.push(this._makeEntity(type, lane, y));
        blockedInfo.push({ lane, type, y });
        // Convoy: segundo camión en el MISMO carril, bien separado (nunca ocupa más carriles)
        if ((type === TYPES.TRUCK || type === TYPES.TANK) && difficulty > 0.15 && Math.random() < 0.16) {
          this.entities.push(this._makeEntity(TYPES.TRUCK, lane, y - 280));
        }
      }

      // Dos camiones/cisternas alineados (2 carriles bloqueados por camiones): rampa ANTES de ellos
      // (en uno de esos carriles) para poder saltarlos; el carril libre sigue disponible.
      if (blockedInfo.length === 2 && blockedInfo.every(i => i.type === TYPES.TRUCK || i.type === TYPES.TANK)) {
        const rampLane = choice(blockedInfo).lane;
        let topY = Infinity;
        for (const e of this.entities) {
          if (e.lane === rampLane && (e.type === TYPES.TRUCK || e.type === TYPES.TANK)) topY = Math.min(topY, e.y);
        }
        if (isFinite(topY)) this._placePickup(TYPES.RAMP, rampLane, topY - 200);
      }

      // Recompensa en un carril libre (pickup variado o hilera de monedas), nunca encima de otra entidad
      const free = lanes.filter(l => !blocked.has(l));
      if (free.length && Math.random() < 0.6) {
        const lane = choice(free);
        if (Math.random() < 0.28) {
          const baseY = -170 - rand(0, 30);
          for (let i = 0; i < 3; i++) this._placePickup(TYPES.COIN, lane, baseY - i * 46);
        } else {
          this._placePickup(this._pickPickup(), lane, -160 - rand(0, 120));
        }
      }
    }

    _pickObstacle(d) {
      const r = Math.random();
      if (r < 0.35) return TYPES.TRUCK;
      if (r < 0.55) return TYPES.CONE;
      if (r < 0.75) return TYPES.POTHOLE;
      return TYPES.TANK;
    }

    _pickPickup() {
      const r = Math.random();
      if (r < 0.25) return TYPES.SHIELD;
      if (r < 0.45) return TYPES.RAMP;
      if (r < 0.70) return TYPES.BOOST;
      return TYPES.COIN;
    }

    loop(ts) {
      if (this.state === 'idle') { this._raf = null; return; }
      // En pausa / fin: un solo render y se detiene el bucle (ahorra batería y evita jank bajo el overlay)
      if (this.state === 'paused' || this.state === 'over') { this.render(); this._raf = null; return; }
      if (!this._lastTs) this._lastTs = ts;
      const dt = Math.min(0.05, (ts - this._lastTs) / 1000); // cap delta
      this._lastTs = ts;
      this.update(dt, ts);
      this.render();
      this._raf = requestAnimationFrame(this.loop);
    }

    update(dt) {
      const p = this.player;
      // Secuencia de derrape final (choque total): animación visual antes del game over
      if (this.state === 'wreck') { this._updateWreck(dt); return; }
      // Timers del bache: mientras dura la frenada no corre la recuperación;
      // al terminar, la velocidad vuelve poco a poco (ver más abajo).
      if (p.slow > 0) p.slow = Math.max(0, p.slow - dt);
      else if (p.speedRecover > 0) p.speedRecover = Math.max(0, p.speedRecover - dt);

      // speed & difficulty ramp (velocidad objetivo por distancia)
      const targetSpeed = Math.min(cfg.MAX_SPEED, cfg.BASE_SPEED + this.distance * cfg.SPEED_RAMP);
      // la rampa da un impulso de velocidad además del salto; el bache baja la velocidad
      const rampBoost = p.jump > 0 ? cfg.JUMP_SPEED_BOOST : 0;
      const speedCap = cfg.SPEED_CAP || (cfg.MAX_SPEED + cfg.JUMP_SPEED_BOOST);
      const normalSpeed = Math.min(speedCap, targetSpeed + rampBoost);
      const slowSpeed = Math.max(cfg.BASE_SPEED * 0.75, targetSpeed * 0.6);
      let desiredSpeed = normalSpeed;
      if (p.slow > 0) {
        desiredSpeed = slowSpeed;
      } else if (p.speedRecover > 0) {
        // Subida gradual tras el bache: rampa lineal desde la velocidad de frenada
        // hasta la velocidad normal (sin salto al desaparecer el efecto).
        const recoverTime = cfg.SPEED_RECOVER || 3;
        const frac = clamp(p.speedRecover / recoverTime, 0, 1);
        desiredSpeed = normalSpeed - (normalSpeed - slowSpeed) * frac;
      }
      // Suavizado: el mundo NUNCA salta de golpe hacia adelante/atrás (evita el vaivén)
      this.speed += (desiredSpeed - this.speed) * (1 - Math.exp(-6 * dt));
      this.speed = clamp(this.speed, 0, speedCap); // la velocidad siempre tiene techo finito
      this.spawnInterval = Math.max(cfg.SPAWN_MIN_MS, cfg.SPAWN_BASE_MS - this.distance * cfg.SPAWN_RAMP);

      if (this.invuln > 0) this.invuln -= dt;
      if (p.shield > 0) p.shield -= dt;
      if (p.jump > 0) {
        p.jump -= dt;
        if (p.jump <= 0) {
          p.jump = 0;
          this._spawnBurst(p.x, p.y + 30, '#fde68a', 12); // polvo al aterrizar
          this._spawnBurst(p.x, p.y + 30, '#94a3b8', 8);
        }
      }
      if (p.jumpBoost > 0) p.jumpBoost -= dt;
      if (this.shake > 0) this.shake -= dt;

      // Velocidad del mundo: avance continuo y suave (árboles, cartel, líneas y vehículos)
      const worldSpeed = this.speed;
      this.distance += worldSpeed * dt;
      // scroll continuo hacia ADELANTE; el módulo se aplica solo al dibujar
      this.lineOffset += worldSpeed * dt;
      this.time += dt;
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.4);
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this._resetCombo();
      }
      this._updateEngine();

      // Hitos cada 500 m: bonus, aviso y chispa visual
      if (this.state === 'running' && this.distance >= this.nextMilestone) {
        const meters = Math.round(this.nextMilestone / 10);
        const bonus = 25;
        this.score += bonus;
        this._msg(`¡${meters} m! +${bonus}`, PALETTE.cyan);
        this._addFloater(p.x, p.y - 62, `¡${meters} m!`, PALETTE.cyan, 18);
        this.flash = 0.16; this.flashColor = PALETTE.cyan;
        this._sfx('milestone');
        this.nextMilestone += 5000;
      }

      // Corazón: solo se intenta cada cierta distancia Y solo si ya perdiste una vida.
      // Cuantas menos vidas tengas, más probabilidad de que aparezca.
      if (this.state === 'running' && this.lives < cfg.LIVES && this.distance >= this.heartDistanceMark) {
        this.heartDistanceMark = this.distance + cfg.HEART_SPAWN_DISTANCE;
        const missing = cfg.LIVES - this.lives;
        const chance = Math.min(0.95, cfg.HEART_CHANCE_BASE + missing * cfg.HEART_CHANCE_PER_MISSING);
        if (Math.random() < chance) {
          // Preferir un carril libre de obstáculos cercanos arriba
          let lanes = [0, 1, 2].filter(l => !this.entities.some(e =>
            !e.dead && e.lane === l && e.y < 60 && this._isObstacle(e)));
          if (!lanes.length) lanes = [0, 1, 2];
          this._placePickup(TYPES.HEART, choice(lanes), -150);
          this._msg('¡Un corazón viene en camino!', PALETTE.pink);
          this._sfx('heart');
        }
      }

      // Animación suave de cambio de carril (lerp) + inclinación
      const lerpFactor = 1 - Math.exp(-20 * dt);
      p.x += (p.targetX - p.x) * lerpFactor;
      p.tilt += (-p.tilt) * Math.min(1, dt * 10);
      p.bob += dt * (p.slow > 0 ? 5 : 9);

      // Estela del auto (más intensa en salto/rampa)
      if (this.state === 'running' || this.state === 'tutorial') {
        if (!this._trailTimer) this._trailTimer = 0;
        this._trailTimer -= dt;
        if (this._trailTimer <= 0) {
          const jumping = p.jump > 0;
          const st = this.skins.style;
          const hot = this.speed > cfg.BASE_SPEED * 1.45 || this.multiplier > 1;
          const baseColor = jumping ? '#c4b5fd' : (p.shield > 0 ? '#67e8f9' : (hot ? st.hotTrail : '#94a3b8'));
          this.player.trail.push({ x: p.x + rand(-6, 6), y: p.y + 36, r: rand(3, jumping ? 8 : 6), a: jumping ? 0.75 : 0.55, vy: rand(20, 50), color: baseColor });
          if (jumping) this.player.trail.push({ x: p.x + rand(-10, 10), y: p.y + 30, r: rand(2, 5), a: 0.6, vy: rand(30, 80), color: '#fde68a' });
          if (hot && !jumping && Math.random() < 0.5) this.player.trail.push({ x: p.x + rand(-14, 14), y: p.y + 38, r: rand(1.5, 3), a: 0.5, vy: rand(40, 90), color: st.spark });
          if (this.player.trail.length > 48) this.player.trail.shift();
          this._trailTimer = jumping ? 0.018 : (hot ? 0.022 : 0.03);
        }
      }
      for (const t of this.player.trail) { t.y += (60 + worldSpeed * 0.15) * dt; t.a -= dt * 1.4; t.r += dt * 4; }
      this.player.trail = this.player.trail.filter(t => t.a > 0);

      // Tutorial por acciones: avanza cuando haces lo que se pide
      if (this.state === 'tutorial') {
        const step = this._tutorialSteps[this.tutorialStep];
        if (step) {
          if (!step.started) {
            step.started = true;
            step.start();
            this.tutorialHint = step.hint;
            this.tutorialTarget = step.target;
            this.tutorialWait = 0;
            this.tutorialElapsedStep = 0;
          }
          this.tutorialElapsedStep += dt;
          if (step.done()) {
            this.tutorialWait += dt;
            if (this.tutorialWait >= (step.hold || 0.6)) {
              this.tutorialStep += 1;
              if (this.tutorialStep >= this._tutorialSteps.length) this._endTutorial();
            }
          } else {
            this.tutorialWait = 0;
            // safety: no atascarse si algo falla
            if (this.tutorialElapsedStep > 14) {
              this.tutorialStep += 1;
              if (this.tutorialStep >= this._tutorialSteps.length) this._endTutorial();
            }
          }
        }
      } else {
        // spawn
        this.spawnTimer -= dt * 1000;
        if (this.spawnTimer <= 0) {
          this._spawnPattern();
          this.spawnTimer = this.spawnInterval * rand(0.75, 1.15);
        }
      }

      // mover entidades (vehículos/obstáculos/potenciadores)
      for (const e of this.entities) {
        e.y += worldSpeed * dt;
        if (e.y > this.h + 140) e.dead = true;
        // Roce: obstáculo que pasa por un carril contiguo sin tocarte = combo
        if (this.state === 'running' && !e.dead && !e.passed && this._isObstacle(e) && e.y > p.y + 60) {
          e.passed = true;
          if (e.lane !== p.lane) {
            const mult = this._addCombo();
            const pts = 10 * mult;
            this.score += pts;
            this._addFloater(p.x + (e.lane < p.lane ? -26 : 26), p.y - 10, `+${pts}`, '#bae6fd', 15);
            this._sfx('near');
            this._spawnBurst(p.x + (e.lane < p.lane ? -22 : 22), p.y + 20, '#bae6fd', 4);
          }
        }
      }

      // collisions (si estás volando, los obstáculos NO se tocan: se sobrevuelan)
      const px = p.x; // usar posición animada para que coincida con lo que se ve
      const py = p.y;
      let obstacleUnder = false;
      for (const e of this.entities) {
        if (e.dead) continue;
        if (e.lane !== p.lane) continue;
        const ex = laneX(e.lane, this.road);
        const ey = e.y;
        if (Math.abs(px - ex) < (p.w / 2 + e.w / 2 - 6) && Math.abs(py - ey) < (p.h / 2 + e.h / 2 - 8)) {
          if (p.jump > 0 && this._isObstacle(e)) {
            obstacleUnder = true;
            if (!e.flown) { // contar una sola vez por obstáculo, sin moverlo
              e.flown = true;
              const mult = this._addCombo();
              const pts = 80 * mult;
              this.score += pts;
              this._spawnBurst(px, py - 8, '#c4b5fd', 10);
              this._spawnBurst(px, py - 8, '#fde68a', 6);
              this._addFloater(px, py - 46, `+${pts}`, '#ddd6fe', 17);
              this._msg(`¡Sobrevolaste el obstáculo! +${pts}`, PALETTE.violet);
              this._sfx('near');
            }
          } else {
            this._handleCollision(e);
          }
        }
      }

      // extender el vuelo mientras quede un obstáculo debajo (hasta que salgas de él)
      if (p.jump > 0 && obstacleUnder) {
        p.jump = Math.max(p.jump, 0.35);
      }

      // score by distance
      this.score += dt * (10 + (this.speed - cfg.BASE_SPEED) * 0.01);
      // cleanup
      this.entities = this.entities.filter(e => !e.dead);
      // particles
      for (const part of this.particles) {
        part.x += part.vx * dt;
        part.y += part.vy * dt;
        part.life -= dt;
        part.vy += 30 * dt;
      }
      this.particles = this.particles.filter(p => p.life > 0);
      // Escenario: avanza con la carretera; al reciclar conserva la separación (sin superposición)
      for (const s of this.scenery) {
        s.y += worldSpeed * dt;
        if (s.y > this.h + 70) {
          let top = Infinity;
          for (const o of this.scenery) {
            if (o !== s && o.side === s.side) top = Math.min(top, o.y);
          }
          s.y = (isFinite(top) ? top : -this.treeGap) - this.treeGap;
          s.x = this._sceneryX(s.side);
          s.treeType = Math.floor(Math.random() * 3);
          s.tone = Math.random();
          s.scale = rand(0.75, 1.05);
        }
      }
      // Un solo cartel/señal, también a velocidad de carretera
      this.roadSign.y += worldSpeed * dt;
      if (this.roadSign.y > this.h + 90) this.roadSign = this._newRoadSign(-90 - rand(0, 180));
      // messages y textos flotantes
      this.messages.forEach(m => m.ttl -= dt * 1000);
      this.messages = this.messages.filter(m => m.ttl > 0);
      for (const f of this.floaters) {
        f.y -= dt * 52;
        f.life -= dt;
      }
      this.floaters = this.floaters.filter(f => f.life > 0);

      this._emitHud();
    }

    _isObstacle(e) {
      return e.type === TYPES.TRUCK || e.type === TYPES.TANK || e.type === TYPES.CONE || e.type === TYPES.POTHOLE;
    }

    _handleCollision(e) {
      const p = this.player;
      const ex = laneX(e.lane, this.road);
      if ([TYPES.SHIELD, TYPES.BOOST, TYPES.RAMP, TYPES.COIN, TYPES.HEART].includes(e.type)) {
        e.dead = true;
        if (e.tutorialMark) this.tutorialPicked = true;
        if (e.type === TYPES.SHIELD) {
          const mult = this._addCombo();
          const pts = 25 * mult;
          p.shield = 6;
          this.score += pts;
          this.flash = 0.14; this.flashColor = PALETTE.cyan;
          this._spawnBurst(ex, e.y, PALETTE.cyan, 14);
          this._addFloater(p.x, p.y - 54, `ESCUDO +${pts}`, PALETTE.cyan, 15);
          this._msg('¡Escudo activado!', PALETTE.cyan);
          this._sfx('shield');
        } else if (e.type === TYPES.BOOST) {
          const mult = this._addCombo();
          const pts = 120 * mult;
          this.score += pts;
          this.flash = 0.12; this.flashColor = PALETTE.pink;
          this._spawnBurst(ex, e.y, PALETTE.pink, 16);
          this._addFloater(p.x, p.y - 54, `+${pts}`, PALETTE.pink, 19);
          this._msg(`+${pts} puntos`, PALETTE.pink);
          this._sfx('boost');
        } else if (e.type === TYPES.RAMP) {
          const mult = this._addCombo();
          const pts = 80 * mult;
          p.jump = p.jumpMax = cfg.JUMP_DURATION; // tiempo en el aire (sobrevuela obstáculos)
          p.jumpBoost = 0.18;                     // animación de despegue
          this.score += pts;
          this.shake = 0.12;
          this.flash = 0.14; this.flashColor = PALETTE.violet;
          this._spawnBurst(ex, e.y, PALETTE.violet, 24);
          this._spawnBurst(ex, e.y, '#fde68a', 12);
          this._spawnBurst(p.x, p.y + 10, '#e9d5ff', 10);
          this._addFloater(p.x, p.y - 54, `RAMPA +${pts}`, PALETTE.violet, 16);
          this._msg('¡Rampa! ¡Vas volando!', PALETTE.violet);
          this._sfx('ramp');
        } else if (e.type === TYPES.COIN) {
          const mult = this._addCombo();
          const pts = 50 * mult;
          this.score += pts;
          this.runCoins += 1; // moneda local para la tienda de skins (se guarda al terminar)
          this._spawnBurst(ex, e.y, '#facc15', 12);
          this._addFloater(p.x, p.y - 50, `+${pts}`, '#fde68a', 16);
          this._addFloater(p.x, p.y - 68, '+1 moneda', '#fbbf24', 13);
          this._sfx('coin');
        } else if (e.type === TYPES.HEART) {
          const mult = this._addCombo();
          if (this.lives < cfg.LIVES) {
            const pts = 50 * mult;
            this.lives += 1;
            this.score += pts;
            this.flash = 0.16; this.flashColor = PALETTE.pink;
            this._spawnBurst(ex, e.y, PALETTE.red, 18);
            this._spawnBurst(ex, e.y, '#fecdd3', 10);
            this._addFloater(p.x, p.y - 54, `+1 VIDA`, '#fda4af', 18);
            this._msg('¡Vida recuperada! ❤️', PALETTE.pink);
            this._sfx('heart');
            this._emitHud();
          } else {
            const pts = 25 * mult;
            this.score += pts;
            this._spawnBurst(ex, e.y, '#f9a8d4', 10);
            this._addFloater(p.x, p.y - 50, `+${pts}`, '#f9a8d4', 16);
            this._msg(`Corazón: +${pts} puntos`, PALETTE.pink);
            this._sfx('heart');
          }
        }
        return;
      }
      if (p.shield > 0) {
        p.shield = 0; e.dead = true; this.invuln = 1;
        this.flash = 0.16; this.flashColor = PALETTE.cyan;
        this._spawnBurst(ex, e.y, '#67e8f9', 18);
        this._msg('El escudo absorbió el golpe.', PALETTE.cyan);
        this._sfx('shield');
        return;
      }
      if (this.invuln > 0) return;

      if (e.type === TYPES.POTHOLE) {
        e.dead = true;
        p.slow = 1.5;
        p.speedRecover = cfg.SPEED_RECOVER || 3; // la velocidad volverá poco a poco tras la frenada
        this.score = Math.max(0, this.score - 40);
        this.invuln = 0.6;
        this.shake = 0.35;
        this._resetCombo();
        this.flash = 0.18; this.flashColor = PALETTE.amber;
        this._spawnBurst(ex, e.y, '#9ca3af', 10);
        this._addFloater(p.x, p.y - 46, '-40', PALETTE.amber, 17);
        this._msg('¡Bache! -40 puntos y pierdes velocidad.', PALETTE.amber);
        this._sfx('pothole');
        return;
      }

      // hard crash: truck/tank/cone
      e.dead = true;
      this.lives -= 1;
      this.invuln = 1.5;
      this._resetCombo();
      this.shake = 0.55;
      this.flash = 0.28; this.flashColor = PALETTE.red;
      this._spawnBurst(ex, e.y, '#fb923c', 18);
      this._spawnBurst(ex, e.y, '#fef08a', 10);
      this._addFloater(p.x, p.y - 46, '-1 VIDA', '#fca5a5', 18);
      this._msg('¡Choque! -1 vida', PALETTE.red);
      this._sfx('crash');
      if (this.lives <= 0) {
        this.lives = 0;
        this._startWreck();
      }
    }

    // ------------------------------------------------------------ derrape final (solo visual)
    _smokePuff(x, y) {
      const dark = Math.random() < 0.35;
      const life = rand(0.55, 1.15);
      return {
        x, y,
        vx: rand(-22, 22),
        vy: rand(-42, -14),
        r: rand(4, 9),
        grow: rand(14, 28),
        life, maxLife: life,
        color: dark ? '#4b5563' : '#d1d5db'
      };
    }

    _startWreck() {
      const p = this.player;
      this.state = 'wreck';
      this._updateEngine();
      // Lado hacia el que derrapa: el más cercano a su carril (centro: aleatorio)
      const side = p.lane === 0 ? -1 : p.lane === 2 ? 1 : (Math.random() < 0.5 ? -1 : 1);
      const sideName = side < 0 ? 'left' : 'right';
      // Elegir un árbol de ese lado que esté a la vista (mejor por delante del jugador,
      // para que no salga de pantalla mientras el mundo sigue avanzando durante el derrape)
      let tree = null;
      let bestDist = Infinity;
      for (const s of this.scenery) {
        if (s.side !== sideName) continue;
        if (s.y < p.y - 300 || s.y > p.y - 20) continue;
        const d = Math.abs(s.y - (p.y - 140));
        if (d < bestDist) { bestDist = d; tree = s; }
      }
      if (!tree) {
        for (const s of this.scenery) {
          if (s.side !== sideName) continue;
          const d = Math.abs(s.y - (p.y - 140));
          if (d < bestDist) { bestDist = d; tree = s; }
        }
      }
      const targetX = tree ? tree.x - side * 24 : (side < 0 ? this.road.x - 44 : this.road.x + this.road.w + 44);
      const targetY = tree ? tree.y - 6 : p.y - 90;
      // El derrape es solo visual: el coche aterriza, deja de emitir estela y se prepara para girar
      p.jump = 0;
      p.jumpBoost = 0;
      p.slow = 0;
      p.trail.length = 0;
      p.tilt = 0;
      this.wreck = {
        t: 0,
        side,
        tree,
        x0: p.x, y0: p.y,
        tx: targetX, ty: targetY,
        impactT: 0.55,
        endT: 1.9,
        impacted: false,
        rot: 0,
        smoke: [],
        smokeTimer: 0,
        skidTimer: 0
      };
      this._emitHud();
    }

    _updateWreck(dt) {
      const w = this.wreck, p = this.player;
      if (!w) { this._gameOver('crash'); return; }
      this.time += dt;
      this._updateEngine();
      // El mundo frena hasta detenerse
      this.speed *= Math.exp(-4.5 * dt);
      if (this.speed < 16) this.speed = 0;
      const worldSpeed = this.speed;
      this.lineOffset += worldSpeed * dt;

      // Los obstáculos también siguen el scroll mientras el mundo frena (nada queda flotando)
      for (const e of this.entities) e.y += worldSpeed * dt;
      this.entities = this.entities.filter(e => e.y < this.h + 140);

      // El escenario sigue su curso (el árbol elegido se mueve con él)
      for (const s of this.scenery) {
        s.y += worldSpeed * dt;
        if (s.y > this.h + 70) {
          let top = Infinity;
          for (const o of this.scenery) {
            if (o !== s && o.side === s.side) top = Math.min(top, o.y);
          }
          s.y = (isFinite(top) ? top : -this.treeGap) - this.treeGap;
          s.x = this._sceneryX(s.side);
          s.treeType = Math.floor(Math.random() * 3);
          s.tone = Math.random();
          s.scale = rand(0.75, 1.05);
        }
      }
      this.roadSign.y += worldSpeed * dt;
      if (this.roadSign.y > this.h + 90) this.roadSign = this._newRoadSign(-90 - rand(0, 180));

      w.t += dt;
      const u = clamp(w.t / w.impactT, 0, 1);
      let tx = w.tx, ty = w.ty;
      if (w.tree) { tx = w.tree.x - w.side * 24; ty = w.tree.y - 6; w.tx = tx; w.ty = ty; }

      if (!w.impacted) {
        // derrape hacia el costado con giro progresivo
        const ease = u * u * (3 - 2 * u);
        w.x = w.x0 + (tx - w.x0) * (0.35 * u + 0.65 * ease);
        w.y = w.y0 + (ty - w.y0) * (0.35 * u + 0.65 * ease);
        w.rot = w.side * (0.28 + 1.05 * u);
        p.x = w.x; p.y = w.y; p.tilt = w.side * (0.4 + 0.8 * u);

        // humo de neumáticos y marcas de derrape
        w.smokeTimer -= dt;
        if (w.smokeTimer <= 0) {
          w.smokeTimer = 0.045;
          w.smoke.push(this._smokePuff(w.x - w.side * rand(-6, 10), w.y + rand(10, 30)));
          this.particles.push({
            x: w.x + rand(-12, 12), y: w.y + rand(10, 30),
            vx: rand(-10, 10), vy: rand(10, 40),
            r: rand(2, 4), life: 0.55, maxLife: 0.55, color: '#1f2937'
          });
        }
        if (w.t >= w.impactT) {
          // impacto contra el árbol
          w.impacted = true;
          w.x = tx; w.y = ty;
          p.x = tx; p.y = ty;
          this.shake = 0.65;
          this.flash = 0.3; this.flashColor = '#fbbf24';
          this._sfx('crash');
          this._spawnBurst(tx, ty - 16, '#22c55e', 18);
          this._spawnBurst(tx, ty - 16, '#a3e635', 12);
          this._spawnBurst(tx, ty - 10, '#fbbf24', 10);
          this._spawnBurst(tx, ty, '#d1d5db', 14);
          this._addFloater(tx, ty - 52, '¡Choque!', '#fca5a5', 20);
          for (let i = 0; i < 10; i++) w.smoke.push(this._smokePuff(tx + rand(-14, 14), ty + rand(-12, 12)));
        }
      } else {
        // tras el impacto: el coche queda incrustado en el árbol y sale humo del capó
        if (w.tree) {
          w.x = w.tree.x - w.side * 24; w.y = w.tree.y - 6;
          w.tx = w.x; w.ty = w.y;
          p.x = w.x; p.y = w.y;
        }
        w.smokeTimer -= dt;
        if (w.smokeTimer <= 0) {
          w.smokeTimer = 0.06;
          w.smoke.push(this._smokePuff(w.x + rand(-10, 10), w.y - rand(4, 22)));
        }
      }

      // humo
      for (const s of w.smoke) {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        s.r += s.grow * dt;
      }
      w.smoke = w.smoke.filter(s => s.life > 0);

      // partículas, textos flotantes, mensajes y cámara
      for (const part of this.particles) {
        part.x += part.vx * dt;
        part.y += part.vy * dt;
        part.life -= dt;
        part.vy += 30 * dt;
      }
      this.particles = this.particles.filter(q => q.life > 0);
      if (this.shake > 0) this.shake -= dt;
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.4);
      for (const f of this.floaters) { f.y -= dt * 52; f.life -= dt; }
      this.floaters = this.floaters.filter(f => f.life > 0);
      this.messages.forEach(m => m.ttl -= dt * 1000);
      this.messages = this.messages.filter(m => m.ttl > 0);
      this._emitHud();

      if (w.t >= w.endT) {
        this.wreck = null;
        this._gameOver('crash');
      }
    }

    _gameOver(reason) {
      this.state = 'over';
      this._updateEngine();
      this._sfx('over');
      this._emitHud();
      this.onGameOver({
        score: Math.floor(this.score),
        distance: Math.floor(this.distance / 10),
        mode: this.mode,
        reason,
        maxCombo: this.comboMax || 0,
        coins: this.runCoins
      });
    }

    _emitHud() {
      // El nivel SOLO sube con la distancia (nunca baja por baches/impulsos)
      const level = this.distance < 4000 ? 'Fácil'
        : this.distance < 12000 ? 'Medio'
        : this.distance < 24000 ? 'Difícil' : 'Extremo';
      const payload = {
        score: Math.floor(this.score),
        distance: Math.floor(this.distance / 10),
        lives: this.lives,
        level,
        speedKmh: Math.round(this.speed * 0.36),
        multiplier: this.multiplier,
        coins: this.runCoins,
        state: this.state
      };
      // No tocar el DOM en cada frame: solo cuando algo cambia (o cada 0.25 s)
      const key = payload.score + '|' + payload.distance + '|' + payload.lives + '|' + payload.level + '|' + payload.speedKmh + '|' + payload.multiplier + '|' + payload.coins + '|' + payload.state;
      if (key === this._lastHudKey && this.time - this._lastHudT < 0.25) return;
      this._lastHudKey = key;
      this._lastHudT = this.time;
      this.onHud(payload);
    }

    render() {
      const ctx = this.ctx;
      const w = this.w, h = this.h;
      ctx.clearRect(0, 0, w, h);

      const speedRatio = clamp((this.speed - cfg.BASE_SPEED) / (cfg.MAX_SPEED - cfg.BASE_SPEED), 0, 1);
      const zoom = 1 + speedRatio * 0.04 + (this.player.jump > 0 ? 0.015 : 0);
      const roadSkin = this.skins.road;
      const styleSkin = this.skins.style;

      ctx.save();
      // sacudida de cámara en impactos
      if (this.shake > 0) {
        const mag = this.shake * 10;
        ctx.translate(rand(-mag, mag), rand(-mag, mag) * 0.7);
      }
      // leve zoom con la velocidad (cámara viva, sin tocar la lógica)
      ctx.translate(w / 2, h * 0.62);
      ctx.scale(zoom, zoom);
      ctx.translate(-w / 2, -h * 0.62);

      // ---- césped (colores originales, sin cambios)
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#1a5c34');
      g.addColorStop(1, '#0f3d23');
      ctx.fillStyle = g;
      ctx.fillRect(-20, -20, w + 40, h + 40);

      // franjas suaves de pasto (ciclo 120, mismo scroll que la carretera)
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      const grassStep = 120;
      const grassOff = ((this.lineOffset % grassStep) + grassStep) % grassStep;
      for (let y = -grassStep + grassOff; y < h + grassStep; y += grassStep) {
        ctx.fillRect(0, y, w, 46);
      }

      // ---- carretera
      const r = this.road;
      const rg = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
      rg.addColorStop(0, roadSkin.asphalt[0]);
      rg.addColorStop(0.5, roadSkin.asphalt[1]);
      rg.addColorStop(1, roadSkin.asphalt[2]);
      ctx.fillStyle = rg;
      roundRect(ctx, r.x, -10, r.w, h + 20, 10, true, false);

      // textura de asfalto (bandas con scroll continuo)
      const texStep = 48;
      const texOff = ((this.lineOffset % texStep) + texStep) % texStep;
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      for (let ty = -texStep + texOff; ty < h + texStep; ty += texStep) {
        ctx.fillRect(r.x + 10, ty, r.w - 20, 2);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.1)';
      for (let ty = -texStep + texOff + 22; ty < h + texStep; ty += texStep) {
        ctx.fillRect(r.x + 14, ty, r.w - 28, 8);
      }

      // Franjas exteriores de la calle (skin de carretera; por defecto amarillo y negro)
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x - 12, 0, r.w + 24, h);
      ctx.clip();
      const cycle = 80;
      const phase = ((this.lineOffset % cycle) + cycle) % cycle;
      for (let y = -cycle + phase; y < h + cycle; y += cycle) {
        ctx.fillStyle = roadSkin.edgeA;
        roundRect(ctx, r.x - 9, y, 8, 34, 2, true, false);
        ctx.fillStyle = roadSkin.edgeB;
        roundRect(ctx, r.x - 9, y + 34, 8, 46, 2, true, false);
        ctx.fillStyle = roadSkin.edgeA;
        roundRect(ctx, r.x + r.w + 1, y, 8, 34, 2, true, false);
        ctx.fillStyle = roadSkin.edgeB;
        roundRect(ctx, r.x + r.w + 1, y + 34, 8, 46, 2, true, false);
      }
      ctx.restore();

      // líneas de carril discontinuas (scroll)
      ctx.strokeStyle = roadSkin.lane;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.setLineDash([34, 26]);
      for (let i = 1; i < cfg.LANES; i++) {
        const x = r.x + i * r.laneW;
        ctx.beginPath();
        ctx.lineDashOffset = -this.lineOffset;
        ctx.moveTo(x, -60);
        ctx.lineTo(x, h + 60);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.lineCap = 'butt';

      // carril activo iluminado
      const activeX = r.x + this.player.lane * r.laneW;
      const lg = ctx.createLinearGradient(activeX, 0, activeX + r.laneW, 0);
      lg.addColorStop(0, roadSkin.glow0);
      lg.addColorStop(0.5, roadSkin.glowMid);
      lg.addColorStop(1, roadSkin.glow1);
      ctx.fillStyle = lg;
      ctx.fillRect(activeX, 0, r.laneW, h);

      // ---- estelas de velocidad (siempre presentes, aumentan con la velocidad)
      const streakCount = 18 + Math.floor(speedRatio * 16);
      const streakSpeed = 1.5 + speedRatio * 1.5;
      ctx.lineCap = 'round';
      for (let i = 0; i < streakCount; i++) {
        const rx = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;
        const ry = Math.abs(Math.sin(i * 78.233 + 1.7) * 12543.21) % 1;
        const lx = rx * w;
        const len = 24 + speedRatio * 74 + (i % 4) * 10;
        const ly = (((ry * (h + 200) + this.lineOffset * streakSpeed) % (h + 200)) - 100);
        ctx.strokeStyle = `rgba(${i % 3 === 0 ? styleSkin.streakA : styleSkin.streakB},${0.05 + speedRatio * 0.22})`;
        ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.4;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, ly + len);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';

      // Escenario SIEMPRE visible: se dibuja sobre la pista y las franjas,
      // igual que en la carretera (el cartel nunca queda tapado por las rayas).
      for (const s of this.scenery) this._drawScenery(s);
      if (this.roadSign) this._drawRoadSign(this.roadSign);

      // player trail
      for (const t of this.player.trail) {
        ctx.globalAlpha = clamp(t.a * 0.55, 0, 1);
        ctx.fillStyle = t.color || '#94a3b8';
        ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // entities (sorted by y for depth)
      const sorted = this.entities.slice().sort((a, b) => a.y - b.y);
      for (const e of sorted) this._drawEntity(e);

      // player
      this._drawPlayer();

      // humo del derrape final (antes que las partículas para que los brillos queden encima)
      if (this.wreck && this.wreck.smoke.length) {
        for (const s of this.wreck.smoke) {
          const a = clamp(s.life / s.maxLife, 0, 1);
          ctx.globalAlpha = a * 0.68;
          ctx.fillStyle = s.color;
          ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // particles
      for (const part of this.particles) {
        ctx.globalAlpha = clamp(part.life / part.maxLife, 0, 1);
        ctx.fillStyle = part.color;
        ctx.beginPath(); ctx.arc(part.x, part.y, part.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // textos flotantes (puntos, combo, avisos)
      for (const f of this.floaters) {
        const a = clamp(f.life / f.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = `900 ${f.size}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(4,8,18,0.75)';
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
        ctx.restore();
      }

      // viñeta + tinte de velocidad
      const vg = ctx.createRadialGradient(w / 2, h * 0.55, h * 0.2, w / 2, h * 0.55, h * 0.85);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(0,0,0,${0.34 + speedRatio * 0.12})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
      if (speedRatio > 0.1) {
        const eg = ctx.createLinearGradient(0, 0, w, 0);
        eg.addColorStop(0, `rgba(${styleSkin.tintA},${speedRatio * 0.16})`);
        eg.addColorStop(0.25, `rgba(${styleSkin.tintA},0)`);
        eg.addColorStop(0.75, `rgba(${styleSkin.tintB},0)`);
        eg.addColorStop(1, `rgba(${styleSkin.tintB},${speedRatio * 0.16})`);
        ctx.fillStyle = eg;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.restore();

      // flash de impacto / recogida
      if (this.flash > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.32, this.flash);
        ctx.fillStyle = this.flashColor;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // mensajes (fuera de la cámara)
      if (this.messages.length) {
        const msg = this.messages[this.messages.length - 1];
        ctx.save();
        ctx.globalAlpha = Math.min(1, msg.ttl / 400);
        ctx.fillStyle = 'rgba(8,14,28,0.9)';
        const text = msg.text;
        ctx.font = `800 16px ${FONT}`;
        const tw = Math.min(w - 60, ctx.measureText(text).width);
        const boxW = Math.min(w - 40, tw + 32);
        const x = (w - boxW) / 2;
        roundRect(ctx, x, 18, boxW, 42, 12, true, false);
        ctx.strokeStyle = msg.color || PALETTE.blue;
        ctx.lineWidth = 1.5;
        roundRect(ctx, x, 18, boxW, 42, 12, false, true);
        ctx.fillStyle = '#e8eefc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        this._wrapText(ctx, text, w / 2, 39, boxW - 20, 18);
        ctx.restore();
      }

      // Tutorial: pista permanente + flecha al carril objetivo
      if (this.state === 'tutorial' && this.tutorialHint) {
        ctx.save();
        const text = this.tutorialHint;
        ctx.font = `800 14px ${FONT}`;
        const boxW = Math.min(w - 28, ctx.measureText(text).width + 26);
        const bx = (w - boxW) / 2;
        const by = 68;
        ctx.fillStyle = 'rgba(8,14,28,0.94)';
        roundRect(ctx, bx, by, boxW, 40, 12, true, false);
        ctx.strokeStyle = PALETTE.violet; ctx.lineWidth = 1.5;
        roundRect(ctx, bx, by, boxW, 40, 12, false, true);
        ctx.fillStyle = '#ede9fe'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        this._wrapText(ctx, text, w / 2, by + 20, boxW - 18, 16);

        if (this.tutorialTarget !== null && this.tutorialTarget !== undefined) {
          const tx = laneX(this.tutorialTarget, this.road);
          const pulse = 0.65 + Math.sin(Date.now() * 0.006) * 0.3;
          ctx.globalAlpha = pulse;
          ctx.fillStyle = PALETTE.amber;
          ctx.beginPath();
          ctx.moveTo(tx, 116 + Math.sin(Date.now() * 0.008) * 4); ctx.lineTo(tx - 11, 136); ctx.lineTo(tx + 11, 136);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2; ctx.stroke();
        }
        ctx.restore();
      }

      // velocímetro + combo (HUD dentro del canvas)
      if (this.state === 'running' || this.state === 'tutorial' || this.state === 'paused' || this.state === 'wreck') {
        const kmh = Math.round(this.speed * 0.36);
        const comboActive = this.combo > 0 && this.state !== 'tutorial' && this.state !== 'wreck';
        const parts = [`${kmh} km/h`];
        if (this.runCoins > 0) parts.push(`💰 ${this.runCoins}`);
        if (comboActive) parts.push(`x${this.multiplier}`);
        const label = parts.join('  ·  ');
        ctx.save();
        ctx.font = `800 13px ${FONT}`;
        const tw = ctx.measureText(label).width;
        const pw = Math.max(128, tw + 34);
        const ph = 30;
        const px0 = (w - pw) / 2;
        const py0 = h - ph - 12;
        ctx.fillStyle = 'rgba(6,12,24,0.8)';
        roundRect(ctx, px0, py0, pw, ph, 15, true, false);
        ctx.strokeStyle = comboActive ? styleSkin.pillCombo : styleSkin.pillBorder;
        ctx.lineWidth = 1.5;
        roundRect(ctx, px0, py0, pw, ph, 15, false, true);
        const bw = pw - 24;
        const bx = px0 + 12, by = py0 + ph - 8;
        ctx.fillStyle = 'rgba(148,163,184,0.25)';
        roundRect(ctx, bx, by, bw, 3, 1.5, true, false);
        const barGrad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
        barGrad.addColorStop(0, styleSkin.bar[0]);
        barGrad.addColorStop(0.6, styleSkin.bar[1]);
        barGrad.addColorStop(1, styleSkin.bar[2]);
        ctx.fillStyle = barGrad;
        const fillW = Math.max(4, bw * clamp(this.speed / (cfg.SPEED_CAP || (cfg.MAX_SPEED + cfg.JUMP_SPEED_BOOST)), 0, 1));
        roundRect(ctx, bx, by, fillW, 3, 1.5, true, false);
        ctx.fillStyle = comboActive ? '#fde68a' : '#e2e8f0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, w / 2, py0 + 10);
        ctx.restore();
      }

      // pause label
      if (this.state === 'paused') {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#fff';
        ctx.font = `900 34px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('PAUSA', w / 2, h / 2);
      }
    }

    _wrapText(ctx, text, x, y, maxWidth, lineHeight) {
      // simple single-line trim for small messages
      let t = text;
      while (ctx.measureText(t).width > maxWidth && t.length > 10) t = t.slice(0, -2);
      if (t !== text) t = t.slice(0, -3) + '...';
      ctx.fillText(t, x, y);
    }

    _drawPlayer() {
      const p = this.player;
      const ctx = this.ctx;
      const ts = this.skins.truck;
      const x = p.x; // posición animada (lerp) para cambio de carril suave
      const wreck = this.state === 'wreck' ? this.wreck : null;
      const groundY = p.y + Math.sin(p.bob) * 1.2;
      const jumping = p.jump > 0 && !wreck;
      // progreso del salto (0 -> 1): arco seno para subir y bajar
      const prog = jumping ? clamp(1 - p.jump / (p.jumpMax || cfg.JUMP_DURATION), 0, 1) : 0;
      const arc = Math.sin(prog * Math.PI);            // 0 al despegar/aterrizar, 1 en el pico
      const lift = arc * cfg.JUMP_HEIGHT;              // altura visual
      const y = groundY - lift;                        // posición elevada del auto
      const boostScale = 1 + (p.jumpBoost > 0 ? (p.jumpBoost / 0.18) * 0.12 : 0);

      // haces de luz de los faros (ambiente nocturno)
      if (!jumping && !wreck && this.state !== 'idle') {
        ctx.save();
        const beam = ctx.createLinearGradient(0, y - 38, 0, y - 132);
        beam.addColorStop(0, 'rgba(254,249,195,0.15)');
        beam.addColorStop(1, 'rgba(254,249,195,0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(x - 18, y - 38); ctx.lineTo(x + 8, y - 38);
        ctx.lineTo(x + 36, y - 132); ctx.lineTo(x - 46, y - 132);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }

      ctx.save();
      // Parpadeo de intangibilidad tras un choque (solo visual: comunica que no hay daño)
      const blinking = this.invuln > 0 && (this.state === 'running' || this.state === 'tutorial');
      if (blinking) {
        const pulse = Math.abs(Math.sin(this.time * 24));
        ctx.globalAlpha = 0.28 + 0.72 * pulse;
      }
      if (jumping) {
        // escala crece en el pico (perspectiva de salto)
        const s = (1 + arc * 0.18) * boostScale;
        ctx.translate(x, y);
        ctx.scale(s, s);
        ctx.translate(-x, -y);
        ctx.globalAlpha *= 0.96;
      }

      // sombra en el suelo (se aleja y encoge con la altura)
      ctx.save();
      const shadowScale = 1 - arc * 0.45;
      ctx.translate(x + p.tilt * 10, groundY + 8 + arc * 10);
      ctx.scale(shadowScale, 0.35 * shadowScale);
      ctx.fillStyle = `rgba(0,0,0,${0.28 - arc * 0.12})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 30, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // aura de vuelo
      if (jumping) {
        ctx.save();
        ctx.globalAlpha = 0.18 + arc * 0.22;
        ctx.shadowColor = '#a78bfa';
        ctx.shadowBlur = 22;
        const ag = ctx.createRadialGradient(x, y, 4, x, y, 44);
        ag.addColorStop(0, 'rgba(167,139,250,0.55)');
        ag.addColorStop(1, 'rgba(167,139,250,0)');
        ctx.fillStyle = ag;
        ctx.beginPath(); ctx.ellipse(x, y, 44, 54, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // inclinar el auto al cambiar de carril; morro arriba al despegar; giro de derrape al chocar
      ctx.translate(x, y);
      ctx.rotate(p.tilt * 0.10 - arc * 0.16 + (wreck ? wreck.rot : 0));
      ctx.translate(-x, -y);

      // ruedas (debajo del chasis)
      ctx.fillStyle = '#0b0f17';
      roundRect(ctx, x - 28, y - 27, 8, 20, 3, true, false);
      roundRect(ctx, x + 20, y - 27, 8, 20, 3, true, false);
      roundRect(ctx, x - 28, y + 10, 8, 20, 3, true, false);
      roundRect(ctx, x + 20, y + 10, 8, 20, 3, true, false);
      ctx.fillStyle = '#6b7280';
      roundRect(ctx, x - 26, y - 23, 4, 12, 2, true, false);
      roundRect(ctx, x + 22, y - 23, 4, 12, 2, true, false);
      roundRect(ctx, x - 26, y + 14, 4, 12, 2, true, false);
      roundRect(ctx, x + 22, y + 14, 4, 12, 2, true, false);

      // carrocería deportiva (vista cenital)
      const bodyGrad = ctx.createLinearGradient(x - 24, y - 40, x + 24, y + 40);
      bodyGrad.addColorStop(0, ts.body[0]);
      bodyGrad.addColorStop(0.45, ts.body[1]);
      bodyGrad.addColorStop(1, ts.body[2]);
      ctx.fillStyle = bodyGrad;
      roundRect(ctx, x - 22, y - 38, 44, 76, 10, true, false);
      // ensanche trasero
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      roundRect(ctx, x - 24, y + 8, 48, 30, 8, true, false);

      // franja racing
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      roundRect(ctx, x - 5, y - 36, 10, 72, 4, true, false);
      ctx.fillStyle = ts.stripe;
      roundRect(ctx, x - 2, y - 34, 4, 68, 2, true, false);

      // capó / detalles
      ctx.strokeStyle = 'rgba(15,23,42,0.18)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x - 12, y - 28); ctx.lineTo(x - 8, y - 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 12, y - 28); ctx.lineTo(x + 8, y - 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 10, y + 22); ctx.lineTo(x - 10, y + 32); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 10, y + 22); ctx.lineTo(x + 10, y + 32); ctx.stroke();

      // parabrisas y techo
      const roofGrad = ctx.createLinearGradient(x, y - 18, x, y + 14);
      roofGrad.addColorStop(0, ts.roof[0]);
      roofGrad.addColorStop(1, ts.roof[1]);
      ctx.fillStyle = roofGrad;
      roundRect(ctx, x - 14, y - 14, 28, 28, 6, true, false);
      // vidrio delantero
      ctx.fillStyle = 'rgba(30,64,175,0.55)';
      roundRect(ctx, x - 11, y - 12, 22, 9, 3, true, false);
      // vidrio trasero
      ctx.fillStyle = 'rgba(30,64,175,0.35)';
      roundRect(ctx, x - 10, y + 6, 20, 6, 2, true, false);
      // brillo
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x - 8, y - 10); ctx.lineTo(x + 2, y - 10); ctx.stroke();

      // espejos
      ctx.fillStyle = ts.mirror;
      roundRect(ctx, x - 28, y - 10, 6, 10, 2, true, false);
      roundRect(ctx, x + 22, y - 10, 6, 10, 2, true, false);

      // spoiler
      ctx.fillStyle = ts.spoiler;
      roundRect(ctx, x - 20, y + 30, 40, 5, 2, true, false);

      // faros delanteros
      ctx.save();
      ctx.shadowColor = '#fde68a';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#fef9c3';
      roundRect(ctx, x - 18, y - 38, 10, 6, 2, true, false);
      roundRect(ctx, x + 8, y - 38, 10, 6, 2, true, false);
      ctx.fillStyle = '#93c5fd';
      roundRect(ctx, x - 6, y - 39, 12, 4, 2, true, false);
      ctx.restore();

      // luces traseras
      ctx.save();
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#ef4444';
      roundRect(ctx, x - 18, y + 32, 12, 5, 2, true, false);
      roundRect(ctx, x + 6, y + 32, 12, 5, 2, true, false);
      ctx.restore();

      // borde
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      roundRect(ctx, x - 22, y - 38, 44, 76, 10, false, true);

      // escudo
      if (p.shield > 0) {
        ctx.save();
        ctx.shadowColor = '#22d3ee';
        ctx.shadowBlur = 18;
        ctx.strokeStyle = 'rgba(103,232,249,0.95)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(x, y, 36, 48, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(34,211,238,0.08)';
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    _drawEntity(e) {
      const ctx = this.ctx;
      const x = laneX(e.lane, this.road);
      const y = e.y;
      ctx.save();
      ctx.translate(x, y);

      // sombra común
      ctx.fillStyle = 'rgba(0,0,0,0.20)';
      ctx.beginPath(); ctx.ellipse(0, e.h * 0.28, e.w * 0.55, 8, 0, 0, Math.PI * 2); ctx.fill();

      switch (e.type) {
        case TYPES.TRUCK: {
          // Paleta según el skin de "Tráfico" equipado (por defecto, los colores originales)
          const palettes = this.skins.traffic.trucks;
          const v = e.variant || 0;
          const pal = palettes[v % palettes.length];
          // ruedas con llanta
          ctx.fillStyle = '#0b0f17';
          roundRect(ctx, -29, -32, 7, 18, 3, true, false); roundRect(ctx, 22, -32, 7, 18, 3, true, false);
          roundRect(ctx, -29, 18, 7, 18, 3, true, false); roundRect(ctx, 22, 18, 7, 18, 3, true, false);
          ctx.fillStyle = '#6b7280';
          roundRect(ctx, -27, -28, 3, 10, 1, true, false); roundRect(ctx, 24, -28, 3, 10, 1, true, false);
          roundRect(ctx, -27, 22, 3, 10, 1, true, false); roundRect(ctx, 24, 22, 3, 10, 1, true, false);

          // chasis
          const g = ctx.createLinearGradient(-24, -45, 24, 45);
          g.addColorStop(0, pal.body[0]); g.addColorStop(1, pal.body[1]);
          ctx.fillStyle = g; roundRect(ctx, -24, -45, 48, 90, 8, true, false);

          // caja / carga
          ctx.fillStyle = pal.cargo; roundRect(ctx, -20, -40, 40, 52, 5, true, false);
          if (v === 2) { // plataforma con cajas
            ctx.fillStyle = '#b45309';
            roundRect(ctx, -17, -36, 15, 14, 2, true, false); roundRect(ctx, 2, -36, 15, 14, 2, true, false);
            roundRect(ctx, -17, -18, 15, 14, 2, true, false); roundRect(ctx, 2, -18, 15, 14, 2, true, false);
            ctx.fillStyle = '#d97706';
            roundRect(ctx, -15, -34, 11, 4, 1, true, false); roundRect(ctx, 4, -34, 11, 4, 1, true, false);
          } else if (v === 3) { // reparto con franja
            ctx.fillStyle = pal.stripe; ctx.fillRect(-20, -14, 40, 8);
            ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-20, -12, 40, 2);
          } else { // contenedor con remaches
            ctx.fillStyle = 'rgba(0,0,0,0.08)';
            for (let ly = -34; ly < 8; ly += 10) ctx.fillRect(-20, ly, 40, 2);
            ctx.fillStyle = 'rgba(0,0,0,0.12)';
            for (let ry = -34; ry < 10; ry += 12) { ctx.beginPath(); ctx.arc(-16, ry, 1.2, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(16, ry, 1.2, 0, Math.PI * 2); ctx.fill(); }
          }
          // bisagra caja
          ctx.fillStyle = 'rgba(15,23,42,0.18)'; roundRect(ctx, -20, 10, 40, 3, 1, true, false);

          // cabina
          ctx.fillStyle = pal.cab; roundRect(ctx, -21, 16, 42, 27, 6, true, false);
          ctx.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(ctx, -18, 18, 36, 8, 3, true, false);
          // parabrisas
          const glass = ctx.createLinearGradient(0, 18, 0, 30);
          glass.addColorStop(0, '#dbeafe'); glass.addColorStop(1, '#93c5fd');
          ctx.fillStyle = glass; roundRect(ctx, -15, 19, 30, 11, 3, true, false);
          ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(-10, 20); ctx.lineTo(-2, 20); ctx.stroke();
          // techo cabina
          ctx.fillStyle = pal.cab; roundRect(ctx, -14, 32, 28, 9, 3, true, false);
          // espejos
          ctx.fillStyle = '#111827'; roundRect(ctx, -26, 20, 5, 8, 2, true, false); roundRect(ctx, 21, 20, 5, 8, 2, true, false);

          // luces delanteras
          ctx.save();
          ctx.shadowColor = '#fde68a'; ctx.shadowBlur = 8;
          ctx.fillStyle = '#fef9c3';
          roundRect(ctx, -17, -45, 11, 6, 2, true, false); roundRect(ctx, 6, -45, 11, 6, 2, true, false);
          ctx.restore();
          // luces techo
          ctx.fillStyle = '#fde68a'; roundRect(ctx, -6, -46, 4, 3, 1, true, false); roundRect(ctx, 2, -46, 4, 3, 1, true, false);
          // traseras
          ctx.fillStyle = '#ef4444';
          roundRect(ctx, -17, 38, 11, 5, 2, true, false); roundRect(ctx, 6, 38, 11, 5, 2, true, false);

          ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1; roundRect(ctx, -24, -45, 48, 90, 8, false, true);
          break;
        }
        case TYPES.TANK: { // camión cisterna (antes tanque)
          const palettes = this.skins.traffic.tanks;
          const pal = palettes[(e.variant || 0) % palettes.length];
          // ruedas + llanta
          ctx.fillStyle = '#0b0f17';
          roundRect(ctx, -31, -58, 8, 18, 3, true, false); roundRect(ctx, 23, -58, 8, 18, 3, true, false);
          roundRect(ctx, -31, 36, 8, 18, 3, true, false); roundRect(ctx, 23, 36, 8, 18, 3, true, false);
          ctx.fillStyle = '#6b7280';
          roundRect(ctx, -29, -54, 4, 10, 1, true, false); roundRect(ctx, 25, -54, 4, 10, 1, true, false);
          roundRect(ctx, -29, 40, 4, 10, 1, true, false); roundRect(ctx, 25, 40, 4, 10, 1, true, false);

          // acople
          ctx.fillStyle = '#374151'; roundRect(ctx, -10, -34, 20, 8, 2, true, false);

          // cabina
          ctx.fillStyle = pal.cab; roundRect(ctx, -22, -66, 44, 34, 6, true, false);
          const cabGlass = ctx.createLinearGradient(0, -62, 0, -48);
          cabGlass.addColorStop(0, '#dbeafe'); cabGlass.addColorStop(1, '#93c5fd');
          ctx.fillStyle = cabGlass; roundRect(ctx, -16, -62, 32, 12, 3, true, false);
          ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-11, -61); ctx.lineTo(-3, -61); ctx.stroke();
          ctx.fillStyle = pal.cab; roundRect(ctx, -14, -46, 28, 8, 2, true, false);
          // espejos y faros
          ctx.fillStyle = '#111827'; roundRect(ctx, -27, -58, 5, 9, 2, true, false); roundRect(ctx, 22, -58, 5, 9, 2, true, false);
          ctx.save(); ctx.shadowColor = '#fde68a'; ctx.shadowBlur = 8; ctx.fillStyle = '#fef9c3';
          roundRect(ctx, -18, -68, 10, 5, 2, true, false); roundRect(ctx, 8, -68, 10, 5, 2, true, false); ctx.restore();

          // cisterna
          const tg = ctx.createLinearGradient(-26, -28, 26, 40);
          tg.addColorStop(0, pal.band); tg.addColorStop(0.35, pal.tank); tg.addColorStop(1, pal.dark);
          ctx.fillStyle = tg; roundRect(ctx, -26, -30, 52, 86, 24, true, false);
          ctx.fillStyle = pal.tank; ctx.beginPath(); ctx.ellipse(0, -28, 26, 11, 0, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(0, 54, 26, 11, 0, 0, Math.PI * 2); ctx.fill();
          // tapa superior
          ctx.fillStyle = pal.dark; roundRect(ctx, -7, -12, 14, 10, 3, true, false);
          ctx.fillStyle = 'rgba(255,255,255,0.2)'; roundRect(ctx, -5, -10, 10, 3, 1, true, false);
          // aros
          ctx.strokeStyle = pal.dark; ctx.lineWidth = 3;
          for (let by = -10; by < 50; by += 18) { ctx.beginPath(); ctx.moveTo(-25, by); ctx.lineTo(25, by); ctx.stroke(); }
          // franja de seguridad
          ctx.fillStyle = '#fbbf24'; roundRect(ctx, -26, 10, 52, 4, 1, true, false);
          ctx.fillStyle = '#111827'; for (let sx = -24; sx < 24; sx += 10) ctx.fillRect(sx, 10, 5, 4);
          // brillo lateral
          ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-16, -18); ctx.lineTo(-16, 44); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; roundRect(ctx, -26, -30, 52, 86, 24, false, true);
          break;
        }
        case TYPES.CONE: {
          // zona de construcción más visible
          ctx.fillStyle = '#f59e0b'; roundRect(ctx, -32, -8, 64, 16, 4, true, false);
          ctx.fillStyle = '#1f2937';
          for (let i = -28; i <= 28; i += 14) { ctx.save(); ctx.translate(i, 0); ctx.rotate(-0.35); ctx.fillRect(-4, -10, 8, 20); ctx.restore(); }
          ctx.fillStyle = '#fbbf24'; roundRect(ctx, -34, -10, 68, 4, 2, true, false); roundRect(ctx, -34, 6, 68, 4, 2, true, false);
          cone(ctx, -16, 12); cone(ctx, 16, 12);
          // lucecita
          ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(0, -14, 4, 0, Math.PI * 2); ctx.fill();
          break;
        }
        case TYPES.POTHOLE: {
          ctx.fillStyle = '#6b7280'; ctx.beginPath(); ctx.ellipse(0, 0, 30, 18, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#3f3f46'; ctx.beginPath(); ctx.ellipse(0, 2, 22, 11, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#27272a'; ctx.beginPath(); ctx.ellipse(2, 4, 13, 6, -0.2, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#a1a1aa'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, 30, 18, 0, 0, Math.PI * 2); ctx.stroke();
          // grietas
          ctx.strokeStyle = '#71717a'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(-18, -6); ctx.lineTo(-8, 0); ctx.lineTo(-14, 8); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(16, -4); ctx.lineTo(8, 2); ctx.lineTo(12, 10); ctx.stroke();
          break;
        }
        case TYPES.SHIELD: {
          const pulse = 0.5 + 0.5 * Math.sin(this.time * 5);
          ctx.save();
          ctx.translate(0, Math.sin(this.time * 4 + 0.5) * 2);
          glowCircle(ctx, 0, 0, 15 + pulse * 2, PALETTE.cyan);
          ctx.fillStyle = '#0e7490'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = `rgba(165,243,252,${0.55 + pulse * 0.4})`; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = '#ecfeff';
          ctx.beginPath();
          ctx.moveTo(0, -10); ctx.lineTo(8, -6); ctx.lineTo(8, 2);
          ctx.quadraticCurveTo(8, 8, 0, 11); ctx.quadraticCurveTo(-8, 8, -8, 2);
          ctx.lineTo(-8, -6); ctx.closePath(); ctx.fill();
          ctx.restore();
          break;
        }
        case TYPES.BOOST: {
          const pulse = 0.5 + 0.5 * Math.sin(this.time * 5 + 1);
          ctx.save();
          ctx.translate(0, Math.sin(this.time * 4 + 1.5) * 2);
          glowCircle(ctx, 0, 0, 15 + pulse * 2, PALETTE.pink);
          ctx.fillStyle = '#9d174d'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = `rgba(251,207,232,${0.55 + pulse * 0.4})`; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = '#fff1f2';
          ctx.beginPath();
          ctx.moveTo(2, -11); ctx.lineTo(-7, 1); ctx.lineTo(-1, 1); ctx.lineTo(-3, 11);
          ctx.lineTo(7, -2); ctx.lineTo(1, -2); ctx.closePath(); ctx.fill();
          ctx.restore();
          break;
        }
        case TYPES.RAMP: {
          const pulse = 0.5 + 0.5 * Math.sin(this.time * 5 + 2);
          ctx.save();
          ctx.translate(0, Math.sin(this.time * 4 + 2.5) * 2);
          ctx.shadowColor = PALETTE.violet; ctx.shadowBlur = 10;
          const g = ctx.createLinearGradient(0, -24, 0, 24); g.addColorStop(0, '#c4b5fd'); g.addColorStop(1, '#6d28d9');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(-26, 26); ctx.lineTo(26, 26); ctx.lineTo(18, -26); ctx.lineTo(-18, -26); ctx.closePath(); ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#f5f3ff';
          ctx.fillRect(-14, -12, 28, 5); ctx.fillRect(-11, 0, 22, 5); ctx.fillRect(-9, 12, 18, 5);
          ctx.strokeStyle = `rgba(237,233,254,${0.55 + pulse * 0.4})`; ctx.lineWidth = 2; ctx.stroke();
          label(ctx, 'RAMPA', '#f5f3ff');
          ctx.restore();
          break;
        }
        case TYPES.COIN: {
          const pulse = 0.5 + 0.5 * Math.sin(this.time * 6 + 0.7);
          ctx.save();
          ctx.translate(0, Math.sin(this.time * 5 + 0.3) * 1.5);
          glowCircle(ctx, 0, 0, 13 + pulse * 2, '#facc15');
          ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#ca8a04'; ctx.lineWidth = 2.5; ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(0, 0, 8.5, -2.2, -1.1); ctx.stroke();
          ctx.fillStyle = '#713f12'; ctx.font = `900 15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('$', 0, 1);
          ctx.restore();
          break;
        }
        case TYPES.HEART: {
          const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
          ctx.save();
          ctx.translate(0, Math.sin(this.time * 5 + 0.9) * 2);
          ctx.scale(1 + pulse * 0.06, 1 + pulse * 0.06);
          glowCircle(ctx, 0, 0, 18 + pulse * 3, PALETTE.red);
          ctx.fillStyle = '#fecdd3';
          ctx.beginPath();
          ctx.moveTo(0, 13);
          ctx.bezierCurveTo(-20, 1, -13, -15, 0, -7);
          ctx.bezierCurveTo(13, -15, 20, 1, 0, 13);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#be123c'; ctx.lineWidth = 2; ctx.stroke();
          ctx.restore();
          break;
        }
      }
      ctx.restore();
    }
  }

  function roundRect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  function label(ctx, text, color) {
    ctx.fillStyle = color;
    ctx.font = `800 9px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, -2);
  }

  function cone(ctx, x, y) {
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(x, y - 18);
    ctx.lineTo(x + 10, y + 6);
    ctx.lineTo(x - 10, y + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(x - 6, y - 6, 12, 4);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(x - 12, y + 6, 24, 4);
  }

  function glowCircle(ctx, x, y, radius, color) {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  window.RTGame = Game;
})();