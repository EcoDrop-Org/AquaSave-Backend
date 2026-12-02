import { notFound } from '../../../shared/http/http-error.js';
import type { AlertRepository } from '../domain/repositories/alert-repository.js';

/** Marcar una alerta como atendida desde la app. */
export class ResolveAlertService {
  constructor(private readonly alerts: AlertRepository) {}

  async execute(accountId: string, alertId: string): Promise<void> {
    const owned = await this.alerts.listByAccount(accountId, 200);
    if (!owned.some((a) => a.id === alertId)) {
      throw notFound('Alert not found');
    }
    await this.alerts.resolve(alertId, new Date().toISOString());
  }
}
