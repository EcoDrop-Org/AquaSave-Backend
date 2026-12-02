import type { Alert, AlertType } from '../alert.js';

export interface AlertRepository {
  save(alert: Alert): Promise<Alert>;
  /** Alerta abierta (sin resolver) de ese tipo para el dispositivo. */
  findOpen(deviceId: string, type: AlertType): Promise<Alert | undefined>;
  /** Alertas de la cuenta, mas recientes primero. */
  listByAccount(accountId: string, limit: number): Promise<Alert[]>;
  listByDevice(deviceId: string, limit: number): Promise<Alert[]>;
  markNotified(alertId: string, at: string): Promise<void>;
  resolve(alertId: string, at: string): Promise<void>;
  /** Cierra las abiertas de ese tipo cuando la condicion se normaliza. */
  resolveOpenByType(deviceId: string, type: AlertType, at: string): Promise<void>;
}
