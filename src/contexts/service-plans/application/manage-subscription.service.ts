import { badRequest } from '../../../shared/http/http-error.js';
import { FREE_PLAN_ID, planById, SERVICE_PLANS } from '../domain/plan.js';
import type { ServicePlan } from '../domain/plan.js';
import {
  effectivePlanId,
  effectiveStatus,
  freeSubscription,
  type Subscription,
} from '../domain/subscription.js';
import type { SubscriptionRepository } from '../domain/repositories/subscription-repository.js';

export type SubscriptionView = {
  subscription: Subscription;
  /** Estado real, ya considerando el vencimiento. */
  status: ReturnType<typeof effectiveStatus>;
  /** Plan con el que se sirven las prestaciones ahora. */
  plan: ServicePlan;
  /** true si la fila dice 'active' pero la vigencia ya paso. */
  expired: boolean;
};

export class ManageSubscriptionService {
  constructor(private readonly subscriptions: SubscriptionRepository) {}

  /** Catalogo publicado (US40). */
  listPlans(): ServicePlan[] {
    return SERVICE_PLANS;
  }

  /**
   * Suscripcion de la cuenta. Si nunca se suscribio, el plan gratuito, que
   * no se persiste hasta que haya un cambio real: una cuenta nueva no
   * necesita una fila para estar en el plan por defecto.
   */
  async get(accountId: string): Promise<SubscriptionView> {
    const stored = await this.subscriptions.findByAccount(accountId);
    const subscription =
      stored ?? freeSubscription(accountId, new Date().toISOString());

    const status = effectiveStatus(subscription);
    const planId = effectivePlanId(subscription);

    return {
      subscription,
      status,
      plan: planById(planId) ?? planById(FREE_PLAN_ID)!,
      expired: subscription.status === 'active' && status === 'expired',
    };
  }

  /**
   * Confirma una suscripcion (US41 escenario 1).
   *
   * Es idempotente: confirmar dos veces el mismo plan no acumula vigencia.
   * El criterio pide que las prestaciones "se apliquen una sola vez", y sin
   * esto un doble clic regalaria 60 dias.
   */
  async subscribe(accountId: string, planId: string): Promise<SubscriptionView> {
    const plan = planById(planId);
    if (!plan) throw badRequest('El plan indicado no existe.');

    const current = await this.subscriptions.findByAccount(accountId);

    if (
      current &&
      current.planId === plan.id &&
      effectiveStatus(current) === 'active'
    ) {
      // Ya estaba suscrito y vigente: se devuelve el estado sin extenderlo.
      return this.get(accountId);
    }

    const now = new Date();
    const renewsAt =
      plan.validityDays > 0
        ? new Date(
            now.getTime() + plan.validityDays * 24 * 60 * 60 * 1000,
          ).toISOString()
        : undefined;

    await this.subscriptions.upsert({
      accountId,
      planId: plan.id,
      status: 'active',
      startedAt: now.toISOString(),
      renewsAt,
    });

    return this.get(accountId);
  }

  /**
   * Cancela la suscripcion (US41 escenario 2).
   *
   * Solo cambia prestaciones: no toca dispositivos, umbrales ni riegos en
   * curso. El criterio es explicito en que cancelar no debe impedir detener
   * el riego ni alterar los limites locales del dispositivo.
   */
  async cancel(accountId: string): Promise<SubscriptionView> {
    const current = await this.subscriptions.findByAccount(accountId);
    if (!current || current.planId === FREE_PLAN_ID) {
      throw badRequest('No hay una suscripcion de pago que cancelar.');
    }

    const now = new Date().toISOString();
    await this.subscriptions.upsert({
      ...current,
      status: 'cancelled',
      cancelledAt: now,
    });

    return this.get(accountId);
  }
}
