import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IntervalTimerEngine,
  formatTime,
  validateConfig,
} from '../src/timer.js';

test('formatTime formatea MM:SS correctamente y evita negativos', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(5), '00:05');
  assert.equal(formatTime(65), '01:05');
  assert.equal(formatTime(600), '10:00');
  assert.equal(formatTime(-12), '00:00');
});

test('validateConfig rechaza valores <= 0 o no enteros', () => {
  assert.equal(validateConfig({ workSeconds: 0, restSeconds: 3, rounds: 2 }).valid, false);
  assert.equal(validateConfig({ workSeconds: 5, restSeconds: -1, rounds: 2 }).valid, false);
  assert.equal(validateConfig({ workSeconds: 5, restSeconds: 3, rounds: 0 }).valid, false);
  assert.equal(validateConfig({ workSeconds: 2.5, restSeconds: 3, rounds: 1 }).valid, false);

  const ok = validateConfig({ name: 'Demo', workSeconds: 5, restSeconds: 3, rounds: 2 });
  assert.equal(ok.valid, true);
  assert.equal(ok.config.name, 'Demo');
  assert.equal(ok.config.workSeconds, 5);
  assert.equal(ok.config.restSeconds, 3);
  assert.equal(ok.config.rounds, 2);
});

test('ciclo completo 5s trabajo / 3s descanso / 2 rondas alterna fases, emite 3-2-1 y nunca cae en negativos', () => {
  const events = [];
  const ticks = [];
  const engine = new IntervalTimerEngine({
    config: { workSeconds: 5, restSeconds: 3, rounds: 2 },
    onPhaseChange: (ev) => events.push(ev),
    onCountdownTick: (sec) => ticks.push(sec),
  });

  engine.status = 'running';

  // 4 ticks de trabajo (5 -> 4 -> 3 -> 2 -> 1)
  for (let i = 0; i < 4; i += 1) {
    engine.tick();
  }
  assert.equal(engine.getState().phase, 'work');
  assert.equal(engine.getState().remainingSeconds, 1);
  assert.deepEqual(ticks, [3, 2, 1]);

  // 5to tick cambia a descanso (Ronda 1)
  engine.tick();
  assert.equal(engine.getState().phase, 'rest');
  assert.equal(engine.getState().currentRound, 1);
  assert.equal(engine.getState().remainingSeconds, 3);
  assert.deepEqual(events, ['to-rest']);

  // 3 ticks de descanso cambian a Ronda 2 Trabajo
  engine.tick();
  engine.tick();
  engine.tick();
  assert.equal(engine.getState().phase, 'work');
  assert.equal(engine.getState().currentRound, 2);
  assert.equal(engine.getState().remainingSeconds, 5);
  assert.deepEqual(events, ['to-rest', 'to-work']);

  // 5 ticks de trabajo Ronda 2 -> Descanso Ronda 2
  for (let i = 0; i < 5; i += 1) {
    engine.tick();
  }
  assert.equal(engine.getState().phase, 'rest');
  assert.equal(engine.getState().currentRound, 2);
  assert.equal(engine.getState().remainingSeconds, 3);

  // 3 ticks de descanso Ronda 2 -> Fin total
  for (let i = 0; i < 3; i += 1) {
    engine.tick();
  }
  assert.equal(engine.getState().status, 'finished');
  assert.equal(engine.getState().remainingSeconds, 0);
  assert.deepEqual(events, ['to-rest', 'to-work', 'to-rest', 'finished']);

  // Ticks extra tras finalizar no producen negativos
  engine.tick();
  assert.equal(engine.getState().remainingSeconds, 0);
});

test('start() repetido no crea múltiples temporizadores y pause/reset/forceReset funcionan bien', () => {
  const engine = new IntervalTimerEngine({
    config: { workSeconds: 5, restSeconds: 3, rounds: 2 },
  });

  assert.equal(engine.start(), true);
  const firstId = engine.intervalId;
  assert.notEqual(firstId, null);

  // Presionar Iniciar otra vez no reemplaza ni duplica el intervalo
  assert.equal(engine.start(), false);
  assert.equal(engine.intervalId, firstId);

  // Simula 2 segundos y pausa
  engine.tick();
  engine.tick();
  assert.equal(engine.pause(), true);
  assert.equal(engine.intervalId, null);
  assert.equal(engine.getState().status, 'paused');
  assert.equal(engine.getState().remainingSeconds, 3);

  // Reanudar conserva el tiempo restante
  assert.equal(engine.start(), true);
  assert.equal(engine.getState().remainingSeconds, 3);

  // Cambiar configuración con forceReset limpia memoria y carga la nueva rutina
  engine.setConfig({ name: 'Nueva', workSeconds: 10, restSeconds: 4, rounds: 3 }, { forceReset: true });
  assert.equal(engine.intervalId, null);
  assert.equal(engine.getState().status, 'idle');
  assert.equal(engine.getState().remainingSeconds, 10);
  assert.equal(engine.getState().totalRounds, 3);

  // Reiniciar deja estado inicial limpio
  engine.reset();
  assert.equal(engine.intervalId, null);
  assert.equal(engine.getState().status, 'idle');
  assert.equal(engine.getState().phase, 'work');
  assert.equal(engine.getState().currentRound, 1);
  assert.equal(engine.getState().remainingSeconds, 10);
});
