import { randomUUID } from 'node:crypto';

import type { DeviceRepository } from '../../device-management/domain/repositories/device-repository.js';
import type { EdgeDeviceGateway } from '../domain/ports/edge-device-gateway.js';
import type { IrrigationEvent } from '../domain/irrigation-event.js';
import type { IrrigationEventRepository } from '../domain/repositories/irrigation-event-repository.js';
import { evaluateRainDeferral } from '../domain/rain-deferral.js';
import type { WeatherIntegrationService } from '../domain/ports/weather-integration-service.js';

/**
 * Margen para confiar en la hora del dispositivo (US16). El firmware publica
 * telemetria cada 5 s; 3 minutos deja espacio a un corte breve de WiFi sin
 * dar por buena la hora de un equipo que lleva mucho sin aparecer.
 */
const CLOCK_TRUST_WINDOW_MS = 3 * 60_000;

type ScheduleSlot = {
  timeText: string;
  enabled: boolean;
};

/**
 * Ejecuta los horarios de riego automatico que el usuario configura en la
 * pantalla de ajustes de la app (guardados en device_settings.schedules).
 *
 * En cada tick (cada ~20 s desde main.ts):
 *  1. Si el minuto actual (HH:MM en SCHEDULE_TIMEZONE) coincide con un
 *     horario habilitado de un dispositivo online sin riego en curso,
 *     encola `open-valve` y crea un evento 'scheduled'.
 *  2. Cierra los riegos 'scheduled' que superen la duracion maxima
 *     (SCHEDULED_RUN_MINUTES); el dispositivo tambien corta solo si el
 *     suelo se satura, en cuyo caso el evento lo completa la telemetria.
 */
export class ScheduledIrrigationService {
  private lastTickMs = Date.now();

  // Si el proceso estuvo dormido (Render free se suspende sin trafico),
  // recuperar horarios perdidos de hasta 10 minutos atras al despertar.
  private static readonly MAX_CATCHUP_MINUTES = 10;

  constructor(
    private readonly devices: DeviceRepository,
    private readonly events: IrrigationEventRepository,
    private readonly edgeGateway: EdgeDeviceGateway,
    private readonly timezone: string,
    private readonly runMinutes: number,
    /** Opcional: sin pronostico el aplazamiento por lluvia no se aplica. */
    private readonly weather?: WeatherIntegrationService,
  ) {}

  /**
   * Registra el ciclo omitido con su motivo (US23). Antes solo se escribia
   * en consola, asi que el usuario no podia saber por que no se rego.
   */
  private async recordSkip(
    deviceId: string,
    reason: string,
    snapshot?: { soilMoisturePct?: number; temperatureC?: number },
  ): Promise<void> {
    const now = new Date().toISOString();
    const event: IrrigationEvent = {
      id: randomUUID(),
      deviceId,
      startedAt: now,
      endedAt: now,
      litersConsumed: 0,
      triggerType: 'scheduled',
      status: 'skipped',
      wasSkipped: true,
      skipReason: reason,
      soilMoisturePct: snapshot?.soilMoisturePct,
      temperatureC: snapshot?.temperatureC,
    };
    await this.events.save(event).catch((err: unknown) =>
      console.error('[Scheduler] No se pudo registrar la omision:', err),
    );
    console.warn(`[Scheduler] Horario omitido (${deviceId}): ${reason}`);
  }

  async tick(now: Date = new Date()): Promise<void> {
    const minutes = this.minutesSinceLastTick(now);
    if (minutes.length > 0) {
      await this.startDueSchedules(minutes);
    }
    await this.stopExpiredScheduledRuns(now);
  }

  /**
   * Minutos HH:MM cuyos limites se cruzaron desde el ultimo tick (con tope
   * de catch-up). Antes se comparaba solo el minuto exacto del tick: si el
   * backend dormia a la hora programada, el riego se perdia para siempre.
   */
  private minutesSinceLastTick(now: Date): string[] {
    const MINUTE_MS = 60_000;
    const start = Math.max(
      this.lastTickMs,
      now.getTime() -
        ScheduledIrrigationService.MAX_CATCHUP_MINUTES * MINUTE_MS,
    );
    this.lastTickMs = now.getTime();

    const result: string[] = [];
    let t = (Math.floor(start / MINUTE_MS) + 1) * MINUTE_MS;
    for (; t <= now.getTime(); t += MINUTE_MS) {
      result.push(this.currentMinute(new Date(t)));
    }
    return result;
  }

