import { describe, expect, it } from 'vitest';

import { FREE_PLAN_ID, planById, SERVICE_PLANS } from './plan.js';
import {
  effectivePlanId,
  effectiveStatus,
  freeSubscription,
  type Subscription,
} from './subscription.js';

const NOW = Date.parse('2026-06-15T12:00:00Z');

const sub = (over: Partial<Subscription> = {}): Subscription => ({
  accountId: 'acc1',
  planId: 'cuidado',
  status: 'active',
  startedAt: '2026-06-01T00:00:00Z',
  renewsAt: '2026-07-01T00:00:00Z',
  ...over,
});

describe('catalogo de planes (US40)', () => {
  it('cada plan publica precio, vigencia y funciones', () => {
    for (const plan of SERVICE_PLANS) {
      expect(plan.pricePen).toBeGreaterThanOrEqual(0);
      expect(plan.validityDays).toBeGreaterThanOrEqual(0);
      expect(plan.features.length).toBeGreaterThan(0);
    }
  });

  it('existe un plan gratuito', () => {
    expect(planById(FREE_PLAN_ID)?.pricePen).toBe(0);
  });
});

describe('suscripcion por defecto (US40 escenario 2)', () => {
  // El criterio pide que el nivel Principiante/Experto no suscriba a nada.
  it('una cuenta nueva queda en el plan gratuito', () => {
    const s = freeSubscription('acc1', new Date(NOW).toISOString());

    expect(s.planId).toBe(FREE_PLAN_ID);
    expect(s.status).toBe('active');
    expect(s.renewsAt).toBeUndefined();
  });
});

describe('vigencia (US41 escenario 2)', () => {
  it('una suscripcion vigente sigue activa', () => {
    expect(effectiveStatus(sub(), NOW)).toBe('active');
  });

  it('una activa con la vigencia pasada cuenta como vencida', () => {
    expect(
      effectiveStatus(sub({ renewsAt: '2026-06-10T00:00:00Z' }), NOW),
    ).toBe('expired');
  });

  it('al vencer, las prestaciones vuelven al plan gratuito', () => {
    expect(
      effectivePlanId(sub({ renewsAt: '2026-06-10T00:00:00Z' }), NOW),
    ).toBe(FREE_PLAN_ID);
  });

  it('una cancelada tambien vuelve al gratuito', () => {
    expect(effectivePlanId(sub({ status: 'cancelled' }), NOW)).toBe(
      FREE_PLAN_ID,
    );
  });

  it('el plan gratuito no vence', () => {
    expect(
      effectiveStatus(
        sub({ planId: 'gratuito', renewsAt: undefined }),
        NOW,
      ),
    ).toBe('active');
  });
});
