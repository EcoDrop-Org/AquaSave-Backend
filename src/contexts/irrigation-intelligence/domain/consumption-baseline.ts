import type { IrrigationEvent } from './irrigation-event.js';
import { consumptionForPeriod, type ConsumptionMethod } from './water-consumption.js';

export type BaselineComparison = {
  /** Litros del periodo consultado. */
  currentLiters?: number;
  /** Litros del periodo equivalente anterior (la linea base). */
  baselineLiters?: number;
  /** Diferencia en litros (negativo = ahorro). */
  deltaLiters?: number;
  /** Diferencia porcentual respecto a la linea base. */
  deltaPct?: number;
  method: ConsumptionMethod;
  explanation: string;
};

/**
 * Compara el consumo de un periodo con el periodo inmediatamente anterior
 * de la misma duracion (US26).
 *
 * La linea base es historica, no un valor teorico inventado: si no hay
 * suficiente historial se dice, en lugar de comparar contra cero y
 * presentar un "ahorro" que no significa nada.
 */
export const compareWithBaseline = (
  events: IrrigationEvent[],
  periodStart: Date,
  periodEnd: Date,
): BaselineComparison => {
  const spanMs = periodEnd.getTime() - periodStart.getTime();
  const baselineStart = new Date(periodStart.getTime() - spanMs);

  const inRange = (event: IrrigationEvent, from: Date, to: Date) => {
    const at = Date.parse(event.startedAt);
    return at >= from.getTime() && at < to.getTime();
  };

  const current = consumptionForPeriod(
    events.filter((e) => inRange(e, periodStart, periodEnd)),
  );
  const baseline = consumptionForPeriod(
    events.filter((e) => inRange(e, baselineStart, periodStart)),
  );

  if (current.method === 'unavailable') {
    return {
      method: 'unavailable',
      explanation: current.explanation,
    };
  }

  if (baseline.method === 'unavailable' || baseline.liters === undefined) {
    return {
      currentLiters: current.liters,
      method: 'estimated',
      explanation:
        'Todavia no hay suficiente historial para comparar: se necesita un ' +
        'periodo anterior con riegos registrados.',
    };
  }

  const currentLiters = current.liters ?? 0;
  const deltaLiters = Number((currentLiters - baseline.liters).toFixed(2));
  const deltaPct = Number(
    ((deltaLiters / baseline.liters) * 100).toFixed(1),
  );

  return {
    currentLiters,
    baselineLiters: baseline.liters,
    deltaLiters,
    deltaPct,
    method: 'estimated',
    explanation:
      deltaLiters <= 0
        ? `Usaste ${Math.abs(deltaLiters)} L menos que el periodo anterior ` +
          `(${Math.abs(deltaPct)} % de ahorro). Ambas cifras son estimadas.`
        : `Usaste ${deltaLiters} L mas que el periodo anterior ` +
          `(${deltaPct} % mas). Ambas cifras son estimadas.`,
  };
};
