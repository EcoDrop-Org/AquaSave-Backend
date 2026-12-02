import { FREE_PLAN_ID, type PlanId } from './plan.js';

export type SubscriptionStatus = 'active' | 'cancelled' | 'expired';

export type Subscription = {
  accountId: string;
  planId: PlanId;
  status: SubscriptionStatus;
  startedAt: string;
  /** Fin de la vigencia. undefined en el plan gratuito. */
  renewsAt?: string;
  cancelledAt?: string;
};

/**
 * Suscripcion por defecto (US40 escenario 2): toda cuenta esta en el plan
 * gratuito y NUNCA se le asigna uno pagado por su nivel de experiencia.
 * Principiante y Experto son perfiles de orientacion, no de facturacion.
 */
export const freeSubscription = (
  accountId: string,
  startedAt: string,
): Subscription => ({
  accountId,
  planId: FREE_PLAN_ID,
  status: 'active',
  startedAt,
});

/**
 * Estado efectivo: una suscripcion 'active' cuya vigencia ya paso cuenta
 * como vencida aunque la fila siga diciendo 'active' (US41 escenario 2).
 */
export const effectiveStatus = (
  subscription: Subscription,
  now = Date.now(),
): SubscriptionStatus => {
  if (subscription.status !== 'active') return subscription.status;
  if (!subscription.renewsAt) return 'active';
  return Date.parse(subscription.renewsAt) < now ? 'expired' : 'active';
};

/** Plan con el que se sirven las prestaciones ahora mismo. */
export const effectivePlanId = (
  subscription: Subscription,
  now = Date.now(),
): PlanId =>
  effectiveStatus(subscription, now) === 'active'
    ? subscription.planId
    : FREE_PLAN_ID;
