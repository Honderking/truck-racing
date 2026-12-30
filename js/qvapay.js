// QvaPay mini-app bridge + payment flow (cliente)
// IMPORTANTE: la acreditación real de una carrera debe confirmarse en el backend
// SOLO cuando llegue el webhook firmado de QvaPay.
(function () {
  const cfg = window.RT_CONFIG;

  function isInQvaPay() {
    return typeof window.QvaPay !== 'undefined' && window.QvaPay !== null;
  }

  function onReady(cb) {
    if (isInQvaPay()) return cb(window.QvaPay);
    window.addEventListener('qvapay:ready', () => cb(window.QvaPay), { once: true });
  }

  async function safeGetContext() {
    // Intenta leer info básica si el SDK está disponible. (defensivo)
    if (!isInQvaPay()) return { inMiniApp: false };
    try {
      const qp = window.QvaPay;
      const ctx = {
        inMiniApp: true,
        version: qp.version || null,
        launchParams: qp.launchParams || null,
        theme: typeof qp.getTheme === 'function' ? qp.getTheme() : (qp.theme || null)
      };
      if (typeof qp.ready === 'function') qp.ready();
      return ctx;
    } catch (e) {
      return { inMiniApp: true, error: String(e) };
    }
  }

  async function requestLogin() {
    if (!isInQvaPay() || !window.QvaPay.auth || typeof window.QvaPay.auth.requestLogin !== 'function') {
      return { ok: false, reason: 'not_in_qvapay' };
    }
    try {
      const res = await window.QvaPay.auth.requestLogin({ scopes: ['profile', 'kyc'] });
      // res: { init_data, hash, scopes } -> enviar al backend para verificar HMAC
      return { ok: true, ...res };
    } catch (err) {
      return { ok: false, error: err };
    }
  }

  // --- Flujo de pago (producción, MODE='qvapay') ---
  // 1) Backend crea factura (misma App) y devuelve invoiceUuid + remoteId
  // 2) Frontend abre payInvoice(uuid)
  // 3) Backend confirma por webhook firmado y acredita 1 crédito
  async function buyRaceCredit() {
    if (cfg.MODE !== 'qvapay') {
      return { ok: false, reason: 'local_mode' };
    }
    // Paso 1: crear factura en backend
    const createRes = await fetch(cfg.API.CREATE_RACE_INVOICE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: cfg.PRICE_PER_RACE, currency: cfg.CURRENCY, slug: cfg.SLUG })
    });
    if (!createRes.ok) throw new Error('No se pudo crear la factura');
    const { invoiceUuid, remoteId } = await createRes.json();

    // Paso 2: abrir pago nativo
    if (!isInQvaPay() || !window.QvaPay.payments) throw new Error('SDK de QvaPay no disponible');
    await window.QvaPay.payments.payInvoice(invoiceUuid);

    // Paso 3: confirmar en backend (el webhook es la fuente de verdad)
    const confirmed = await pollConfirmation(remoteId);
    return confirmed;
  }

  async function pollConfirmation(remoteId, attempts = 12, delayMs = 2000) {
    for (let i = 0; i < attempts; i++) {
      const r = await fetch(`${cfg.API.CONFIRM_RACE}?remoteId=${encodeURIComponent(remoteId)}`);
      if (r.ok) {
        const data = await r.json();
        if (data.paid) return { ok: true, ...data };
      }
      await new Promise(res => setTimeout(res, delayMs));
    }
    return { ok: false, reason: 'timeout' };
  }

  window.RTQvaPay = { isInQvaPay, onReady, safeGetContext, requestLogin, buyRaceCredit, pollConfirmation };
})();
