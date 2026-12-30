// Truck Racing configuration
// Ajusta estos valores para producción.
window.RT_CONFIG = {
  APP_NAME: 'Truck Racing',
  // Slug sugerido para QvaPay (permanente al publicar). Cámbialo antes de publicar.
  SLUG: 'truck-racing',
  CURRENCY: 'USD',
  PRICE_PER_RACE: 0.10,

  // Reparto de lo recaudado (sin aportes externos / nada de tu bolsillo)
  OWNER_SHARE: 0.50,
  POOL_SHARE: 0.50,

  // Reparto de la bolsa (porcentaje de la bolsa)
  PRIZE_SPLIT: [0.60, 0.30, 0.10], // Top 1, Top 2, Top 3

  // Juego
  LANES: 3,
  LIVES: 3,
  BASE_SPEED: 260,          // px/s
  MAX_SPEED: 780,           // velocidad máxima (aumenta con la distancia)
  SPEED_RAMP: 0.0006,       // incremento por px de distancia (más rápido con el tiempo)
  SPAWN_BASE_MS: 980,       // más bajo = más difícil
  SPAWN_MIN_MS: 300,
  SPAWN_RAMP: 0.00075,      // reduce el intervalo con la distancia

  // Rampa / vuelo
  JUMP_DURATION: 1.35,      // segundos en el aire
  JUMP_HEIGHT: 30,          // altura visual máxima del salto (px)
  JUMP_SPEED_BOOST: 90,     // impulso de velocidad al tomar la rampa

  // Corazón (solo aparece si ya perdiste una vida)
  HEART_SPAWN_DISTANCE: 2500, // cada cuántos px de distancia se intenta (250 m)
  HEART_CHANCE_BASE: 0.25,    // probabilidad base con 1 vida perdida
  HEART_CHANCE_PER_MISSING: 0.30, // + probabilidad por cada vida perdida adicional

  // Modo: 'local' (demo sin backend) | 'qvapay' (requiere backend)
  MODE: 'local',

  // Endpoints de tu backend (cuando MODE = 'qvapay')
  API: {
    // POST -> crea factura en QvaPay y devuelve { invoiceUuid, paymentUrl, remoteId }
    CREATE_RACE_INVOICE: '/api/races/create-invoice',
    // GET  -> verifica si el webhook ya confirmó el pago { paid: boolean, credits: number }
    CONFIRM_RACE: '/api/races/confirm', // ?remoteId=...
    // POST -> guarda puntaje validado { name, score, distance }
    SUBMIT_SCORE: '/api/scores',
    // GET  -> ranking mensual
    RANKING: '/api/ranking/monthly'
  }
};
