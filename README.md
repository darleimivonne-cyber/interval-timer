# IntervalTimer

Aplicación móvil offline de temporizador por intervalos (Trabajo / Descanso) construida con **Vite + JavaScript + Capacitor 7 (Android)**.

## Funcionalidades implementadas

- **RF-01 (Visualización):** Contador grande `MM:SS`, anillo de progreso circular, indicador de ronda (`Ronda X de Y`) y cambio automático de color por fase (Verde: Trabajo, Ámbar: Descanso, Azul: Completado).
- **RF-02 (Configuración):** Campos numéricos validados (`> 0`, enteros) para tiempo de trabajo (s), tiempo de descanso (s) y número de rondas (`≥ 1`).
- **RF-03 (Controles):** Botones **Iniciar / Reanudar**, **Pausar** y **Reiniciar**, con bloqueo en `IntervalTimerEngine.start()` (`intervalId !== null`) para evitar múltiples temporizadores simultáneos y protección contra valores negativos.
- **RF-04 (Alertas sensoriales):** Vibración nativa con `@capacitor/haptics` (`Haptics.vibrate`) y tonos cortos sintetizados offline con Web Audio API al cambiar de fase o finalizar todas las rondas.
- **RF-05 (Persistencia local):** Botón **Guardar configuración** respaldado por `@capacitor/preferences` (`SharedPreferences` nativo en Android) + respaldo en `localStorage`, con carga automática al reabrir la app.

## Estructura del proyecto

- `index.html` — Estructura de la pantalla móvil.
- `src/styles.css` — Estilos responsivos y temas por fase (`data-phase`).
- `src/timer.js` — Motor `IntervalTimerEngine`, formateo `MM:SS` y validación.
- `src/alerts.js` — Vibración nativa (`@capacitor/haptics`) + tonos offline (Web Audio API).
- `src/storage.js` — Persistencia local (`@capacitor/preferences` / `localStorage`).
- `src/main.js` — Controlador de interfaz, eventos y ciclo de vida.
- `tests/timer.test.js` — Pruebas unitarias automatizadas (`npm test`).
- `android/` — Proyecto Android generado por Capacitor para compilar el APK.

## Comandos

```bash
npm install
npm test
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

El APK compilado se genera en:
`android/app/build/outputs/apk/debug/app-debug.apk`
