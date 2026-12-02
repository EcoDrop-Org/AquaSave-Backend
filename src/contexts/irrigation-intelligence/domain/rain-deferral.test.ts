import { describe, expect, it } from 'vitest';

import { evaluateRainDeferral, MAX_DEFERRAL_MS } from './rain-deferral.js';
import type { WeatherForecast } from './weather-forecast.js';

const NOW = Date.parse('2026-06-01T12:00:00Z');

const forecast = (over: Partial<WeatherForecast> = {}): WeatherForecast => ({
  deviceId: 'd1',
  locationName: 'Lima',
  latitude: -12,
  longitude: -77,
  temperatureC: 22,
  apparentTemperatureC: 22,
  humidityPct: 60,
  rainProbabilityPct: 0,
  precipitationMm: 0,
  windSpeedKmh: 5,
  conditionLabel: 'Despejado',
  isEstimated: false,
  retrievedAt: new Date(NOW).toISOString(),
  validUntil: new Date(NOW + 3600_000).toISOString(),
  ...over,
});

describe('evaluateRainDeferral', () => {
  it('aplaza cuando la planta esta expuesta y la lluvia supera el umbral', () => {
    const d = evaluateRainDeferral(
      { rainExposed: true, rainPausePct: 70 },
      forecast({ rainProbabilityPct: 85 }),
      { now: NOW },
    );

    expect(d.defer).toBe(true);
    expect(d.reason).toContain('85');
  });

  it('aplaza si hay precipitacion prevista aunque la probabilidad sea baja', () => {
    const d = evaluateRainDeferral(
      { rainExposed: true },
      forecast({ rainProbabilityPct: 10, precipitationMm: 3 }),
      { now: NOW },
    );

    expect(d.defer).toBe(true);
  });

  it('respeta el umbral configurado por el usuario (US19)', () => {
    const d = evaluateRainDeferral(
      { rainExposed: true, rainPausePct: 90 },
      forecast({ rainProbabilityPct: 85 }),
      { now: NOW },
    );

    expect(d.defer).toBe(false);
  });

  // US18 escenario 2: planta protegida -> sin aplazamiento climatico.
  it('no aplaza una planta protegida de la lluvia', () => {
    const d = evaluateRainDeferral(
      { rainExposed: false },
      forecast({ rainProbabilityPct: 100, precipitationMm: 20 }),
      { now: NOW },
    );

    expect(d.defer).toBe(false);
    expect(d.reason).toContain('no esta expuesta');
  });

  // US18 escenario 2: pronostico vencido -> configuracion local.
  it('no aplaza con un pronostico vencido', () => {
    const d = evaluateRainDeferral(
      { rainExposed: true },
      forecast({
        rainProbabilityPct: 100,
        validUntil: new Date(NOW - 1000).toISOString(),
      }),
      { now: NOW },
    );

    expect(d.defer).toBe(false);
    expect(d.reason).toContain('vencido');
  });

  it('no aplaza con un pronostico estimado, que no es una medicion', () => {
    const d = evaluateRainDeferral(
      { rainExposed: true },
      forecast({ rainProbabilityPct: 100, isEstimated: true }),
      { now: NOW },
    );

    expect(d.defer).toBe(false);
  });

  // "se aplaza dentro del limite permitido": no indefinidamente.
  it('riega igual al superar el limite de aplazamiento', () => {
    const d = evaluateRainDeferral(
      { rainExposed: true },
      forecast({ rainProbabilityPct: 100 }),
      {
        now: NOW,
        lastIrrigationAt: new Date(NOW - MAX_DEFERRAL_MS - 1).toISOString(),
      },
    );

    expect(d.defer).toBe(false);
    expect(d.reason).toContain('limite');
  });

  it('no aplaza sin pronostico', () => {
    expect(
      evaluateRainDeferral({ rainExposed: true }, undefined, { now: NOW }).defer,
    ).toBe(false);
  });
});
