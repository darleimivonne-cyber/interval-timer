/**
 * Punto de entrada de IntervalTimer.
 * Gestiona las 2 pantallas (Temporizador y Configuración/Rutinas),
 * las alertas sensoriales (vibración, tonos y 3-2-1) y la persistencia local.
 */

import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { IntervalTimerEngine, validateConfig } from './timer.js';
import {
  deleteRoutineFromList,
  loadConfig,
  loadSavedRoutines,
  saveConfig,
  saveRoutineToList,
} from './storage.js';
import {
  triggerCountdownTick,
  triggerPhaseAlert,
  triggerTestAlert,
  unlockAudio,
} from './alerts.js';

const RING_CIRCUMFERENCE = 2 * Math.PI * 96; // r = 96 en index.html

const elements = {
  // Vistas y navegación
  viewTimer: document.getElementById('view-timer'),
  viewConfig: document.getElementById('view-config'),
  navTimer: document.getElementById('nav-timer'),
  navConfig: document.getElementById('nav-config'),
  navRoutinesBadge: document.getElementById('nav-routines-badge'),
  btnOpenConfigBanner: document.getElementById('btn-open-config-banner'),
  alertsStatusBadge: document.getElementById('alerts-status-badge'),
  toast: document.getElementById('toast'),

  // Pantalla 1: Temporizador
  activeRoutineName: document.getElementById('active-routine-name'),
  activeRoutineMeta: document.getElementById('active-routine-meta'),
  phaseBadge: document.getElementById('phase-badge'),
  timerRingWrapper: document.getElementById('timer-ring-wrapper'),
  timeDisplay: document.getElementById('time-display'),
  roundDisplay: document.getElementById('round-display'),
  phaseHint: document.getElementById('phase-hint'),
  progressRing: document.getElementById('progress-ring-fill'),
  btnStart: document.getElementById('btn-start'),
  btnPause: document.getElementById('btn-pause'),
  btnReset: document.getElementById('btn-reset'),

  // Pantalla 2: Configuración y lista guardada
  inputName: document.getElementById('input-name'),
  inputWork: document.getElementById('input-work'),
  inputRest: document.getElementById('input-rest'),
  inputRounds: document.getElementById('input-rounds'),
  toggleSound: document.getElementById('toggle-sound'),
  toggleVibration: document.getElementById('toggle-vibration'),
  btnTestAlert: document.getElementById('btn-test-alert'),
  btnSave: document.getElementById('btn-save'),
  feedback: document.getElementById('feedback-message'),
  savedCountLabel: document.getElementById('saved-count-label'),
  routinesList: document.getElementById('routines-list'),
};

const PHASE_COLORS = {
  idle: '#0f172a',
  work: '#052e22',
  rest: '#3b1d06',
  paused: '#431407',
  finished: '#0f1f4b',
};

let lastStatusBarPhase = null;
let savedRoutines = [];
let toastTimer = null;

function syncStatusBar(visualPhase) {
  if (lastStatusBarPhase === visualPhase || !Capacitor.isNativePlatform()) {
    return;
  }
  lastStatusBarPhase = visualPhase;
  const color = PHASE_COLORS[visualPhase] || PHASE_COLORS.idle;
  StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  StatusBar.setBackgroundColor({ color }).catch(() => {});
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    elements.toast.classList.remove('is-visible');
  }, 2400);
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

