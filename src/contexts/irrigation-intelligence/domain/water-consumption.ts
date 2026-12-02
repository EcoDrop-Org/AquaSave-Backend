import type { IrrigationEvent } from './irrigation-event.js';

/**
 * Como se obtuvo una cifra de consumo (US11).
 *
 * El kit no lleva caudalimetro: el volumen se deduce de caudal x duracion.
 * El criterio de aceptacion pide distinguir una medicion de una estimacion
 * y, sin datos suficientes, responder "no disponible" en lugar de 0 litros,
 * que se leeria como "no gasto agua".
 */
export type ConsumptionMethod = 'measured' | 'estimated' | 'unavailable';

export type WaterConsumption = {
  liters?: number;
  method: ConsumptionMethod;
  /** Texto listo para la app, para no repetir la regla en el cliente. */
  explanation: string;
};

export const UNAVAILABLE_LABEL = 'No disponible';

/** Consumo de un evento concreto. */
export const consumptionForEvent = (
  event: IrrigationEvent,
): WaterConsumption => {
  if (event.status === 'skipped') {
    return {
      method: 'unavailable',
      explanation: 'El ciclo se omitio, no hubo consumo de agua.',
    };
  }
  if (!event.endedAt) {
    return {
      method: 'unavailable',
      explanation: 'El riego sigue en curso: el consumo aun no es definitivo.',
    };
  }
  // Sin caudal calibrado no hay forma de estimar: 0 L seria enganoso.
  if (event.litersConsumed <= 0) {
    return {
      method: 'unavailable',
      explanation:
        'No hay un caudal calibrado para este dispositivo, asi que el ' +
        'volumen no se puede estimar.',
    };
  }

  const durationMin =
    (Date.parse(event.endedAt) - Date.parse(event.startedAt)) / 60000;

  return {
    liters: event.litersConsumed,
    method: 'estimated',
    explanation:
      `Estimado a partir del caudal de la bomba y ${durationMin.toFixed(1)} ` +
      'minutos de riego. El kit no incluye caudalimetro.',
  };
};

/** Consumo agregado de un periodo (US25). */
export const consumptionForPeriod = (
  events: IrrigationEvent[],
): WaterConsumption => {
  const completed = events.filter(
    (event) => event.status === 'completed' && event.litersConsumed > 0,
  );

  if (completed.length === 0) {
    return {
      method: 'unavailable',
      explanation:
        'No hay riegos con caudal calibrado en el periodo, asi que no se ' +
        'puede estimar el volumen.',
    };
  }

  const liters = Number(
    completed.reduce((sum, event) => sum + event.litersConsumed, 0).toFixed(2),
  );

  return {
    liters,
    method: 'estimated',
    explanation:
      `Estimado sumando ${completed.length} riego(s), cada uno calculado ` +
      'con el caudal de la bomba y su duracion.',
  };
};
