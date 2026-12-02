import { randomUUID } from 'node:crypto';

import { notFound } from '../../../shared/http/http-error.js';
import type { DeviceRepository } from '../../device-management/domain/repositories/device-repository.js';
import type {
  RecommendationAction,
  RecommendationDecision,
} from '../domain/recommendation-decision.js';
import type { RecommendationDecisionRepository } from '../domain/repositories/recommendation-decision-repository.js';
import type { StartIrrigationService } from './start-irrigation.service.js';

export type DecideRecommendationInput = {
  deviceId: string;
  accountId: string;
  action: RecommendationAction;
  recommendedLevel: string;
  recommendationReason?: string;
  note?: string;
};

export type DecideRecommendationResult = {
  decision: RecommendationDecision;
  /** true cuando aceptar la recomendacion ya inicio el riego. */
  irrigationStarted: boolean;
};

/**
 * Registra la decision del usuario sobre una recomendacion (US35).
 *
 * Aceptar no es solo un registro: si la recomendacion era regar, se inicia
 * el riego en el mismo paso. De otro modo el usuario tendria que aceptar y
 * ademas pulsar "regar", y la aceptacion no significaria nada.
 */
export class DecideRecommendationService {
  constructor(
    private readonly decisions: RecommendationDecisionRepository,
    private readonly devices: DeviceRepository,
    private readonly startIrrigation: StartIrrigationService,
  ) {}

  async execute(
    input: DecideRecommendationInput,
  ): Promise<DecideRecommendationResult> {
    const device = await this.devices.findById(input.deviceId);
    if (!device || device.accountId !== input.accountId) {
      throw notFound('Device not found');
    }

    const decision: RecommendationDecision = {
      id: randomUUID(),
      deviceId: input.deviceId,
      accountId: input.accountId,
      action: input.action,
      recommendedLevel: input.recommendedLevel,
      recommendationReason: input.recommendationReason,
      note: input.note,
      decidedAt: new Date().toISOString(),
    };
    await this.decisions.save(decision);

    // Solo el nivel que pide agua dispara riego al aceptar. Los niveles son
    // los de RecommendationLevel ('ok' | 'watch' | 'act'): aceptar un 'ok'
    // registra la decision pero no riega.
    const wantsWater = input.recommendedLevel === 'act';

    if (input.action !== 'accepted' || !wantsWater) {
      return { decision, irrigationStarted: false };
    }

    try {
      await this.startIrrigation.execute(input.deviceId, input.accountId);
      return { decision, irrigationStarted: true };
    } catch (err) {
      // La decision ya quedo registrada: si el riego no arranca (dispositivo
      // desconectado) se informa, pero no se pierde la aceptacion.
      console.warn(
        '[Recommendation] Aceptada pero el riego no inicio:',
        err instanceof Error ? err.message : err,
      );
      return { decision, irrigationStarted: false };
    }
  }
}
