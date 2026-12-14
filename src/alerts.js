/**
 * Respuesta sensorial del dispositivo (RF-04).
 * Combina vibración nativa (@capacitor/haptics) con tonos generados offline
 * mediante Web Audio API, incluyendo avisos 3-2-1 y prueba rápida.
 */

import { Haptics, ImpactStyle } from '@capacitor/haptics';

let audioContext = null;

function getAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }
  if (!audioContext) {
    audioContext = new AudioCtx();
  }
  return audioContext;
}

/**
 * Desbloquea el contexto de audio a partir de un gesto del usuario (ej. pulsar Iniciar),
 * necesario en WebView de Android para reproducir tonos al cambiar de fase.
 */
export function unlockAudio() {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Sin soporte de Web Audio
  }
}

/**
 * Reproduce una secuencia corta de tonos offline usando osciladores.
 */
function playToneSequence(notes, volume = 0.35) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    let startTime = ctx.currentTime + 0.02;

    for (const { freq, duration, gap = 0.06 } of notes) {
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(freq, startTime);

      // Envolvente suave para evitar clics de audio
      gainNode.gain.setValueAtTime(0.001, startTime);
      gainNode.gain.exponentialRampToValueAtTime(volume, startTime + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.start(startTime);
      oscillator.stop(startTime + duration + 0.01);

      startTime += duration + gap;
    }
  } catch {
    // Evita interrumpir el cronómetro si el audio falla
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function triggerVibration(eventType) {
  try {
    if (eventType === 'tick') {
      await Haptics.impact({ style: ImpactStyle.Light });
    } else if (eventType === 'to-rest') {
      await Haptics.vibrate({ duration: 400 });
    } else if (eventType === 'to-work') {
      await Haptics.vibrate({ duration: 220 });
      await sleep(120);
      await Haptics.vibrate({ duration: 220 });
    } else {
      // Fin total de rondas: 3 pulsos de celebración
      await Haptics.vibrate({ duration: 200 });
      await sleep(120);
      await Haptics.vibrate({ duration: 200 });
      await sleep(120);
      await Haptics.vibrate({ duration: 450 });
    }
    return;
  } catch {
    // Respaldo estándar en navegadores móviles
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (eventType === 'tick') {
        navigator.vibrate([45]);
      } else if (eventType === 'to-rest') {
        navigator.vibrate([400]);
      } else if (eventType === 'to-work') {
        navigator.vibrate([220, 120, 220]);
      } else {
        navigator.vibrate([200, 120, 200, 120, 450]);
      }
    }
  }
}

/**
 * Pulso y tono corto en los últimos 3 segundos (3, 2, 1) antes de cambiar de fase.
 */
export function triggerCountdownTick(
  secondsLeft,
  { soundEnabled = true, vibrationEnabled = true } = {}
) {
  if (soundEnabled) {
    const freq = secondsLeft === 1 ? 760 : 540;
    playToneSequence([{ freq, duration: 0.08, gap: 0 }], 0.22);
  }
  if (vibrationEnabled) {
    void triggerVibration('tick');
  }
}

/**
 * Dispara vibración + alerta sonora al cambiar de fase o terminar todas las rondas.
 * @param {'to-rest' | 'to-work' | 'finished'} eventType
 */
export function triggerPhaseAlert(
  eventType,
  { soundEnabled = true, vibrationEnabled = true } = {}
) {
  if (soundEnabled) {
    if (eventType === 'to-rest') {
      playToneSequence([
        { freq: 880, duration: 0.14 },
        { freq: 620, duration: 0.22 },
      ]);
    } else if (eventType === 'to-work') {
      playToneSequence([
        { freq: 620, duration: 0.14 },
        { freq: 920, duration: 0.22 },
      ]);
    } else {
      playToneSequence([
        { freq: 587, duration: 0.14 },
        { freq: 784, duration: 0.14 },
        { freq: 1046, duration: 0.34 },
      ]);
    }
  }

  if (vibrationEnabled) {
    void triggerVibration(eventType);
  }
}

/**
 * Permite probar sonido y vibración de inmediato desde la pantalla de configuración.
 */
export function triggerTestAlert(prefs) {
  unlockAudio();
  triggerPhaseAlert('to-work', prefs);
}
