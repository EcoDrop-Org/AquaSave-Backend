import type { WeatherForecast } from './weather-forecast.js';

export type RainDeferralConfig = {
  /** La planta esta expuesta a la lluvia (US19). */
  rainExposed: boolean;
  /** Probabilidad desde la que se aplaza, 0-100. */
  rainPausePct?: number;
};

export type RainDeferralDecision =
  | { defer: false; reason?: string }
  | { defer: true; reason: string };

/** Limite de aplazamiento: pasado esto se riega aunque el pronostico insista. */
export const MAX_DEFERRAL_MS = 12 * 60 * 60 * 1000;

const DEFAULT_PAUSE_PCT = 70;

/**
 * Decide si un riego se aplaza por lluvia prevista (US18).
 *
 * Reglas que vienen de los criterios de aceptacion:
 *  - Solo aplica a plantas EXPUESTAS: una protegida usa su configuracion
 *    local sin aplazamiento climatico.
 *  - Un pronostico VENCIDO no aplaza: seria decidir con datos viejos.
 *  - Un pronostico ESTIMADO (el proveedor fallo) tampoco: son valores por
 *    defecto, no una prediccion.
 *  - El aplazamiento tiene tope (MAX_DEFERRAL_MS) para no dejar la planta
 *    sin agua indefinidamente si siempre "va a llover".
 */
export const evaluateRainDeferral = (
  config: RainDeferralConfig,
  forecast: WeatherForecast | undefined,
  options: { lastIrrigationAt?: string; now?: number } = {},
): RainDeferralDecision => {
  if (!config.rainExposed) {
    return { defer: false, reason: 'La planta no esta expuesta a la lluvia.' };
  }
  if (!forecast) {
    return { defer: false, reason: 'Sin pronostico disponible.' };
  }
  if (forecast.isEstimated) {
    return { defer: false, reason: 'El pronostico no es una medicion real.' };
  }

  const now = options.now ?? Date.now();
  if (Date.parse(forecast.validUntil) < now) {
    return { defer: false, reason: 'El pronostico esta vencido.' };
  }

  // Tope de aplazamiento: si ya se aplazo demasiado, riega igual.
  if (options.lastIrrigationAt) {
    const since = now - Date.parse(options.lastIrrigationAt);
    if (since >= MAX_DEFERRAL_MS) {
      return {
        defer: false,
        reason: 'Se alcanzo el limite de aplazamiento por lluvia.',
      };
    }
  }

  const threshold = config.rainPausePct ?? DEFAULT_PAUSE_PCT;
  if (forecast.precipitationMm > 0) {
    return {
      defer: true,
      reason: `Lluvia prevista (${forecast.precipitationMm} mm): riego aplazado.`,
    };
  }
  if (forecast.rainProbabilityPct >= threshold) {
    return {
      defer: true,
      reason:
        `Probabilidad de lluvia ${forecast.rainProbabilityPct} % ` +
        `(umbral ${threshold} %): riego aplazado.`,
    };
  }

  return { defer: false };
};
