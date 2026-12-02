import type { AlertSeverity, AlertType } from './alert.js';

export type AlertThresholds = {
  minMoisture?: number;
  maxMoisture?: number;
  hotAlertC?: number;
  coldAlertC?: number;
};

export type AlertCandidate = {
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  guidance: string;
  triggeredValue?: number;
  thresholdValue?: number;
};

export type ReadingForAlerts = {
  soilMoisturePct: number;
  temperatureC?: number;
  /** false = lectura del suelo fuera del rango fisico (sensor suelto). */
  soilSensorOk?: boolean;
  /** El dispositivo dejo de reportar temperatura (DHT caido). */
  hasTemperature: boolean;
};

const DEFAULTS = {
  minMoisture: 30,
  maxMoisture: 85,
  hotAlertC: 35,
  coldAlertC: 5,
};

/**
 * Decide que alertas corresponden a una lectura (US20, US21, US22).
 *
 * Es una funcion pura sobre el dominio: no toca base de datos ni red, asi
 * que se puede probar exhaustivamente y no depende de la IA ni del clima.
 *
 * Regla transversal de los tres criterios de aceptacion: una lectura
 * INVALIDA no afirma nada sobre la planta. Si el sensor de suelo esta
 * suelto se avisa del sensor, no de que el sustrato este seco; si no hay
 * temperatura no se inventa una temperatura extrema.
 */
export const evaluateAlerts = (
  reading: ReadingForAlerts,
  thresholds: AlertThresholds = {},
): AlertCandidate[] => {
  const candidates: AlertCandidate[] = [];

  const minMoisture = thresholds.minMoisture ?? DEFAULTS.minMoisture;
  const maxMoisture = thresholds.maxMoisture ?? DEFAULTS.maxMoisture;
  const hotAlertC = thresholds.hotAlertC ?? DEFAULTS.hotAlertC;
  const coldAlertC = thresholds.coldAlertC ?? DEFAULTS.coldAlertC;

  // US21 escenario 2: sensor invalido -> informar el problema de lectura,
  // nunca concluir que el sustrato esta seco o saturado.
  if (reading.soilSensorOk === false) {
    candidates.push({
      type: 'sensor-error',
      severity: 'critical',
      message: 'La lectura de humedad del suelo no es valida.',
      guidance:
        'Revisa que el sensor siga enterrado y bien conectado. Mientras la ' +
        'lectura no sea confiable el riego automatico queda detenido.',
    });
  } else {
    if (reading.soilMoisturePct <= minMoisture) {
      // Muy por debajo del umbral es critico: la planta corre riesgo real.
      const severe = reading.soilMoisturePct <= minMoisture / 2;
      candidates.push({
        type: 'low-moisture',
        severity: severe ? 'critical' : 'warning',
        message: `Humedad baja: ${reading.soilMoisturePct} % (minimo ${minMoisture} %).`,
        guidance: severe
          ? 'El sustrato esta muy seco. Riega ahora y revisa que la bomba responda.'
          : 'Revisa la planta: el riego automatico deberia actuar en breve.',
        triggeredValue: reading.soilMoisturePct,
        thresholdValue: minMoisture,
      });
    }

    if (reading.soilMoisturePct >= maxMoisture) {
      candidates.push({
        type: 'high-moisture',
        severity: 'warning',
        message: `Humedad elevada: ${reading.soilMoisturePct} % (maximo ${maxMoisture} %).`,
        guidance:
          'Revisa el drenaje de la maceta y evita riegos manuales hasta que baje.',
        triggeredValue: reading.soilMoisturePct,
        thresholdValue: maxMoisture,
      });
    }
  }

  // US22 escenario 2: sin lectura valida de temperatura no se genera
  // ninguna alerta de temperatura.
  if (reading.hasTemperature && reading.temperatureC !== undefined) {
    if (reading.temperatureC >= hotAlertC) {
      candidates.push({
        type: 'hot-temperature',
        severity: 'warning',
        message: `Temperatura alta: ${reading.temperatureC} C (maximo ${hotAlertC} C).`,
        guidance:
          'Da sombra a la planta en las horas de mas sol y revisa la humedad mas seguido.',
        triggeredValue: reading.temperatureC,
        thresholdValue: hotAlertC,
      });
    }

    if (reading.temperatureC <= coldAlertC) {
      candidates.push({
        type: 'cold-temperature',
        severity: 'warning',
        message: `Temperatura baja: ${reading.temperatureC} C (minimo ${coldAlertC} C).`,
        guidance:
          'Protege la planta del frio y reduce el riego: el sustrato tarda mas en secar.',
        triggeredValue: reading.temperatureC,
        thresholdValue: coldAlertC,
      });
    }
  }

  return candidates;
};