function showView(target) {
  const isTimer = target === 'timer';
  elements.viewTimer.classList.toggle('is-active', isTimer);
  elements.viewConfig.classList.toggle('is-active', !isTimer);
  elements.navTimer.classList.toggle('is-active', isTimer);
  elements.navConfig.classList.toggle('is-active', !isTimer);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function pulseRing() {
  elements.timerRingWrapper.classList.remove('is-tick-pulse');
  void elements.timerRingWrapper.offsetWidth;
  elements.timerRingWrapper.classList.add('is-tick-pulse');
  setTimeout(() => {
    elements.timerRingWrapper.classList.remove('is-tick-pulse');
  }, 180);
}

function readFormInputs() {
  return {
    name: elements.inputName.value,
    workSeconds: Number(elements.inputWork.value),
    restSeconds: Number(elements.inputRest.value),
    rounds: Number(elements.inputRounds.value),
    soundEnabled: elements.toggleSound.checked,
    vibrationEnabled: elements.toggleVibration.checked,
  };
}

function writeFormInputs(config) {
  elements.inputName.value =
    config.name && config.name !== 'Rutina personalizada' ? config.name : '';
  elements.inputWork.value = String(config.workSeconds);
  elements.inputRest.value = String(config.restSeconds);
  elements.inputRounds.value = String(config.rounds);
  elements.toggleSound.checked = config.soundEnabled !== false;
  elements.toggleVibration.checked = config.vibrationEnabled !== false;
}

function updateAlertsBadge(config) {
  const s = config.soundEnabled !== false;
  const v = config.vibrationEnabled !== false;
  if (s && v) {
    elements.alertsStatusBadge.textContent = 'Sonido + Vibración';
  } else if (s) {
    elements.alertsStatusBadge.textContent = 'Solo sonido';
  } else if (v) {
    elements.alertsStatusBadge.textContent = 'Solo vibración';
  } else {
    elements.alertsStatusBadge.textContent = 'Alertas silenciadas';
  }
}

function render(state) {
  const visualPhase =
    state.status === 'idle'
      ? 'idle'
      : state.status === 'finished'
        ? 'finished'
        : state.status === 'paused'
          ? 'paused'
          : state.phase;

  document.body.dataset.phase = visualPhase;
  syncStatusBar(visualPhase);
  updateAlertsBadge(state.config);

  // Resumen de rutina activa
  elements.activeRoutineName.textContent = state.config.name;
  elements.activeRoutineMeta.textContent = `${state.config.workSeconds}s trabajo · ${state.config.restSeconds}s descanso · ${state.config.rounds} ronda(s)`;

  // Tiempo grande en formato MM:SS y ronda actual
  elements.timeDisplay.textContent = state.formattedTime;
  elements.roundDisplay.textContent = `Ronda ${state.currentRound} de ${state.totalRounds}`;

  // Etiqueta y mensaje guía según estado y fase
  if (state.status === 'idle') {
    elements.phaseBadge.textContent = 'LISTO PARA INICIAR';
    elements.phaseHint.textContent = 'Presiona Iniciar para comenzar tu rutina';
  } else if (state.status === 'finished') {
    elements.phaseBadge.textContent = '¡RUTINA COMPLETADA!';
    elements.phaseHint.textContent = `Completaste ${state.totalRounds} ronda(s) correctamente`;
  } else if (state.status === 'paused') {
    elements.phaseBadge.textContent =
      state.phase === 'work' ? 'PAUSADO · TRABAJO' : 'PAUSADO · DESCANSO';
    elements.phaseHint.textContent =
      'Presiona Reanudar para continuar donde te quedaste';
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
  elements.btnPause.textContent = state.status === 'paused' ? 'Pausado' : 'Pausar';
  elements.btnPause.classList.toggle('is-running-phase', state.status === 'running');
  elements.btnPause.classList.toggle('is-paused-state', state.status === 'paused');

  renderSavedRoutines();
}

function isRoutineActive(routine, activeConfig) {
  return (
    routine.name === activeConfig.name &&
    routine.workSeconds === activeConfig.workSeconds &&
    routine.restSeconds === activeConfig.restSeconds &&
    routine.rounds === activeConfig.rounds
  );
}

function renderSavedRoutines() {
  const count = savedRoutines.length;
  elements.savedCountLabel.textContent = `${count} guardada${count === 1 ? '' : 's'}`;
  elements.navRoutinesBadge.textContent = String(count);
  elements.navRoutinesBadge.style.display = count > 0 ? 'inline-flex' : 'none';

  elements.routinesList.innerHTML = '';

  if (count === 0) {
    const empty = document.createElement('p');
    empty.className = 'routines-empty';
    empty.textContent = 'Aún no tienes rutinas guardadas. Crea una arriba para reutilizarla.';
    elements.routinesList.appendChild(empty);
    return;
  }

  const activeConfig = engine.getState().config;

  for (const routine of savedRoutines) {
    const current = isRoutineActive(routine, activeConfig);

    const card = document.createElement('div');
    card.className = `routine-item${current ? ' is-current' : ''}`;

    const details = document.createElement('div');
    details.className = 'routine-details';

    const title = document.createElement('div');
    title.className = 'routine-title';
    title.textContent = routine.name;

    if (current) {
      const tag = document.createElement('span');
      tag.className = 'routine-active-tag';
      tag.textContent = 'Activa';
      title.appendChild(tag);
    }

    const meta = document.createElement('div');
    meta.className = 'routine-meta';
    meta.textContent = `${routine.workSeconds}s trabajo · ${routine.restSeconds}s descanso · ${routine.rounds} ronda(s)`;

    details.appendChild(title);
    details.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'routine-actions';

    const btnUse = document.createElement('button');
    btnUse.type = 'button';
    btnUse.className = 'btn-use';
    btnUse.textContent = 'Usar';
    btnUse.addEventListener('click', () => {
      void applyRoutine(routine);
    });

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'btn-delete';
    btnDelete.setAttribute('aria-label', `Eliminar ${routine.name}`);
    btnDelete.textContent = '×';
    btnDelete.addEventListener('click', () => {
      void removeRoutine(routine.id);
    });

    actions.appendChild(btnUse);
    actions.appendChild(btnDelete);

    card.appendChild(details);
    card.appendChild(actions);
    elements.routinesList.appendChild(card);
  }
}

const engine = new IntervalTimerEngine({
  onUpdate: render,
  onCountdownTick: (secondsLeft) => {
    pulseRing();
    triggerCountdownTick(secondsLeft, engine.getState().config);
  },
  onPhaseChange: (eventType) => {
    pulseRing();
    triggerPhaseAlert(eventType, engine.getState().config);
  },
});

async function applyRoutine(routine) {
  const nextConfig = {
    ...routine,
    soundEnabled: elements.toggleSound.checked,
    vibrationEnabled: elements.toggleVibration.checked,
  };
  const saved = await saveConfig(nextConfig);
  writeFormInputs(saved);
  engine.setConfig(saved, { forceReset: true });
  showFeedback('');
  showView('timer');
  showToast(`✓ Rutina "${saved.name}" cargada`);
}

async function removeRoutine(id) {
  savedRoutines = await deleteRoutineFromList(id);
  renderSavedRoutines();
  showFeedback('Rutina eliminada de la lista.', '');
}

// Navegación entre pantallas
elements.navTimer.addEventListener('click', () => showView('timer'));
elements.navConfig.addEventListener('click', () => showView('config'));
elements.btnOpenConfigBanner.addEventListener('click', () => showView('config'));

// Controles del cronómetro (RF-03)
elements.btnStart.addEventListener('click', () => {
  unlockAudio();
  engine.start();
});

elements.btnPause.addEventListener('click', () => {
  engine.pause();
});

elements.btnReset.addEventListener('click', () => {
  engine.reset();
  showToast('Temporizador reiniciado');
});

// Controles de alertas sensoriales
for (const toggle of [elements.toggleSound, elements.toggleVibration]) {
  toggle.addEventListener('change', async () => {
    const prefs = {
      soundEnabled: elements.toggleSound.checked,
      vibrationEnabled: elements.toggleVibration.checked,
    };
    engine.setAlertPrefs(prefs);
    try {
      await saveConfig(engine.getState().config);
    } catch {
      // Mantiene estado en memoria si falla almacenamiento
    }
  });
}

elements.btnTestAlert.addEventListener('click', () => {
  const prefs = {
    soundEnabled: elements.toggleSound.checked,
    vibrationEnabled: elements.toggleVibration.checked,
  };
  if (!prefs.soundEnabled && !prefs.vibrationEnabled) {
    showFeedback('Activa Sonido o Vibración para probar la alerta.', 'error');
    return;
  }
  triggerTestAlert(prefs);
  showFeedback('Alerta de prueba ejecutada.', 'success');
});

// Guardar configuración y volver automáticamente a usarla (RF-05)
elements.btnSave.addEventListener('click', async () => {
  const raw = readFormInputs();
  const check = validateConfig(raw);
  if (!check.valid) {
    showFeedback(check.error, 'error');
    return;
  }

  try {
    const saved = await saveConfig(check.config);
    savedRoutines = await saveRoutineToList(saved);
    writeFormInputs(saved);
    engine.setConfig(saved, { forceReset: true });
    showFeedback('✓ Configuración guardada en el dispositivo.', 'success');
    showView('timer');
    showToast(`✓ "${saved.name}" guardada y lista`);
  } catch (err) {
    showFeedback(err?.message || 'No se pudo guardar la configuración.', 'error');
  }
});

// Limpieza del temporizador al cerrar la vista
window.addEventListener('beforeunload', () => {
  engine.clearTimer();
});

// Inicialización: carga automática de configuración activa y rutinas guardadas (RF-05)
async function bootstrap() {
  const [{ config, fromStorage }, routines] = await Promise.all([
    loadConfig(),
    loadSavedRoutines(),
  ]);
  savedRoutines = routines;
  writeFormInputs(config);
  engine.setConfig(config, { forceReset: true });
  render(engine.getState());

  if (fromStorage) {
    showToast(`Configuración "${config.name}" restaurada`);
  }
}

void bootstrap();
