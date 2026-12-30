# Truck Racing

Mini-app (juego web) de carrera de camiones en vista cenital: un solo jugador esquiva camiones (4 estilos), camiones cisterna, baches y zonas de construcción, recoge potenciadores/rampas y suma puntos. Pensada para publicarse como mini-app de QvaPay (categoría `games`).

## Cómo ejecutar (demo local)

No requiere build. Abre `index.html` en un navegador moderno (o sirve la carpeta con un servidor estático).

- Windows (rápido): doble clic en `index.html`
- O con servidor local (recomendado para evitar restricciones del navegador):

```powershell
# desde la carpeta del proyecto
python -m http.server 8080
# luego abre http://localhost:8080
```

## Controles
- Teclado: `←` `→` o `A` `D`
- Móvil: deslizar izquierda/derecha (respuesta inmediata al mover el dedo)
- Sonido: botón flotante 🔊/🔇 sobre el canvas (audio sintetizado, sin archivos externos)

## Mecánica
- **3 carriles fijos**. La dificultad sube por **frecuencia y velocidad** de aparición (nunca se bloquean los 3 carriles).
- **Obstáculos:** camión, tanque, zona de construcción (choque = -1 vida), bache (-puntos y ralentiza).
- **Potenciadores:** escudo (cian), bonus (rosa), moneda (dorada). **Rampa (violeta):** salto + bonus.
- **Roce y combo:** pasar pegado a un obstáculo en un carril contiguo o encadenar recogidas sube el multiplicador (x2…x5). Al chocar o pisar un bache se reinicia.
- **Hitos:** cada 500 m dan bonus, aviso y flash.
- **Vidas:** 3. Aparece un corazón por distancia solo si ya perdiste una (más probable cuantas menos vidas).
- **Tutorial:** por acciones, con pista y flecha en pantalla; avanza cuando haces cada paso.
- Puntuación por distancia + recogibles + bonus + combo. Velocidad y frecuencia de obstáculos suben de forma perceptible con la distancia.
- **Sensación de velocidad:** estelas, líneas de velocidad, zoom de cámara, hombrillos y capa de parallax; tema nocturno coherente con el logo.

## Modelo de negocio (definido)
- **Tutorial:** gratis.
- **Precio por carrera:** $0.10 USD.
- **Reparto 50/50:** 50% para el creador, 50% para la bolsa mensual de premios.
- **Bolsa mensual:** se reparte por porcentaje entre Top 3 (60% / 30% / 10%). 
- **Sin aportes externos:** el premio sale solo de lo recaudado. Si no hay carreras, no hay bolsa.
- **Ejemplo:** 100 carreras = $10.00 recaudado → $5.00 creador + $5.00 bolsa (Top 1 $3.00, Top 2 $1.50, Top 3 $0.50). 10 personas × 2 carreras = $2.00 → bolsa $1.00 ($0.60/$0.30/$0.10).

## Modo demo vs. QvaPay real
- `js/config.js` trae `MODE: 'local'`: el “pago” se simula (suma créditos/bolsa local) para probar el juego.
- Para producción (`MODE: 'qvapay'`) hace falta un **backend** que:
  1. Cree la factura en QvaPay (`POST https://api.qvapay.com/v2/create_invoice`) con `amount`, `description`, `remote_id` (la factura debe ser de la MISMA App).
  2. Exponga `POST /api/races/create-invoice` (devuelve `invoiceUuid`, `remoteId`).
  3. Reciba el **webhook firmado** de QvaPay (verificar `x-qvapay-signature` = HMAC-SHA256 del cuerpo crudo con el `app-secret`, validar timestamp, idempotencia por `transaction_uuid`) y **solo ahí** acredite el crédito de carrera.
  4. Exponga confirmación de crédito y ranking validado en servidor.

> Regla de oro QvaPay: entregar/activar solo contra webhook confirmado, nunca contra el frontend.

## Publicar como mini-app en QvaPay (resumen)
- Web en `https` + `window.QvaPay` (SDK). Usa `qvapay:ready` defensivo (ver `js/qvapay.js`).
- Categoría sugerida: `games`. Slug: `truck-racing` (el slug es permanente; se corrigió el nombre inglés).
- Checklist: KYC aprobado, App activa, slug+nombre+URL+icono 256px+, descripción corta, callback https para webhook.
- Ver notas detalladas en `../EmpleoMiniApp/docs/qvapay-referencia.md`.

## Estructura
```
raicingtrock/   # carpeta local (el nombre de la app es Truck Racing)
  index.html
  css/styles.css
  assets/logo.svg   # logo del juego (favicon + cabecera + menú)
  js/config.js      # configuración (precio, reparto, dificultad)
  js/storage.js     # estado local (demo)
  js/qvapay.js      # puente SDK QvaPay + flujo de pago
  js/game.js        # motor del juego (canvas)
  js/app.js         # UI / glue
```
