import type { RecommendationDecision } from '../recommendation-decision.js';

export interface RecommendationDecisionRepository {
  save(decision: RecommendationDecision): Promise<RecommendationDecision>;
  /** Ultima decision del dispositivo, para saber si sigue descartada. */
  findLatest(deviceId: string): Promise<RecommendationDecision | undefined>;
  listByDevice(deviceId: string, limit: number): Promise<RecommendationDecision[]>;
}
