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
      this.state = 'idle'; // idle | running | paused | over | tutorial
      this.reset();
      this._bindInput();
      this._lastTs = 0;
      this._raf = null;
      this.loop = this.loop.bind(this);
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
        slow: 0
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
      this.combo = 0;
      this.shake = 0;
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

      // touch swipe
      let touchX = null;
      this.canvas.addEventListener('touchstart', (e) => {
        if (e.touches.length) touchX = e.touches[0].clientX;
      }, { passive: true });
      this.canvas.addEventListener('touchend', (e) => {
        if (touchX == null) return;
        const endX = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : touchX;
        const dx = endX - touchX;
        if (Math.abs(dx) > 25) this.move(dx > 0 ? 1 : -1);
        touchX = null;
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
      this._spawnBurst(this.player.x, this.player.y + 34, dir < 0 ? '#93c5fd' : '#60a5fa', 8);
      this._spawnBurst(this.player.x, this.player.y + 34, '#e5e7eb', 5);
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
      this._emitHud();
      if (!this._raf) this._raf = requestAnimationFrame(this.loop);
    }

    pause() {
      if (this.state === 'running') { this.state = 'paused'; this._emitHud(); }
      else if (this.state === 'paused') { this.state = 'running'; this._lastTs = 0; this._emitHud(); if (!this._raf) this._raf = requestAnimationFrame(this.loop); }
    }

    stop() { this.state = 'idle'; }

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
        const texts = ['RAICING', 'ZONA 50', 'TURBO', '¡CUIDADO!', 'SALIDA 2', 'PEAJE', 'GASOLINERA', 'RESTAURANTE', 'KM 12'];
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
        ctx.font = 'bold 10px system-ui, sans-serif';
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

    _msg(text) {
      this.messages.push({ text, ttl: 2600 });
    }

    _endTutorial() {
      this.state = 'over';
      this._emitHud();
      this.onGameOver({
        score: Math.floor(this.score),
        distance: Math.floor(this.distance / 10),
        mode: 'tutorial',
        reason: 'tutorial_done'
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

    _spawnPattern() {
      // Never block all lanes. Pick 1 or 2 lanes to occupy.
      const lanes = [0, 1, 2];
      // shuffle
      for (let i = lanes.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }

      const difficulty = Math.min(1, this.distance / 9000); // 0..1 (sube más rápido)
      const maxBlock = difficulty > 0.35 ? 2 : 1; // antes puede haber 2 carriles bloqueados
      const blockCount = 1 + (Math.random() < (0.15 + difficulty * 0.65) ? (maxBlock - 1) : 0);
      const blocked = new Set(lanes.slice(0, Math.min(blockCount, cfg.LANES - 1))); // siempre deja >=1 libre

      for (const lane of blocked) {
        const type = this._pickObstacle(difficulty);
        this.entities.push(this._makeEntity(type, lane, -120 - rand(0, 60)));
      }

      // Maybe spawn a pickup in a free lane
      if (Math.random() < 0.45) {
        const free = lanes.filter(l => !blocked.has(l));
        if (free.length) {
          const pType = this._pickPickup();
          this.entities.push(this._makeEntity(pType, choice(free), -160 - rand(0, 120)));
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
      if (this.state === 'paused' || this.state === 'over') { this.render(); this._raf = requestAnimationFrame(this.loop); return; }
      if (!this._lastTs) this._lastTs = ts;
      const dt = Math.min(0.05, (ts - this._lastTs) / 1000); // cap delta
      this._lastTs = ts;
      this.update(dt, ts);
      this.render();
      this._raf = requestAnimationFrame(this.loop);
    }

    update(dt) {
      const p = this.player;
      // speed & difficulty ramp (velocidad objetivo por distancia)
      const targetSpeed = Math.min(cfg.MAX_SPEED, cfg.BASE_SPEED + this.distance * cfg.SPEED_RAMP);
      // la rampa da un impulso de velocidad además del salto; el bache baja la velocidad
      const rampBoost = p.jump > 0 ? cfg.JUMP_SPEED_BOOST : 0;
      const desiredSpeed = p.slow > 0
        ? Math.max(cfg.BASE_SPEED * 0.75, targetSpeed * 0.6)
        : Math.min(cfg.MAX_SPEED + 120, targetSpeed + rampBoost);
      // Suavizado: el mundo NUNCA salta de golpe hacia adelante/atrás (evita el vaivén)
      this.speed += (desiredSpeed - this.speed) * (1 - Math.exp(-6 * dt));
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
      if (p.slow > 0) p.slow -= dt;
      if (this.shake > 0) this.shake -= dt;

      // Velocidad del mundo: avance continuo y suave (árboles, cartel, líneas y vehículos)
      const worldSpeed = this.speed;
      this.distance += worldSpeed * dt;
      // scroll continuo hacia ADELANTE; el módulo se aplica solo al dibujar
      this.lineOffset += worldSpeed * dt;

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
          this.entities.push(this._makeEntity(TYPES.HEART, choice(lanes), -150));
          this._msg('¡Un corazón viene en camino!');
        }
      }

      // Animación suave de cambio de carril (lerp) + inclinación
      const lerpFactor = 1 - Math.exp(-14 * dt);
      p.x += (p.targetX - p.x) * lerpFactor;
      p.tilt += (-p.tilt) * Math.min(1, dt * 8);
      p.bob += dt * (p.slow > 0 ? 5 : 9);

      // Estela del auto (más intensa en salto/rampa)
      if (this.state === 'running' || this.state === 'tutorial') {
        if (!this._trailTimer) this._trailTimer = 0;
        this._trailTimer -= dt;
        if (this._trailTimer <= 0) {
          const jumping = p.jump > 0;
          this.player.trail.push({ x: p.x + rand(-6, 6), y: p.y + 36, r: rand(3, jumping ? 8 : 6), a: jumping ? 0.75 : 0.55, vy: rand(20, 50), color: jumping ? '#c4b5fd' : '#94a3b8' });
          if (jumping) this.player.trail.push({ x: p.x + rand(-10, 10), y: p.y + 30, r: rand(2, 5), a: 0.6, vy: rand(30, 80), color: '#fde68a' });
          if (this.player.trail.length > 40) this.player.trail.shift();
          this._trailTimer = jumping ? 0.018 : 0.03;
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
              this.score += 80;
              this._spawnBurst(px, py - 8, '#c4b5fd', 10);
              this._spawnBurst(px, py - 8, '#fde68a', 6);
              this._msg('¡Sobrevolaste el obstáculo! +80');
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
      // messages
      this.messages.forEach(m => m.ttl -= dt * 1000);
      this.messages = this.messages.filter(m => m.ttl > 0);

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
        if (e.type === TYPES.SHIELD) { p.shield = 6; this.score += 25; this._spawnBurst(ex, e.y, '#22d3ee', 14); this._msg('¡Escudo activado!'); }
        else if (e.type === TYPES.BOOST) { this.score += 120; this._spawnBurst(ex, e.y, '#f472b6', 14); this._msg('+120 puntos'); }
        else if (e.type === TYPES.RAMP) {
          p.jump = p.jumpMax = cfg.JUMP_DURATION; // tiempo en el aire (sobrevuela obstáculos)
          p.jumpBoost = 0.18;                     // animación de despegue
          this.score += 80;
          this.shake = 0.12;
          this._spawnBurst(ex, e.y, '#a78bfa', 24);
          this._spawnBurst(ex, e.y, '#fde68a', 12);
          this._spawnBurst(p.x, p.y + 10, '#e9d5ff', 10);
          this._msg('¡Rampa! ¡Vas volando!');
        }
        else if (e.type === TYPES.COIN) { this.score += 50; this._spawnBurst(ex, e.y, '#facc15', 10); }
        else if (e.type === TYPES.HEART) {
          if (this.lives < cfg.LIVES) {
            this.lives += 1;
            this.score += 50;
            this._spawnBurst(ex, e.y, '#ef4444', 18);
            this._spawnBurst(ex, e.y, '#fecdd3', 10);
            this._msg('¡Vida recuperada! ❤️');
            this._emitHud();
          } else {
            this.score += 25;
            this._spawnBurst(ex, e.y, '#f9a8d4', 10);
            this._msg('Corazón: +25 puntos');
          }
        }
        return;
      }
      if (p.shield > 0) { p.shield = 0; e.dead = true; this.invuln = 1; this._spawnBurst(ex, e.y, '#67e8f9', 18); this._msg('El escudo absorbió el golpe.'); return; }
      if (this.invuln > 0) return;

      if (e.type === TYPES.POTHOLE) {
        e.dead = true;
        p.slow = 1.5;
        this.score = Math.max(0, this.score - 40);
        this.invuln = 0.6;
        this.shake = 0.35;
        this._spawnBurst(ex, e.y, '#9ca3af', 10);
        this._msg('¡Bache! -40 puntos y pierdes velocidad.');
        return;
      }

      // hard crash: truck/tank/cone
      e.dead = true;
      this.lives -= 1;
      this.invuln = 1.5;
      this.combo = 0;
      this.shake = 0.5;
      this._spawnBurst(ex, e.y, '#fb923c', 18);
      this._spawnBurst(ex, e.y, '#fef08a', 10);
      this._msg('¡Choque! -1 vida');
      if (this.lives <= 0) {
        this.lives = 0;
        this._gameOver('crash');
      }
    }

    _gameOver(reason) {
      this.state = 'over';
      this._emitHud();
      this.onGameOver({
        score: Math.floor(this.score),
        distance: Math.floor(this.distance / 10),
        mode: this.mode,
        reason
      });
    }

    _emitHud() {
      // El nivel SOLO sube con la distancia (nunca baja por baches/impulsos)
      const level = this.distance < 4000 ? 'Fácil'
        : this.distance < 12000 ? 'Medio'
        : this.distance < 24000 ? 'Difícil' : 'Extremo';
      this.onHud({
        score: Math.floor(this.score),
        distance: Math.floor(this.distance / 10),
        lives: this.lives,
        level,
        state: this.state
      });
    }

    render() {
      const ctx = this.ctx;
      const w = this.w, h = this.h;
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      // camera shake on impact (solo horizontal: nunca parece que el auto retrocede)
      if (this.shake > 0) {
        const mag = this.shake * 8;
        ctx.translate(rand(-mag, mag), 0);
      }

      // background grass gradient
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#1a5c34');
      g.addColorStop(1, '#0f3d23');
      ctx.fillStyle = g;
      ctx.fillRect(-10, -10, w + 20, h + 20);

      // franjas suaves de pasto (ciclo 120, mismo scroll que la carretera)
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      const grassStep = 120;
      const grassOff = ((this.lineOffset % grassStep) + grassStep) % grassStep;
      for (let y = -grassStep + grassOff; y < h + grassStep; y += grassStep) {
        ctx.fillRect(0, y, w, 46);
      }

      // road
      const r = this.road;
      const rg = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
      rg.addColorStop(0, '#343a44');
      rg.addColorStop(0.5, '#555d69');
      rg.addColorStop(1, '#343a44');
      ctx.fillStyle = rg;
      roundRect(ctx, r.x, -10, r.w, h + 20, 6, true, false);
      // textura suave de asfalto (scroll continuo, sin saltos)
      ctx.fillStyle = 'rgba(255,255,255,0.025)';
      const texStep = 40;
      const texOff = ((this.lineOffset % texStep) + texStep) % texStep;
      for (let ty = -texStep + texOff; ty < h + texStep; ty += texStep) {
        ctx.fillRect(r.x + 8, ty, r.w - 16, 1);
      }

      // Hombros rojo/blanco: ciclo COMPLETO de 120px (rojo + blanco).
      // Recortados a la pista: no aparecen "luces" flotando sobre el pasto al arrancar.
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x - 10, 0, r.w + 20, h);
      ctx.clip();
      const cycle = 120;
      const phase = ((this.lineOffset % cycle) + cycle) % cycle;
      for (let y = -cycle + phase; y < h + cycle; y += cycle) {
        // lado izquierdo: rojo arriba, blanco abajo
        ctx.fillStyle = '#ef4444';
        roundRect(ctx, r.x - 8, y, 8, 30, 2, true, false);
        ctx.fillStyle = '#f3f4f6';
        roundRect(ctx, r.x - 8, y + 30, 8, 30, 2, true, false);
        // lado derecho: fase opuesta (blanco arriba, rojo abajo)
        ctx.fillStyle = '#f3f4f6';
        roundRect(ctx, r.x + r.w, y, 8, 30, 2, true, false);
        ctx.fillStyle = '#ef4444';
        roundRect(ctx, r.x + r.w, y + 30, 8, 30, 2, true, false);
      }
      ctx.restore();

      // lane lines (dashed, animated) - ciclo 60
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 4;
      ctx.setLineDash([36, 24]);
      ctx.lineCap = 'butt';
      for (let i = 1; i < cfg.LANES; i++) {
        const x = r.x + i * r.laneW;
        ctx.beginPath();
        ctx.lineDashOffset = -this.lineOffset;
        ctx.moveTo(x, -60);
        ctx.lineTo(x, h + 60);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // subtle lane glow at player lane
      const activeX = r.x + this.player.lane * r.laneW;
      const lg = ctx.createLinearGradient(activeX, 0, activeX + r.laneW, 0);
      lg.addColorStop(0, 'rgba(96,165,250,0)');
      lg.addColorStop(0.5, 'rgba(96,165,250,0.06)');
      lg.addColorStop(1, 'rgba(96,165,250,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(activeX, 0, r.laneW, h);

      // speed lines
      const speedRatio = clamp((this.speed - cfg.BASE_SPEED) / (cfg.MAX_SPEED - cfg.BASE_SPEED), 0, 1);
      if (speedRatio > 0.15) {
        ctx.strokeStyle = `rgba(255,255,255,${0.04 + speedRatio * 0.12})`;
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const lx = r.x + 20 + (i * 47) % (r.w - 40);
          const ly = ((i * 130 + this.lineOffset * 2) % (h + 120)) - 60;
          ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly + 30 + speedRatio * 30); ctx.stroke();
        }
      }

      // Escenario SIEMPRE visible: se dibuja sobre la pista y las franjas,
      // igual que en la carretera (el cartel nunca queda tapado por las rayas).
      for (const s of this.scenery) this._drawScenery(s);
      if (this.roadSign) this._drawRoadSign(this.roadSign);

      // player trail
      for (const t of this.player.trail) {
        ctx.fillStyle = `rgba(148,163,184,${t.a * 0.35})`;
        ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
      }

      // entities (sorted by y for depth)
      const sorted = this.entities.slice().sort((a, b) => a.y - b.y);
      for (const e of sorted) this._drawEntity(e);

      // player
      this._drawPlayer();

      // particles
      for (const part of this.particles) {
        ctx.globalAlpha = clamp(part.life / part.maxLife, 0, 1);
        ctx.fillStyle = part.color;
        ctx.beginPath(); ctx.arc(part.x, part.y, part.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // vignette
      const vg = ctx.createRadialGradient(w / 2, h * 0.55, h * 0.2, w / 2, h * 0.55, h * 0.85);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.35)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);

      ctx.restore();

      // messages (outside shake)
      if (this.messages.length) {
        const msg = this.messages[this.messages.length - 1];
        ctx.save();
        ctx.globalAlpha = Math.min(1, msg.ttl / 400);
        ctx.fillStyle = 'rgba(15,23,42,0.88)';
        const text = msg.text;
        ctx.font = 'bold 16px system-ui, sans-serif';
        const tw = Math.min(w - 60, ctx.measureText(text).width);
        const boxW = Math.min(w - 40, tw + 30);
        const x = (w - boxW) / 2;
        roundRect(ctx, x, 18, boxW, 42, 10, true, false);
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.5;
        roundRect(ctx, x, 18, boxW, 42, 10, false, true);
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
        ctx.font = 'bold 14px system-ui, sans-serif';
        const boxW = Math.min(w - 28, ctx.measureText(text).width + 26);
        const bx = (w - boxW) / 2;
        const by = 68;
        ctx.fillStyle = 'rgba(15,23,42,0.94)';
        roundRect(ctx, bx, by, boxW, 40, 10, true, false);
        ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 1.5;
        roundRect(ctx, bx, by, boxW, 40, 10, false, true);
        ctx.fillStyle = '#ede9fe'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        this._wrapText(ctx, text, w / 2, by + 20, boxW - 18, 16);

        if (this.tutorialTarget !== null && this.tutorialTarget !== undefined) {
          const tx = laneX(this.tutorialTarget, this.road);
          const pulse = 0.65 + Math.sin(Date.now() * 0.006) * 0.3;
          ctx.globalAlpha = pulse;
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.moveTo(tx, 116); ctx.lineTo(tx - 11, 136); ctx.lineTo(tx + 11, 136);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2; ctx.stroke();
        }
        ctx.restore();
      }

      // pause label
      if (this.state === 'paused') {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 34px system-ui, sans-serif';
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
      const x = p.x; // posición animada (lerp) para cambio de carril suave
      const groundY = p.y + Math.sin(p.bob) * 1.2;
      const jumping = p.jump > 0;
      // progreso del salto (0 -> 1): arco seno para subir y bajar
      const prog = jumping ? clamp(1 - p.jump / (p.jumpMax || cfg.JUMP_DURATION), 0, 1) : 0;
      const arc = Math.sin(prog * Math.PI);            // 0 al despegar/aterrizar, 1 en el pico
      const lift = arc * cfg.JUMP_HEIGHT;              // altura visual
      const y = groundY - lift;                        // posición elevada del auto
      const boostScale = 1 + (p.jumpBoost > 0 ? (p.jumpBoost / 0.18) * 0.12 : 0);

      ctx.save();
      if (jumping) {
        // escala crece en el pico (perspectiva de salto)
        const s = (1 + arc * 0.18) * boostScale;
        ctx.translate(x, y);
        ctx.scale(s, s);
        ctx.translate(-x, -y);
        ctx.globalAlpha = 0.96;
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

      // inclinar el auto al cambiar de carril; morro arriba al despegar
      ctx.translate(x, y);
      ctx.rotate(p.tilt * 0.10 - arc * 0.16);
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
      bodyGrad.addColorStop(0, '#7dd3fc');
      bodyGrad.addColorStop(0.45, '#3b82f6');
      bodyGrad.addColorStop(1, '#1d4ed8');
      ctx.fillStyle = bodyGrad;
      roundRect(ctx, x - 22, y - 38, 44, 76, 10, true, false);
      // ensanche trasero
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      roundRect(ctx, x - 24, y + 8, 48, 30, 8, true, false);

      // franja racing
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      roundRect(ctx, x - 5, y - 36, 10, 72, 4, true, false);
      ctx.fillStyle = '#e0f2fe';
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
      roofGrad.addColorStop(0, '#e0f2fe');
      roofGrad.addColorStop(1, '#7dd3fc');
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
      ctx.fillStyle = '#1e40af';
      roundRect(ctx, x - 28, y - 10, 6, 10, 2, true, false);
      roundRect(ctx, x + 22, y - 10, 6, 10, 2, true, false);

      // spoiler
      ctx.fillStyle = '#1e3a8a';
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
          const palettes = [
            { body: ['#fb923c', '#c2410c'], cargo: '#fed7aa', stripe: '#f59e0b', cab: '#9a3412' },
            { body: ['#60a5fa', '#1d4ed8'], cargo: '#dbeafe', stripe: '#22d3ee', cab: '#1e40af' },
            { body: ['#f87171', '#b91c1c'], cargo: '#fecaca', stripe: '#fbbf24', cab: '#7f1d1d' },
            { body: ['#f3f4f6', '#9ca3af'], cargo: '#ffffff', stripe: '#2563eb', cab: '#374151' }
          ];
          const v = e.variant || 0;
          const pal = palettes[v];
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
          const palettes = [
            { tank: '#94a3b8', dark: '#475569', band: '#cbd5e1', cab: '#334155' },
            { tank: '#a3e635', dark: '#3f6212', band: '#d9f99d', cab: '#365314' },
            { tank: '#38bdf8', dark: '#0369a1', band: '#bae6fd', cab: '#0c4a6e' }
          ];
          const pal = palettes[e.variant % palettes.length];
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
          glowCircle(ctx, 0, 0, 20, '#22d3ee');
          ctx.strokeStyle = '#a5f3fc'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = '#ecfeff'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('S', 0, 1);
          break;
        }
        case TYPES.BOOST: {
          glowCircle(ctx, 0, 0, 20, '#f472b6');
          ctx.fillStyle = '#fdf2f8'; ctx.font = 'bold 18px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('+', 0, 1);
          break;
        }
        case TYPES.RAMP: {
          const g = ctx.createLinearGradient(0, -24, 0, 24); g.addColorStop(0, '#a78bfa'); g.addColorStop(1, '#6d28d9');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(-26, 26); ctx.lineTo(26, 26); ctx.lineTo(18, -26); ctx.lineTo(-18, -26); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ddd6fe';
          ctx.fillRect(-14, -12, 28, 5); ctx.fillRect(-11, 0, 22, 5); ctx.fillRect(-9, 12, 18, 5);
          ctx.strokeStyle = '#c4b5fd'; ctx.lineWidth = 1; ctx.stroke();
          label(ctx, 'RAMPA', '#f5f3ff');
          break;
        }
        case TYPES.COIN: {
          glowCircle(ctx, 0, 0, 16, '#facc15');
          ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#ca8a04'; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = '#713f12'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('$', 0, 1);
          break;
        }
        case TYPES.HEART: {
          glowCircle(ctx, 0, 0, 20, '#ef4444');
          ctx.fillStyle = '#fecdd3';
          ctx.beginPath();
          ctx.moveTo(0, 13);
          ctx.bezierCurveTo(-20, 1, -13, -15, 0, -7);
          ctx.bezierCurveTo(13, -15, 20, 1, 0, 13);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#be123c'; ctx.lineWidth = 2; ctx.stroke();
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
    ctx.font = 'bold 9px system-ui, sans-serif';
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
    ctx.shadowBlur = 14;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  window.RTGame = Game;
})();