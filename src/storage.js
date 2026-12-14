/**
 * Persistencia local (RF-05).
 * Usa @capacitor/preferences (SharedPreferences nativo en Android)
 * con respaldo en localStorage para pruebas en navegador.
 */

import { Preferences } from '@capacitor/preferences';
import { DEFAULT_CONFIG, validateConfig } from './timer.js';

const STORAGE_KEY = 'interval_timer_config_v1';

/**
 * Guarda la configuración de trabajo, descanso y rondas en el almacenamiento local del dispositivo.
 */
export async function saveConfig(config) {
  const validated = validateConfig(config);
  if (!validated.valid) {
    throw new Error(validated.error);
  }

  const serialized = JSON.stringify(validated.config);

  try {
    await Preferences.set({ key: STORAGE_KEY, value: serialized });
  } catch {
    // Si Preferences no está disponible en algún entorno, continúa con localStorage
  }

  try {
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Ignora errores de cuota si localStorage no está disponible
  }

  return validated.config;
}

/**
 * Carga la última configuración guardada al iniciar la aplicación.
 * Si no existe configuración previa válida, retorna los valores por defecto.
 */
export async function loadConfig() {
  let rawValue = null;

  try {
    const result = await Preferences.get({ key: STORAGE_KEY });
    rawValue = result?.value ?? null;
  } catch {
    rawValue = null;
  }

  if (!rawValue) {
    try {
      rawValue = localStorage.getItem(STORAGE_KEY);
    } catch {
      rawValue = null;
    }
  }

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
    // JSON corrupto: regresamos a valores por defecto
  }

  return { config: { ...DEFAULT_CONFIG }, fromStorage: false };
}
