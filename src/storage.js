/**
 * Persistencia local (RF-05).
 * Usa @capacitor/preferences (SharedPreferences nativo en Android)
 * con respaldo en localStorage para almacenar:
 * 1) La última configuración activa (se carga automáticamente al reabrir la app).
 * 2) Una lista de configuraciones/rutinas guardadas reutilizables con 1 toque.
 */

import { Preferences } from '@capacitor/preferences';
import { DEFAULT_CONFIG, validateConfig } from './timer.js';

const ACTIVE_CONFIG_KEY = 'interval_timer_config_v1';
const SAVED_ROUTINES_KEY = 'interval_timer_routines_v1';

const STARTER_ROUTINES = [
  {
    id: 'preset-demo',
    name: 'Prueba rápida',
    workSeconds: 5,
    restSeconds: 3,
    rounds: 2,
  },
  {
    id: 'preset-tabata',
    name: 'Tabata clásico',
    workSeconds: 20,
    restSeconds: 10,
    rounds: 8,
  },
];

async function setRaw(key, value) {
  try {
    await Preferences.set({ key, value });
  } catch {
    // Respaldo en localStorage si Preferences no está disponible
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignora errores de almacenamiento en webview restringido
  }
}

async function getRaw(key) {
  let rawValue = null;
  try {
    const result = await Preferences.get({ key });
    rawValue = result?.value ?? null;
  } catch {
    rawValue = null;
  }

  if (!rawValue) {
    try {
      rawValue = localStorage.getItem(key);
    } catch {
      rawValue = null;
    }
  }
  return rawValue;
}

/**
 * Guarda la configuración activa en el almacenamiento local del dispositivo.
 */
export async function saveConfig(config) {
  const validated = validateConfig(config);
  if (!validated.valid) {
    throw new Error(validated.error);
  }

  await setRaw(ACTIVE_CONFIG_KEY, JSON.stringify(validated.config));
  return validated.config;
}

/**
 * Carga la última configuración activa guardada al iniciar la aplicación.
 */
export async function loadConfig() {
  const rawValue = await getRaw(ACTIVE_CONFIG_KEY);
  if (!rawValue) {
    return { config: { ...DEFAULT_CONFIG }, fromStorage: false };
  }

  try {
    const parsed = JSON.parse(rawValue);
    const validated = validateConfig(parsed);
    if (validated.valid) {
      return { config: validated.config, fromStorage: true };
    }
  } catch {
    // JSON corrupto: regresa a valores por defecto
  }

  return { config: { ...DEFAULT_CONFIG }, fromStorage: false };
}

/**
 * Carga la lista de configuraciones guardadas reutilizables.
 */
export async function loadSavedRoutines() {
  const rawValue = await getRaw(SAVED_ROUTINES_KEY);
  if (!rawValue) {
    return STARTER_ROUTINES.map((item) => ({ ...item }));
  }

  try {
    const parsed = JSON.parse(rawValue);
    if (Array.isArray(parsed)) {
      const validList = parsed
        .map((item) => {
          const check = validateConfig(item);
          if (!check.valid) return null;
          return {
            id: String(item.id || `routine-${Date.now()}`),
            name: check.config.name,
            workSeconds: check.config.workSeconds,
            restSeconds: check.config.restSeconds,
            rounds: check.config.rounds,
          };
        })
        .filter(Boolean);
      return validList;
    }
  } catch {
    // Regresa a presets iniciales si falla el parseo
  }

  return STARTER_ROUTINES.map((item) => ({ ...item }));
}

/**
 * Guarda o actualiza una rutina en la lista local para volver a usarla después.
 */
export async function saveRoutineToList(config) {
  const validated = validateConfig(config);
  if (!validated.valid) {
    throw new Error(validated.error);
  }

  const currentList = await loadSavedRoutines();
  const { name, workSeconds, restSeconds, rounds } = validated.config;

  // Evita duplicar exactamente la misma rutina; si coincide, la mueve arriba
  const filtered = currentList.filter(
    (item) =>
      !(
        item.name.toLowerCase() === name.toLowerCase() &&
        item.workSeconds === workSeconds &&
        item.restSeconds === restSeconds &&
        item.rounds === rounds
      )
  );

  const newEntry = {
    id: `routine-${Date.now()}`,
    name,
    workSeconds,
    restSeconds,
    rounds,
  };

  const nextList = [newEntry, ...filtered].slice(0, 12);
  await setRaw(SAVED_ROUTINES_KEY, JSON.stringify(nextList));
  return nextList;
}

/**
 * Elimina una rutina guardada por su identificador.
 */
export async function deleteRoutineFromList(id) {
  const currentList = await loadSavedRoutines();
  const nextList = currentList.filter((item) => item.id !== id);
  await setRaw(SAVED_ROUTINES_KEY, JSON.stringify(nextList));
  return nextList;
}
