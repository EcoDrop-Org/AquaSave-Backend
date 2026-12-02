import { randomUUID } from 'node:crypto';

import type { DeviceRepository } from '../../device-management/domain/repositories/device-repository.js';
import { shouldNotifyAgain, type Alert } from '../domain/alert.js';
import {
  evaluateAlerts,
  type AlertThresholds,
  type ReadingForAlerts,
} from '../domain/alert-rules.js';
import type { AlertRepository } from '../domain/repositories/alert-repository.js';

export type EvaluateAlertsInput = {
  deviceId: string;
  soilMoisturePct: number;
  temperatureC?: number;
  soilSensorOk?: boolean;
};

/**
 * Convierte una lectura en alertas persistidas (US20, US21, US22).
 *
 * Se invoca desde el ingreso de telemetria, que es el unico punto por el que
 * pasan todas las lecturas. Nunca lanza: una alerta que falla no debe
 * impedir que la telemetria se guarde.
 */
export class EvaluateAlertsService {
  constructor(
    private readonly alerts: AlertRepository,
    private readonly devices: DeviceRepository,
  ) {}

  async execute(input: EvaluateAlertsInput): Promise<Alert[]> {
    const device = await this.devices.findById(input.deviceId);
    if (!device) return [];

    const settings = await this.devices
      .getSettings(input.deviceId)
      .catch(() => ({}) as Record<string, unknown>);

    const thresholds: AlertThresholds = {
      minMoisture: numberOrUndefined(settings['minMoisture']),
      maxMoisture: numberOrUndefined(settings['maxMoisture']),
      hotAlertC: numberOrUndefined(settings['hotAlertC']),
      coldAlertC: numberOrUndefined(settings['coldAlertC']),
    };

    const reading: ReadingForAlerts = {
      soilMoisturePct: input.soilMoisturePct,
      temperatureC: input.temperatureC,
      soilSensorOk: input.soilSensorOk,
      hasTemperature: input.temperatureC !== undefined,
    };

    const candidates = evaluateAlerts(reading, thresholds);
    const raisedTypes = new Set(candidates.map((c) => c.type));
    const now = new Date().toISOString();
    const result: Alert[] = [];

    for (const candidate of candidates) {
      const open = await this.alerts.findOpen(input.deviceId, candidate.type);

      if (open) {
        // Ya hay una alerta abierta del mismo tipo: no se duplica. Solo se
        // vuelve a notificar si toca (US20 escenario 2).
        if (shouldNotifyAgain(open, candidate.severity, Date.parse(now))) {
          await this.alerts.markNotified(open.id, now);
          result.push({ ...open, lastNotifiedAt: now });
        }
        continue;
      }

      const alert: Alert = {
        id: randomUUID(),
        deviceId: input.deviceId,
        accountId: device.accountId,
        type: candidate.type,
        severity: candidate.severity,
        message: candidate.message,
        guidance: candidate.guidance,
        triggeredValue: candidate.triggeredValue,
        thresholdValue: candidate.thresholdValue,
        createdAt: now,
        lastNotifiedAt: now,
      };
      result.push(await this.alerts.save(alert));
    }

    // Cerrar las abiertas cuya condicion ya no se cumple: una alerta que
    // queda abierta para siempre volveria inutil el listado de "recientes".
    for (const type of [
      'low-moisture',
      'high-moisture',
      'hot-temperature',
      'cold-temperature',
      'sensor-error',
    ] as const) {
      if (!raisedTypes.has(type)) {
        await this.alerts.resolveOpenByType(input.deviceId, type, now);
      }
    }

    return result;
  }
}

const numberOrUndefined = (value: unknown): number | undefined =>
  typeof value === 'number' ? value : undefined;