  private async startDueSchedules(minutes: string[]): Promise<void> {
    const dueMinutes = new Set(minutes);
    const allSettings = await this.devices.getAllSettings();

    for (const { deviceId, settings } of allSettings) {
      const schedules = this.parseSchedules(settings['schedules']);
      const due = schedules.some(
        (slot) => slot.enabled && dueMinutes.has(slot.timeText),
      );
      if (!due) continue;

      try {
        const device = await this.devices.findById(deviceId);
        if (!device) continue;

        const snapshot = {
          soilMoisturePct: device.lastTelemetry?.soilMoisturePct,
          temperatureC: device.lastTelemetry?.temperatureC,
        };

        // US16 escenario 1: el horario solo se ejecuta si el reloj de
        // referencia es confiable. El ESP32 no tiene RTC: su unica prueba de
        // estar en hora es haber reportado telemetria hace poco. Sin lectura
        // fresca no se sabe si el dispositivo lleva horas desfasado.
        const lastReportAt = device.lastTelemetry?.recordedAt;
        const clockAgeMs = lastReportAt
          ? Date.now() - Date.parse(lastReportAt)
          : Number.POSITIVE_INFINITY;
        if (clockAgeMs > CLOCK_TRUST_WINDOW_MS) {
          await this.recordSkip(
            deviceId,
            'No se pudo confirmar la hora del dispositivo: no reporto ' +
              'lecturas recientes.',
            snapshot,
          );
          continue;
        }

        if (device.status !== 'online') {
          await this.recordSkip(
            deviceId,
            'El dispositivo estaba sin conexion a la hora programada.',
            snapshot,
          );
          continue;
        }
        if (!device.isActive) {
          await this.recordSkip(
            deviceId,
            'El dispositivo estaba en pausa.',
            snapshot,
          );
          continue;
        }

        const running = await this.events.findRunningByDeviceId(deviceId);
        if (running) {
          await this.recordSkip(
            deviceId,
            'Ya habia un riego en curso.',
            snapshot,
          );
          continue;
        }

        // US16: humedad suficiente -> no regar y dejar constancia del motivo.
        const minMoisture = settings['minMoisture'];
        const moisture = device.lastTelemetry?.soilMoisturePct;
        if (
          typeof minMoisture === 'number' &&
          typeof moisture === 'number' &&
          moisture > minMoisture
        ) {
          await this.recordSkip(
            deviceId,
            `La humedad (${moisture} %) ya superaba el minimo (${minMoisture} %).`,
            snapshot,
          );
          continue;
        }

        // US18: aplazar por lluvia prevista solo si la planta esta expuesta.
        if (this.weather && device.rainExposed) {
          const forecast = await this.weather
            .getForecastForDevice(device)
            .catch(() => undefined);
          const rainPausePct =
            typeof settings['rainPausePct'] === 'number'
              ? settings['rainPausePct']
              : undefined;
          const lastEvent = (
            await this.events.findByDeviceId(deviceId).catch(() => [])
          ).find((e) => e.status === 'completed');

          const decision = evaluateRainDeferral(
            { rainExposed: true, rainPausePct },
            forecast,
            { lastIrrigationAt: lastEvent?.endedAt },
          );
          if (decision.defer) {
            await this.recordSkip(deviceId, decision.reason, snapshot);
            continue;
          }
        }

        const command = await this.edgeGateway.queueOpenValve(deviceId);
        await this.devices.updateValveState(deviceId, 'open');

        const event: IrrigationEvent = {
          id: randomUUID(),
          deviceId,
          startedAt: new Date().toISOString(),
          litersConsumed: 0,
          triggerType: 'scheduled',
          status: 'running',
          wasSkipped: false,
          commandId: command.id,
          // Snapshot de las condiciones al iniciar (para el historial).
          soilMoisturePct: device.lastTelemetry?.soilMoisturePct,
          temperatureC: device.lastTelemetry?.temperatureC,
        };
        await this.events.save(event);
        console.log(
          `[Scheduler] Riego programado iniciado (${deviceId}, ${minutes.join(',')})`,
        );
      } catch (err) {
        console.error(
          `[Scheduler] Error iniciando riego programado (${deviceId}):`,
          err instanceof Error ? err.message : err,
        );
      }
    }
  }

  private async stopExpiredScheduledRuns(now: Date): Promise<void> {
    const running = await this.events.findAllRunning();
    const maxAgeMs = this.runMinutes * 60_000;

    for (const event of running) {
      if (event.triggerType !== 'scheduled') continue;
      if (now.getTime() - Date.parse(event.startedAt) < maxAgeMs) continue;

      try {
        await this.edgeGateway.queueCloseValve(event.deviceId);
        await this.devices.updateValveState(event.deviceId, 'closed');

        const device = await this.devices.findById(event.deviceId);
        const flowRate = device?.lastTelemetry?.flowRateLMin ?? 0;
        const endedAt = now.toISOString();
        const durationMin =
          Math.max(now.getTime() - Date.parse(event.startedAt), 0) / 1000 / 60;
        const liters = Number((durationMin * flowRate).toFixed(2));

        await this.events.completeRunningEvent(
          event.deviceId,
          endedAt,
          liters,
        );
        console.log(
          `[Scheduler] Riego programado completado (${event.deviceId}, ${liters} L)`,
        );
      } catch (err) {
        console.error(
          `[Scheduler] Error cerrando riego programado (${event.deviceId}):`,
          err instanceof Error ? err.message : err,
        );
      }
    }
  }

  /** HH:MM actual en la zona horaria configurada. */
  private currentMinute(now: Date): string {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: this.timezone,
      }).format(now);
    } catch {
      // Zona horaria invalida: usar la hora local del servidor.
      const hours = now.getHours().toString().padStart(2, '0');
      const minutes = now.getMinutes().toString().padStart(2, '0');
      return `${hours}:${minutes}`;
    }
  }

  private parseSchedules(value: unknown): ScheduleSlot[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (slot): slot is Record<string, unknown> =>
          typeof slot === 'object' && slot !== null,
      )
      .map((slot) => ({
        timeText: typeof slot['timeText'] === 'string' ? slot['timeText'] : '',
        enabled: slot['enabled'] === true,
      }))
      .filter((slot) => /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.timeText));
  }
}
