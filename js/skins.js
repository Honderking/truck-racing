// Truck Racing - catálogo de skins locales (se compran con monedas del juego)
(function () {
  // Paletas originales del tráfico (skin "classic")
  const CLASSIC_TRUCKS = [
    { body: ['#fb923c', '#c2410c'], cargo: '#fed7aa', stripe: '#f59e0b', cab: '#9a3412' },
    { body: ['#60a5fa', '#1d4ed8'], cargo: '#dbeafe', stripe: '#22d3ee', cab: '#1e40af' },
    { body: ['#f87171', '#b91c1c'], cargo: '#fecaca', stripe: '#fbbf24', cab: '#7f1d1d' },
    { body: ['#f3f4f6', '#9ca3af'], cargo: '#ffffff', stripe: '#2563eb', cab: '#374151' }
  ];
  const CLASSIC_TANKS = [
    { tank: '#94a3b8', dark: '#475569', band: '#cbd5e1', cab: '#334155' },
    { tank: '#a3e635', dark: '#3f6212', band: '#d9f99d', cab: '#365314' },
    { tank: '#38bdf8', dark: '#0369a1', band: '#bae6fd', cab: '#0c4a6e' }
  ];

  const CATALOG = {
    truck: {
      label: 'Camión',
      icon: '🚚',
      items: [
        {
          id: 'classic', name: 'Azul clásico', price: 0,
          desc: 'El camión de siempre.',
          body: ['#7dd3fc', '#3b82f6', '#1d4ed8'], roof: ['#e0f2fe', '#7dd3fc'],
          stripe: '#e0f2fe', mirror: '#1e40af', spoiler: '#1e3a8a'
        },
        {
          id: 'fire', name: 'Rojo fuego', price: 80,
          desc: 'Arde la carretera.',
          body: ['#fca5a5', '#ef4444', '#991b1b'], roof: ['#fee2e2', '#fca5a5'],
          stripe: '#fff1f2', mirror: '#7f1d1d', spoiler: '#7f1d1d'
        },
        {
          id: 'neon', name: 'Neón cian', price: 120,
          desc: 'Brilla en la noche.',
          body: ['#a5f3fc', '#22d3ee', '#0e7490'], roof: ['#ecfeff', '#a5f3fc'],
          stripe: '#f0fdff', mirror: '#155e75', spoiler: '#164e63'
        },
        {
          id: 'violet', name: 'Violeta plasma', price: 150,
          desc: 'Pura energía violeta.',
          body: ['#d8b4fe', '#a855f7', '#6d28d9'], roof: ['#f3e8ff', '#d8b4fe'],
          stripe: '#faf5ff', mirror: '#5b21b6', spoiler: '#4c1d95'
        },
        {
          id: 'shadow', name: 'Sombra', price: 180,
          desc: 'Sigiloso y elegante.',
          body: ['#94a3b8', '#334155', '#0f172a'], roof: ['#e2e8f0', '#94a3b8'],
          stripe: '#38bdf8', mirror: '#1e293b', spoiler: '#020617'
        },
        {
          id: 'gold', name: 'Dorado legendario', price: 250,
          desc: 'Para campeones.',
          body: ['#fef08a', '#f59e0b', '#b45309'], roof: ['#fffbeb', '#fde68a'],
          stripe: '#ffffff', mirror: '#92400e', spoiler: '#78350f'
        }
      ]
    },

    road: {
      label: 'Carretera',
      icon: '🛣️',
      items: [
        {
          id: 'classic', name: 'Asfalto clásico', price: 0,
          desc: 'Gris original con bordes amarillos.',
          asphalt: ['#343a44', '#555d69', '#343a44'],
          edgeA: '#facc15', edgeB: '#1f2937',
          lane: 'rgba(255,255,255,0.92)',
          glow0: 'rgba(96,165,250,0)', glowMid: 'rgba(96,165,250,0.08)', glow1: 'rgba(96,165,250,0)'
        },
        {
          id: 'sunset', name: 'Atardecer', price: 100,
          desc: 'Asfalto cálido y bordes naranjas.',
          asphalt: ['#4a3538', '#7a5650', '#4a3538'],
          edgeA: '#fb923c', edgeB: '#431407',
          lane: 'rgba(255,247,237,0.92)',
          glow0: 'rgba(251,146,60,0)', glowMid: 'rgba(251,146,60,0.1)', glow1: 'rgba(251,146,60,0)'
        },
        {
          id: 'ice', name: 'Hielo', price: 140,
          desc: 'Asfalto azulado y bordes cian.',
          asphalt: ['#1c3144', '#3b5f80', '#1c3144'],
          edgeA: '#67e8f9', edgeB: '#0f172a',
          lane: 'rgba(240,249,255,0.95)',
          glow0: 'rgba(103,232,249,0)', glowMid: 'rgba(103,232,249,0.1)', glow1: 'rgba(103,232,249,0)'
        },
        {
          id: 'midnight', name: 'Medianoche neón', price: 180,
          desc: 'Asfalto oscuro con bordes violetas.',
          asphalt: ['#0f172a', '#25324d', '#0f172a'],
          edgeA: '#a78bfa', edgeB: '#0b1020',
          lane: 'rgba(226,232,240,0.9)',
          glow0: 'rgba(167,139,250,0)', glowMid: 'rgba(167,139,250,0.12)', glow1: 'rgba(167,139,250,0)'
        }
      ]
    },

    traffic: {
      label: 'Tráfico',
      icon: '🚛',
      items: [
        {
          id: 'classic', name: 'Tráfico clásico', price: 0,
          desc: 'Camiones y cisternas originales.',
          trucks: CLASSIC_TRUCKS,
          tanks: CLASSIC_TANKS
        },
        {
          id: 'neon', name: 'Tráfico neón', price: 110,
          desc: 'Camiones y cisternas fluorescentes.',
          trucks: [
            { body: ['#22d3ee', '#0e7490'], cargo: '#cffafe', stripe: '#f472b6', cab: '#164e63' },
            { body: ['#f472b6', '#be185d'], cargo: '#fce7f3', stripe: '#22d3ee', cab: '#831843' },
            { body: ['#a3e635', '#4d7c0f'], cargo: '#ecfccb', stripe: '#f0abfc', cab: '#365314' },
            { body: ['#c4b5fd', '#6d28d9'], cargo: '#ede9fe', stripe: '#67e8f9', cab: '#4c1d95' }
          ],
          tanks: [
            { tank: '#67e8f9', dark: '#0e7490', band: '#cffafe', cab: '#164e63' },
            { tank: '#f9a8d4', dark: '#be185d', band: '#fce7f3', cab: '#831843' },
            { tank: '#bef264', dark: '#4d7c0f', band: '#ecfccb', cab: '#365314' }
          ]
        },
        {
          id: 'pastel', name: 'Tráfico pastel', price: 90,
          desc: 'Colores suaves para el tráfico.',
          trucks: [
            { body: ['#fda4af', '#fb7185'], cargo: '#ffe4e6', stripe: '#fcd34d', cab: '#9f1239' },
            { body: ['#93c5fd', '#60a5fa'], cargo: '#dbeafe', stripe: '#f9a8d4', cab: '#1e40af' },
            { body: ['#86efac', '#4ade80'], cargo: '#dcfce7', stripe: '#fde047', cab: '#166534' },
            { body: ['#fcd34d', '#fbbf24'], cargo: '#fef3c7', stripe: '#fb7185', cab: '#92400e' }
          ],
          tanks: [
            { tank: '#fda4af', dark: '#fb7185', band: '#ffe4e6', cab: '#9f1239' },
            { tank: '#93c5fd', dark: '#60a5fa', band: '#dbeafe', cab: '#1e40af' },
            { tank: '#86efac', dark: '#4ade80', band: '#dcfce7', cab: '#166534' }
          ]
        }
      ]
    },

    style: {
      label: 'Estilo',
      icon: '✨',
      items: [
        {
          id: 'classic', name: 'Clásico', price: 0,
          desc: 'Estelas cian y velocímetro original.',
          streakA: '125,211,252', streakB: '226,232,240',
          tintA: '34,211,238', tintB: '167,139,250',
          pillBorder: 'rgba(56,189,248,0.42)', pillCombo: 'rgba(251,191,36,0.65)',
          bar: ['#22d3ee', '#3b82f6', '#f472b6'],
          hotTrail: '#38bdf8', spark: '#7dd3fc'
        },
        {
          id: 'neon', name: 'Neón rosa', price: 90,
          desc: 'Estelas rosa y cian.',
          streakA: '244,114,182', streakB: '103,232,249',
          tintA: '244,114,182', tintB: '103,232,249',
          pillBorder: 'rgba(244,114,182,0.5)', pillCombo: 'rgba(103,232,249,0.7)',
          bar: ['#f472b6', '#a855f7', '#22d3ee'],
          hotTrail: '#f472b6', spark: '#f9a8d4'
        },
        {
          id: 'ember', name: 'Brasas', price: 90,
          desc: 'Estelas naranjas y rojas.',
          streakA: '251,146,60', streakB: '248,113,113',
          tintA: '251,146,60', tintB: '239,68,68',
          pillBorder: 'rgba(251,146,60,0.5)', pillCombo: 'rgba(248,113,113,0.7)',
          bar: ['#f59e0b', '#ef4444', '#f472b6'],
          hotTrail: '#fb923c', spark: '#fdba74'
        },
        {
          id: 'aurora', name: 'Aurora', price: 130,
          desc: 'Estelas esmeralda y turquesa.',
          streakA: '52,211,153', streakB: '103,232,249',
          tintA: '52,211,153', tintB: '167,139,250',
          pillBorder: 'rgba(52,211,153,0.5)', pillCombo: 'rgba(103,232,249,0.7)',
          bar: ['#34d399', '#22d3ee', '#a78bfa'],
          hotTrail: '#34d399', spark: '#6ee7b7'
        }
      ]
    }
  };

  const CATEGORY_ORDER = ['truck', 'road', 'traffic', 'style'];
  const DEFAULT_EQUIPPED = { truck: 'classic', road: 'classic', traffic: 'classic', style: 'classic' };

  function items(category) {
    return (CATALOG[category] && CATALOG[category].items) || [];
  }

  function get(category, id) {
    const list = items(category);
    return list.find(it => it.id === id) || list.find(it => it.id === 'classic') || list[0] || null;
  }

  function price(category, id) {
    const it = items(category).find(x => x.id === id);
    return it ? it.price : Infinity;
  }

  window.RTSkins = { CATALOG, CATEGORY_ORDER, DEFAULT_EQUIPPED, items, get, price };
})();
