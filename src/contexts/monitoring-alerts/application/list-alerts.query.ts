import type { Alert } from '../domain/alert.js';
import type { AlertRepository } from '../domain/repositories/alert-repository.js';

export type AlertSummary = {
  total: number;
  open: number;
  critical: number;
};

/** Alertas recientes de la cuenta (US29). */
export class ListAlertsQuery {
  constructor(private readonly alerts: AlertRepository) {}

  async execute(
    accountId: string,
    options: { limit?: number; onlyOpen?: boolean } = {},
  ): Promise<{ alerts: Alert[]; summary: AlertSummary }> {
    const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
    const all = await this.alerts.listByAccount(accountId, limit);
    const alerts = options.onlyOpen ? all.filter((a) => !a.resolvedAt) : all;

    return {
      alerts,
      summary: {
        total: all.length,
        open: all.filter((a) => !a.resolvedAt).length,
        critical: all.filter((a) => !a.resolvedAt && a.severity === 'critical')
          .length,
      },
    };
  }
}
