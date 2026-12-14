/**
 * Motor lógico del temporizador de intervalos (RF-01, RF-02, RF-03).
 * Mantiene el estado, controla el setInterval evitando duplicados,
 * dispara avisos 3-2-1 y gestiona las transiciones entre Trabajo, Descanso y Finalizado.
 */

export const DEFAULT_CONFIG = Object.freeze({
  name: 'Rutina personalizada',
  workSeconds: 30,
  restSeconds: 10,
  rounds: 4,
  soundEnabled: true,
  vibrationEnabled: true,
});

/**
 * Convierte segundos en formato MM:SS (por ejemplo: 65 -> "01:05").
 * Nunca devuelve valores negativos.
 */
export function formatTime(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Valida que los tres parámetros numéricos sean enteros mayores a cero (RF-02).
 */
export function validateConfig(raw) {
  const workSeconds = Number(raw?.workSeconds);
  const restSeconds = Number(raw?.restSeconds);
  const rounds = Number(raw?.rounds);
  const cleanName = String(raw?.name ?? '').trim().slice(0, 32) || 'Rutina personalizada';
  const soundEnabled = raw?.soundEnabled !== false;
  const vibrationEnabled = raw?.vibrationEnabled !== false;

  if (
    !Number.isInteger(workSeconds) ||
    workSeconds < 1 ||
    !Number.isInteger(restSeconds) ||
    restSeconds < 1 ||
    !Number.isInteger(rounds) ||
    rounds < 1
  ) {
    return {
      valid: false,
      error: 'Ingresa números enteros mayores a cero en Trabajo, Descanso y Rondas.',
    };
  }

  if (workSeconds > 3600 || restSeconds > 3600 || rounds > 99) {
    return {
      valid: false,
      error: 'Límites máximos: 3600 s por intervalo y 99 rondas.',
    };
  }

  return {
    valid: true,
    config: {
      name: cleanName,
      workSeconds,
      restSeconds,
      rounds,
      soundEnabled,
      vibrationEnabled,
    },
  };
}

export class IntervalTimerEngine {
  /**
   * @param {Object} options
   * @param {Object} [options.config]
   * @param {(state: Object) => void} [options.onUpdate]
   * @param {(event: 'to-rest' | 'to-work' | 'finished') => void} [options.onPhaseChange]
   * @param {(secondsLeft: number) => void} [options.onCountdownTick]
   */
  constructor({
    config = DEFAULT_CONFIG,
    onUpdate = () => {},
    onPhaseChange = () => {},
    onCountdownTick = () => {},
  } = {}) {
    this.onUpdate = onUpdate;
    this.onPhaseChange = onPhaseChange;
    this.onCountdownTick = onCountdownTick;
    this.intervalId = null;

    const validated = validateConfig(config);
    this.config = validated.valid ? validated.config : { ...DEFAULT_CONFIG };

    this.status = 'idle'; // 'idle' | 'running' | 'paused' | 'finished'
    this.phase = 'work'; // 'work' | 'rest'
    this.currentRound = 1;
    this.remainingSeconds = this.config.workSeconds;
    this.totalPhaseSeconds = this.config.workSeconds;
  }

  /** Devuelve una copia inmutable del estado actual para la interfaz. */
  getState() {
    return {
      config: { ...this.config },
      status: this.status,
      phase: this.phase,
      currentRound: this.currentRound,
      totalRounds: this.config.rounds,
      remainingSeconds: Math.max(0, this.remainingSeconds),
      totalPhaseSeconds: this.totalPhaseSeconds,
      formattedTime: formatTime(this.remainingSeconds),
      isRunning: this.status === 'running',
    };
  }

  /**
   * Actualiza la configuración.
   * Si forceReset es true, detiene cualquier ejecución en curso y aplica la nueva rutina de inmediato.
   */
  setConfig(newConfig, { forceReset = false } = {}) {
    const validated = validateConfig(newConfig);
    if (!validated.valid) {
      return validated;
    }

    this.config = validated.config;

    if (forceReset || this.status === 'idle' || this.status === 'finished') {
      this.clearTimer();
      this.status = 'idle';
      this.phase = 'work';
      this.currentRound = 1;
      this.remainingSeconds = this.config.workSeconds;
      this.totalPhaseSeconds = this.config.workSeconds;
      this.emitUpdate();
    }

    return validated;
  }

  /** Actualiza solo preferencias de alertas (sonido/vibración) sin reiniciar el conteo. */
  setAlertPrefs({ soundEnabled, vibrationEnabled }) {
    this.config = {
      ...this.config,
      soundEnabled: soundEnabled !== false,
      vibrationEnabled: vibrationEnabled !== false,
    };
    this.emitUpdate();
  }

  /**
   * Inicia o reanuda el conteo regresivo (RF-03).
   * Evita iniciar múltiples temporizadores simultáneos comprobando intervalId.
   */
  start() {
    if (this.intervalId !== null || this.status === 'running') {
      return false;
    }

    if (this.status === 'finished') {
      this.phase = 'work';
      this.currentRound = 1;
      this.remainingSeconds = this.config.workSeconds;
      this.totalPhaseSeconds = this.config.workSeconds;
    }

    this.status = 'running';
    this.emitUpdate();

    this.intervalId = setInterval(() => {
      this.tick();
    }, 1000);

    return true;
  }

  /** Pausa el temporizador conservando fase, tiempo restante y ronda actual. */
  pause() {
    if (this.status !== 'running') {
      return false;
    }

    this.clearTimer();
    this.status = 'paused';
    this.emitUpdate();
    return true;
  }

  /** Detiene la ejecución, limpia el temporizador y vuelve al estado inicial configurado. */
  reset() {
    this.clearTimer();
    this.status = 'idle';
    this.phase = 'work';
    this.currentRound = 1;
    this.remainingSeconds = this.config.workSeconds;
    this.totalPhaseSeconds = this.config.workSeconds;
    this.emitUpdate();
  }

  /** Limpia el intervalo en memoria (útil también al desmontar/cerrar). */
  clearTimer() {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * Ejecuta un segundo del conteo regresivo, emite aviso 3-2-1
   * y maneja los cambios de fase sin llegar a negativos.
   */
  tick() {
    if (this.status !== 'running') {
      return;
    }

    if (this.remainingSeconds > 1) {
      this.remainingSeconds -= 1;
      if (this.remainingSeconds <= 3 && this.remainingSeconds >= 1) {
        this.onCountdownTick(this.remainingSeconds);
      }
      this.emitUpdate();
      return;
    }

    // Al llegar a 0, decidimos la transición de fase
    if (this.phase === 'work') {
      this.phase = 'rest';
      this.remainingSeconds = this.config.restSeconds;
      this.totalPhaseSeconds = this.config.restSeconds;
      this.onPhaseChange('to-rest');
      this.emitUpdate();
      return;
    }

    // Estaba en 'rest': avanzar a la siguiente ronda o terminar
    if (this.currentRound < this.config.rounds) {
      this.currentRound += 1;
      this.phase = 'work';
      this.remainingSeconds = this.config.workSeconds;
      this.totalPhaseSeconds = this.config.workSeconds;
      this.onPhaseChange('to-work');
      this.emitUpdate();
      return;
    }

    // Se completaron todas las rondas
    this.clearTimer();
    this.remainingSeconds = 0;
    this.status = 'finished';
    this.onPhaseChange('finished');
    this.emitUpdate();
  }

  emitUpdate() {
    this.onUpdate(this.getState());
  }
}
