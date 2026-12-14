# IntervalTimer

Aplicación móvil offline de temporizador por intervalos (Trabajo / Descanso) construida con **Vite + JavaScript + Capacitor 7 (Android)**.

## Funcionalidades implementadas

- **Navegación de 2 pantallas:** Barra de navegación inferior fija con vistas dedicadas para **Temporizador** y **Configurar (Rutinas guardadas)**.
- **RF-01 (Visualización):** Contador grande `MM:SS`, anillo de progreso circular con pulso en `3-2-1`, indicador de ronda (`Ronda X de Y`), resumen de rutina activa y cambio automático de color por fase (Verde: Trabajo, Ámbar: Descanso, Azul: Completado).
- **RF-02 (Configuración):** Nombre opcional de rutina y campos numéricos validados (`> 0`, enteros) para tiempo de trabajo (s), tiempo de descanso (s) y número de rondas (`≥ 1`).
- **RF-03 (Controles):** Botones **Iniciar / Reanudar**, **Pausar** y **Reiniciar**, con bloqueo en `IntervalTimerEngine.start()` (`intervalId !== null`) para evitar múltiples temporizadores simultáneos y protección contra valores negativos.
- **RF-04 (Alertas sensoriales):** Vibración nativa (`@capacitor/haptics`) + tonos sintetizados offline (Web Audio API), aviso `3-2-1`, interruptores independientes de Sonido/Vibración y botón **Probar**.
- **RF-05 (Persistencia local):** Botón **Guardar configuración y usar** respaldado por `@capacitor/preferences` (`SharedPreferences` nativo en Android) + respaldo en `localStorage`. Guarda tanto la última configuración activa (se restaura al reabrir la app) como una lista de **Configuraciones guardadas** reutilizables con un toque.
- **Extras móviles:** Ícono y splash personalizados de `IntervalTimer` y pantalla siempre encendida (`FLAG_KEEP_SCREEN_ON`) en `MainActivity.java`.

## Estructura del proyecto

- `index.html` — Estructura móvil de 2 pantallas + barra de navegación inferior.
- `src/styles.css` — Estilos responsivos, temas por fase (`data-phase`) y tarjetas de rutinas.
- `src/timer.js` — Motor `IntervalTimerEngine`, formateo `MM:SS`, validación y avisos `3-2-1`.
- `src/alerts.js` — Vibración nativa (`@capacitor/haptics`) + tonos offline (Web Audio API).
- `src/storage.js` — Persistencia de configuración activa y lista de rutinas (`@capacitor/preferences`).
- `src/main.js` — Controlador de vistas, eventos y ciclo de vida.
- `tests/timer.test.js` — Pruebas unitarias automatizadas (`npm test`).
- `android/` — Proyecto Android generado por Capacitor con ícono propio y `FLAG_KEEP_SCREEN_ON`.
