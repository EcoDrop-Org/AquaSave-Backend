import { describe, expect, it } from 'vitest';

import { compareWithBaseline } from './consumption-baseline.js';
import type { IrrigationEvent } from './irrigation-event.js';
import {
  consumptionForEvent,
  consumptionForPeriod,
} from './water-consumption.js';

const event = (over: Partial<IrrigationEvent> = {}): IrrigationEvent => ({
  id: 'e1',
  deviceId: 'd1',
  startedAt: '2026-06-01T10:00:00Z',
  endedAt: '2026-06-01T10:05:00Z',
  litersConsumed: 7,
  triggerType: 'scheduled',
  status: 'completed',
  wasSkipped: false,
  ...over,
});

describe('consumptionForEvent (US11)', () => {
  it('marca el volumen como estimado y explica el metodo', () => {
    const c = consumptionForEvent(event());

    expect(c.method).toBe('estimated');
    expect(c.liters).toBe(7);
    expect(c.explanation).toContain('caudal');
  });

  // El criterio pide "No disponible" en lugar de cero litros.
  it('sin caudal calibrado responde no disponible, no 0 L', () => {
    const c = consumptionForEvent(event({ litersConsumed: 0 }));

    expect(c.method).toBe('unavailable');
    expect(c.liters).toBeUndefined();
  });

  it('un riego en curso no da un consumo definitivo', () => {
    const c = consumptionForEvent(event({ endedAt: undefined }));

    expect(c.method).toBe('unavailable');
  });

  it('un ciclo omitido no consumio agua', () => {
    const c = consumptionForEvent(
      event({ status: 'skipped', wasSkipped: true, litersConsumed: 0 }),
    );

    expect(c.method).toBe('unavailable');
    expect(c.explanation).toContain('omitio');
  });
});

describe('consumptionForPeriod', () => {
  it('suma solo los riegos completados con caudal', () => {
    const c = consumptionForPeriod([
      event({ litersConsumed: 3 }),
      event({ litersConsumed: 4 }),
      event({ status: 'skipped', litersConsumed: 0 }),
    ]);

    expect(c.liters).toBe(7);
    expect(c.method).toBe('estimated');
  });

  it('sin riegos utiles responde no disponible', () => {
    expect(consumptionForPeriod([]).method).toBe('unavailable');
  });
});

describe('compareWithBaseline (US26)', () => {
  const start = new Date('2026-06-08T00:00:00Z');
  const end = new Date('2026-06-15T00:00:00Z');

  it('compara contra el periodo anterior equivalente', () => {
    const c = compareWithBaseline(
      [
        // Periodo anterior: 10 L
        event({ startedAt: '2026-06-02T10:00:00Z', litersConsumed: 10 }),
        // Periodo actual: 6 L
        event({ startedAt: '2026-06-10T10:00:00Z', litersConsumed: 6 }),
      ],
      start,
      end,
    );

    expect(c.currentLiters).toBe(6);
    expect(c.baselineLiters).toBe(10);
    expect(c.deltaLiters).toBe(-4);
    expect(c.deltaPct).toBe(-40);
    expect(c.explanation).toContain('ahorro');
  });

  it('avisa cuando no hay historial para la linea base', () => {
    const c = compareWithBaseline(
      [event({ startedAt: '2026-06-10T10:00:00Z', litersConsumed: 6 })],
      start,
      end,
    );

    expect(c.baselineLiters).toBeUndefined();
    expect(c.explanation).toContain('historial');
  });

  it('informa un aumento de consumo', () => {
    const c = compareWithBaseline(
      [
        event({ startedAt: '2026-06-02T10:00:00Z', litersConsumed: 4 }),
        event({ startedAt: '2026-06-10T10:00:00Z', litersConsumed: 6 }),
      ],
      start,
      end,
    );

    expect(c.deltaLiters).toBe(2);
    expect(c.explanation).toContain('mas');
  });
});
