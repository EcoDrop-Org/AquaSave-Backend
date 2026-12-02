import type { PgClient } from '../../../shared/persistence/pg-client.js';
import type { Alert, AlertSeverity, AlertType } from '../domain/alert.js';
import type { AlertRepository } from '../domain/repositories/alert-repository.js';

type AlertRow = {
  id: string;
  device_id: string;
  account_id: string;
  type: string;
  severity: string;
  message: string;
  guidance: string | null;
  triggered_value: number | null;
  threshold_value: number | null;
  created_at: Date;
  resolved_at: Date | null;
  last_notified_at: Date | null;
};

const rowToAlert = (row: AlertRow): Alert => ({
  id: row.id,
  deviceId: row.device_id,
  accountId: row.account_id,
  type: row.type as AlertType,
  severity: row.severity as AlertSeverity,
  message: row.message,
  guidance: row.guidance ?? undefined,
  triggeredValue: row.triggered_value ?? undefined,
  thresholdValue: row.threshold_value ?? undefined,
  createdAt: row.created_at.toISOString(),
  resolvedAt: row.resolved_at?.toISOString(),
  lastNotifiedAt: row.last_notified_at?.toISOString(),
});

export class PgAlertRepository implements AlertRepository {
  constructor(private readonly sql: PgClient) {}

  async save(alert: Alert): Promise<Alert> {
    await this.sql`
      INSERT INTO alerts (
        id, device_id, account_id, type, severity, message, guidance,
        triggered_value, threshold_value, created_at, resolved_at,
        last_notified_at
      ) VALUES (
        ${alert.id}, ${alert.deviceId}, ${alert.accountId}, ${alert.type},
        ${alert.severity}, ${alert.message}, ${alert.guidance ?? null},
        ${alert.triggeredValue ?? null}, ${alert.thresholdValue ?? null},
        ${alert.createdAt}, ${alert.resolvedAt ?? null},
        ${alert.lastNotifiedAt ?? null}
      )
    `;
    return alert;
  }

  async findOpen(deviceId: string, type: AlertType): Promise<Alert | undefined> {
    const rows = await this.sql<AlertRow[]>`
      SELECT * FROM alerts
      WHERE device_id = ${deviceId} AND type = ${type} AND resolved_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const row = rows[0];
    return row ? rowToAlert(row) : undefined;
  }

  async listByAccount(accountId: string, limit: number): Promise<Alert[]> {
    const rows = await this.sql<AlertRow[]>`
      SELECT * FROM alerts
      WHERE account_id = ${accountId}
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
    return rows.map(rowToAlert);
  }

  async listByDevice(deviceId: string, limit: number): Promise<Alert[]> {
    const rows = await this.sql<AlertRow[]>`
      SELECT * FROM alerts
      WHERE device_id = ${deviceId}
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
    return rows.map(rowToAlert);
  }

  async markNotified(alertId: string, at: string): Promise<void> {
    await this.sql`
      UPDATE alerts SET last_notified_at = ${at} WHERE id = ${alertId}
    `;
  }

  async resolve(alertId: string, at: string): Promise<void> {
    await this.sql`
      UPDATE alerts SET resolved_at = ${at}
      WHERE id = ${alertId} AND resolved_at IS NULL
    `;
  }

  async resolveOpenByType(
    deviceId: string,
    type: AlertType,
    at: string,
  ): Promise<void> {
    await this.sql`
      UPDATE alerts SET resolved_at = ${at}
      WHERE device_id = ${deviceId} AND type = ${type} AND resolved_at IS NULL
    `;
  }
}
