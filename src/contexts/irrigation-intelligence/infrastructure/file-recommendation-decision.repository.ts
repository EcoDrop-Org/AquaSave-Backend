import { join } from 'node:path';

import { JsonStore } from '../../../shared/persistence/json-store.js';
import type { RecommendationDecision } from '../domain/recommendation-decision.js';
import type { RecommendationDecisionRepository } from '../domain/repositories/recommendation-decision-repository.js';

type DecisionsFile = { decisions: RecommendationDecision[] };

export class FileRecommendationDecisionRepository
  implements RecommendationDecisionRepository
{
  private readonly store: JsonStore<DecisionsFile>;

  constructor(dataDir: string) {
    this.store = new JsonStore<DecisionsFile>(
      join(dataDir, 'recommendation-decisions.json'),
      { decisions: [] },
    );
  }

  async save(decision: RecommendationDecision): Promise<RecommendationDecision> {
    const data = await this.store.read();
    data.decisions.push(decision);
    await this.store.write(data);
    return decision;
  }

  async findLatest(deviceId: string): Promise<RecommendationDecision | undefined> {
    return (await this.listByDevice(deviceId, 1))[0];
  }

  async listByDevice(
    deviceId: string,
    limit: number,
  ): Promise<RecommendationDecision[]> {
    const data = await this.store.read();
    return data.decisions
      .filter((d) => d.deviceId === deviceId)
      .sort((a, b) => Date.parse(b.decidedAt) - Date.parse(a.decidedAt))
      .slice(0, limit);
  }
}
