import { join } from 'node:path';

import { JsonStore } from '../../../shared/persistence/json-store.js';
import type { Alert, AlertType } from '../domain/alert.js';
import type { AlertRepository } from '../domain/repositories/alert-repository.js';

type AlertsFile = { alerts: Alert[] };

export class FileAlertRepository implements AlertRepository {
  private readonly store: JsonStore<AlertsFile>;

  constructor(dataDir: string) {
    this.store = new JsonStore<AlertsFile>(join(dataDir, 'alerts.json'), {
      alerts: [],
    });
  }

  async save(alert: Alert): Promise<Alert> {
    const data = await this.store.read();
    data.alerts.push(alert);
    await this.store.write(data);
    return alert;
  }

  async findOpen(deviceId: string, type: AlertType): Promise<Alert | undefined> {
    const data = await this.store.read();
    return data.alerts
      .filter(
        (a) => a.deviceId === deviceId && a.type === type && !a.resolvedAt,
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  }

  async listByAccount(accountId: string, limit: number): Promise<Alert[]> {
    const data = await this.store.read();
    return data.alerts
      .filter((a) => a.accountId === accountId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, limit);
  }

  async listByDevice(deviceId: string, limit: number): Promise<Alert[]> {
    const data = await this.store.read();
    return data.alerts
      .filter((a) => a.deviceId === deviceId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, limit);
  }

  async markNotified(alertId: string, at: string): Promise<void> {
    const data = await this.store.read();
    const alert = data.alerts.find((a) => a.id === alertId);
    if (!alert) return;
    alert.lastNotifiedAt = at;
    await this.store.write(data);
  }

  async resolve(alertId: string, at: string): Promise<void> {
    const data = await this.store.read();
    const alert = data.alerts.find((a) => a.id === alertId && !a.resolvedAt);
    if (!alert) return;
    alert.resolvedAt = at;
    await this.store.write(data);
  }

  async resolveOpenByType(
    deviceId: string,
    type: AlertType,
    at: string,
  ): Promise<void> {
    const data = await this.store.read();
    let changed = false;
    for (const alert of data.alerts) {
      if (alert.deviceId === deviceId && alert.type === type && !alert.resolvedAt) {
        alert.resolvedAt = at;
        changed = true;
      }
    }
    if (changed) await this.store.write(data);
  }
}
