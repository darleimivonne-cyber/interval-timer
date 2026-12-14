/**
 * Punto de entrada de IntervalTimer.
 * Conecta la interfaz móvil con el motor del temporizador,
 * las alertas sensoriales (vibración/sonido) y la persistencia local.
 */

import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { IntervalTimerEngine, validateConfig } from './timer.js';
import { loadConfig, saveConfig } from './storage.js';
import { triggerPhaseAlert, unlockAudio } from './alerts.js';

const RING_CIRCUMFERENCE = 2 * Math.PI * 96; // r = 96 en index.html

// Referencias a elementos de la interfaz
const elements = {
  phaseBadge: document.getElementById('phase-badge'),
  timeDisplay: document.getElementById('time-display'),
  roundDisplay: document.getElementById('round-display'),
  phaseHint: document.getElementById('phase-hint'),
  progressRing: document.getElementById('progress-ring-fill'),
  btnStart: document.getElementById('btn-start'),
  btnPause: document.getElementById('btn-pause'),
  btnReset: document.getElementById('btn-reset'),
  btnSave: document.getElementById('btn-save'),
  inputWork: document.getElementById('input-work'),
  inputRest: document.getElementById('input-rest'),
  inputRounds: document.getElementById('input-rounds'),
  feedback: document.getElementById('feedback-message'),
};

const PHASE_COLORS = {
  idle: '#0f172a',
  work: '#052e22',
  rest: '#3b1d06',
  finished: '#0f1f4b',
};

let lastStatusBarPhase = null;

function syncStatusBar(visualPhase) {
  if (lastStatusBarPhase === visualPhase || !Capacitor.isNativePlatform()) {
    return;
  }
  lastStatusBarPhase = visualPhase;
  const color = PHASE_COLORS[visualPhase] || PHASE_COLORS.idle;
  StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  StatusBar.setBackgroundColor({ color }).catch(() => {});
}

function showFeedback(message, type = '') {
  elements.feedback.textContent = message;
  elements.feedback.classList.remove('is-error', 'is-success');
  if (type === 'error') {
    elements.feedback.classList.add('is-error');
  } else if (type === 'success') {
    elements.feedback.classList.add('is-success');
  }
}

function readInputs() {
  return {
    workSeconds: Number(elements.inputWork.value),
    restSeconds: Number(elements.inputRest.value),
    rounds: Number(elements.inputRounds.value),
  };
}

function writeInputs(config) {
  elements.inputWork.value = String(config.workSeconds);
  elements.inputRest.value = String(config.restSeconds);
  elements.inputRounds.value = String(config.rounds);
}

function render(state) {
  // Determina el tema visual activo
  const visualPhase =
    state.status === 'idle'
      ? 'idle'
      : state.status === 'finished'
        ? 'finished'
        : state.phase;

  document.body.dataset.phase = visualPhase;
  syncStatusBar(visualPhase);

  // Tiempo grande en formato MM:SS y ronda actual
  elements.timeDisplay.textContent = state.formattedTime;
  elements.roundDisplay.textContent = `Ronda ${state.currentRound} de ${state.totalRounds}`;

  // Etiqueta y mensaje guía según estado y fase
  if (state.status === 'idle') {
    elements.phaseBadge.textContent = 'LISTO PARA INICIAR';
    elements.phaseHint.textContent = 'Configura tus intervalos y presiona Iniciar';
  } else if (state.status === 'finished') {
    elements.phaseBadge.textContent = '¡RUTINA COMPLETADA!';
    elements.phaseHint.textContent = `Completaste ${state.totalRounds} ronda(s) correctamente`;
  } else if (state.status === 'paused') {
    elements.phaseBadge.textContent =
      state.phase === 'work' ? 'PAUSADO · TRABAJO' : 'PAUSADO · DESCANSO';
    elements.phaseHint.textContent = 'Presiona Reanudar para continuar donde te quedaste';
  } else if (state.phase === 'work') {
    elements.phaseBadge.textContent = 'TRABAJO / ENFOQUE';
    elements.phaseHint.textContent = 'Mantén el ritmo hasta el siguiente aviso';
  } else {
    elements.phaseBadge.textContent = 'DESCANSO / PAUSA';
    elements.phaseHint.textContent = 'Recupera el aliento para la siguiente ronda';
  }

  // Progreso circular
  const ratio =
    state.totalPhaseSeconds > 0
      ? Math.max(0, Math.min(1, state.remainingSeconds / state.totalPhaseSeconds))
      : 0;
  elements.progressRing.style.strokeDasharray = String(RING_CIRCUMFERENCE);
  elements.progressRing.style.strokeDashoffset = String(
    RING_CIRCUMFERENCE * (1 - ratio)
  );

  // Estado de botones (RF-03)
  elements.btnStart.disabled = state.status === 'running';
  elements.btnStart.textContent = state.status === 'paused' ? 'Reanudar' : 'Iniciar';
  elements.btnPause.disabled = state.status !== 'running';

  // Bloquear edición de parámetros mientras está en marcha o pausado
  const lockInputs = state.status === 'running' || state.status === 'paused';
  elements.inputWork.disabled = lockInputs;
  elements.inputRest.disabled = lockInputs;
  elements.inputRounds.disabled = lockInputs;
}

const engine = new IntervalTimerEngine({
  onUpdate: render,
  onPhaseChange: (eventType) => {
    triggerPhaseAlert(eventType);
  },
});

function applyInputsIfIdle() {
  if (engine.status !== 'idle' && engine.status !== 'finished') {
    return { valid: true };
  }
  const result = engine.setConfig(readInputs());
  if (!result.valid) {
    showFeedback(result.error, 'error');
    return result;
  }
  showFeedback('');
  return result;
}

// Eventos de botones
elements.btnStart.addEventListener('click', () => {
  unlockAudio();

  if (engine.status === 'idle' || engine.status === 'finished') {
    const check = applyInputsIfIdle();
    if (!check.valid) return;
  }

  engine.start();
});

elements.btnPause.addEventListener('click', () => {
  engine.pause();
});

elements.btnReset.addEventListener('click', () => {
  engine.reset();
  applyInputsIfIdle();
  showFeedback('Temporizador reiniciado.', '');
});

elements.btnSave.addEventListener('click', async () => {
  const raw = readInputs();
  const check = validateConfig(raw);
  if (!check.valid) {
    showFeedback(check.error, 'error');
    return;
  }

  try {
    const saved = await saveConfig(check.config);
    engine.setConfig(saved);
    showFeedback('✓ Configuración guardada en el dispositivo.', 'success');
  } catch (err) {
    showFeedback(err?.message || 'No se pudo guardar la configuración.', 'error');
  }
});

// Actualización en vivo cuando el usuario edita los campos en estado detenido
for (const input of [elements.inputWork, elements.inputRest, elements.inputRounds]) {
  input.addEventListener('change', () => {
    applyInputsIfIdle();
  });
}

// Limpieza del temporizador al cerrar la vista
window.addEventListener('beforeunload', () => {
  engine.clearTimer();
});

// Inicialización: carga automática de la configuración guardada (RF-05)
async function bootstrap() {
  const { config, fromStorage } = await loadConfig();
  writeInputs(config);
  engine.setConfig(config);
  render(engine.getState());

  if (fromStorage) {
    showFeedback('Configuración guardada cargada automáticamente.', 'success');
  }
}

void bootstrap();
