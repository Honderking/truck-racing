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
- **Obstáculos:** camión, tanque, zona de construcción (choque = -1 vida), bache (-puntos y ralentiza). Tras la frenada del bache, la velocidad vuelve **poco a poco** (unos 3 s de recuperación gradual), nunca de golpe.
- **Potenciadores:** escudo (cian), bonus (rosa), moneda (dorada), rampa (violeta: salto + bonus) y corazón (vida). Nunca aparecen apilados encima de otro potenciador ni de un obstáculo: si el hueco está ocupado, el potenciador se recoloca más arriba en el mismo carril.
- **Monedas locales:** cada moneda recogida suma +1 al contador de la carrera (visible en el velocímetro). Al terminar (carrera o tutorial) las monedas se guardan en `localStorage` y se gastan en la tienda de skins.
- **Roce y combo:** pasar pegado a un obstáculo en un carril contiguo o encadenar recogidas sube el multiplicador (x2…x5). Al chocar o pisar un bache se reinicia.
- **Hitos:** cada 500 m dan bonus, aviso y flash.
- **Vidas:** 3. Aparece un corazón por distancia solo si ya perdiste una (más probable cuantas menos vidas).
- **Tutorial:** por acciones, con pista y flecha en pantalla; avanza cuando haces cada paso.
- Puntuación por distancia + recogibles + bonus + combo. Velocidad y frecuencia de obstáculos suben de forma perceptible con la distancia.
- **Sensación de velocidad:** estelas, líneas de velocidad, zoom de cámara, hombrillos y capa de parallax; tema nocturno coherente con el logo.

## Tienda local de skins (monedas del juego)
- **Sin backend ni QvaPay:** monedero (`coins`), skins compradas (`ownedSkins`) y equipadas (`equippedSkins`) viven en `localStorage` (`truckracing_state_v1`). No afecta a créditos, bolsa ni ranking.
- **Catálogo (`js/skins.js`):** 4 categorías con la skin `classic` gratis en cada una. Las demás se compran con las monedas recogidas y quedan equipadas al instante; se puede volver a cualquier skin comprada.
  - **Camión:** Azul clásico (gratis), Rojo fuego, Neón cian, Violeta plasma, Sombra, Dorado legendario.
  - **Carretera:** Asfalto clásico (gratis), Atardecer, Hielo, Medianoche neón.
  - **Tráfico:** Clásico (gratis), Neón, Pastel.
  - **Estilo:** Clásico (gratis), Neón rosa, Brasas, Aurora (estelas, velocímetro y chispas).
- **Solo estético:** ninguna skin modifica la dificultad, los puntos ni la velocidad. El césped conserva sus colores originales y la skin clásica de carretera mantiene el asfalto gris con bordes amarillo/negro.
- La tienda se abre desde el menú (botón «🛍️ Tienda de skins»), desde el resultado de la carrera/tutorial o desde el panel lateral de escritorio. En móvil se oculta el panel lateral, así que se entra desde el menú.
- Si el navegador no tiene datos guardados o viene de una versión anterior, el estado se migra solo: 0 monedas y todas las categorías con la skin clásica equipada.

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
  js/skins.js       # catálogo de skins locales (camión, carretera, tráfico, estilo)
  js/storage.js     # estado local (demo): créditos, ranking, monedas y skins
  js/qvapay.js      # puente SDK QvaPay + flujo de pago
  js/game.js        # motor del juego (canvas): spawns sin solapes, monedas, skins
  js/app.js         # UI / glue: tienda, HUD, economía local
```

## Tests
```powershell
npm test
```
Cubren economía, almacenamiento (incluidas monedas/skins y migración), QvaPay (modo local y polling), reglas del motor (carriles, choques, rampas, récord de combo, velocidad finita, derrape final, tutorial), spawns sin potenciadores apilados, monedas de carrera y render de todas las skins del catálogo.
