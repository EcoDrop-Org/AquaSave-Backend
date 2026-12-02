import { describe, expect, it } from 'vitest';

import { evaluateAlerts } from './alert-rules.js';
import { shouldNotifyAgain, type Alert } from './alert.js';

const reading = (over: Partial<Parameters<typeof evaluateAlerts>[0]> = {}) => ({
  soilMoisturePct: 50,
  temperatureC: 22,
  soilSensorOk: true,
  hasTemperature: true,
  ...over,
});

describe('evaluateAlerts', () => {
  it('no alerta con una lectura normal', () => {
    expect(evaluateAlerts(reading())).toHaveLength(0);
  });

  it('alerta por humedad baja con el umbral configurado (US20)', () => {
    const [alert] = evaluateAlerts(reading({ soilMoisturePct: 20 }), {
      minMoisture: 25,
    });

    expect(alert?.type).toBe('low-moisture');
    expect(alert?.triggeredValue).toBe(20);
    expect(alert?.thresholdValue).toBe(25);
    expect(alert?.guidance).toBeTruthy();
  });

  it('escala a critico cuando el suelo esta muy por debajo del minimo', () => {
    const [alert] = evaluateAlerts(reading({ soilMoisturePct: 5 }), {
      minMoisture: 30,
    });

    expect(alert?.severity).toBe('critical');
  });

  it('alerta por humedad excesiva (US21)', () => {
    const [alert] = evaluateAlerts(reading({ soilMoisturePct: 95 }), {
      maxMoisture: 85,
    });

    expect(alert?.type).toBe('high-moisture');
  });

  // US21 escenario 2: el criterio dice explicitamente que una lectura
  // invalida NO debe afirmar que el sustrato esta saturado.
  it('con el sensor invalido avisa del sensor y no de la humedad', () => {
    const alerts = evaluateAlerts(
      reading({ soilSensorOk: false, soilMoisturePct: 0 }),
      { minMoisture: 30 },
    );

    expect(alerts.map((a) => a.type)).toEqual(['sensor-error']);
  });

  it('alerta por calor y por frio segun los umbrales (US22)', () => {
    expect(
      evaluateAlerts(reading({ temperatureC: 40 }), { hotAlertC: 35 })[0]?.type,
    ).toBe('hot-temperature');

    expect(
      evaluateAlerts(reading({ temperatureC: 2 }), { coldAlertC: 5 })[0]?.type,
    ).toBe('cold-temperature');
  });

  // US22 escenario 2: sin dato valido no se atribuye temperatura extrema.
  it('sin lectura de temperatura no genera alertas de temperatura', () => {
    const alerts = evaluateAlerts(
      reading({ hasTemperature: false, temperatureC: undefined }),
    );

    expect(alerts.filter((a) => a.type.includes('temperature'))).toHaveLength(0);
  });

  it('puede alertar de suelo y de temperatura a la vez', () => {
    const alerts = evaluateAlerts(
      reading({ soilMoisturePct: 10, temperatureC: 40 }),
      { minMoisture: 30, hotAlertC: 35 },
    );

    expect(alerts.map((a) => a.type).sort()).toEqual([
      'hot-temperature',
      'low-moisture',
    ]);
  });
});

describe('shouldNotifyAgain', () => {
  const open = (over: Partial<Alert> = {}): Alert => ({
    id: 'a1',
    deviceId: 'd1',
    accountId: 'acc1',
    type: 'low-moisture',
    severity: 'warning',
    message: 'm',
    createdAt: new Date('2026-01-01T00:00:00Z').toISOString(),
    lastNotifiedAt: new Date('2026-01-01T00:00:00Z').toISOString(),
    ...over,
  });

  const at = (iso: string) => Date.parse(iso);

  // US20 escenario 2: no repetir durante las dos horas siguientes.
  it('calla una alerta equivalente antes de dos horas', () => {
    expect(
      shouldNotifyAgain(open(), 'warning', at('2026-01-01T01:30:00Z')),
    ).toBe(false);
  });

  it('vuelve a notificar pasadas dos horas', () => {
    expect(
      shouldNotifyAgain(open(), 'warning', at('2026-01-01T02:00:01Z')),
    ).toBe(true);
  });

  // "salvo que se cumpla una condicion de agravamiento".
  it('notifica de inmediato si la alerta empeora', () => {
    expect(
      shouldNotifyAgain(open(), 'critical', at('2026-01-01T00:05:00Z')),
    ).toBe(true);
  });
});
