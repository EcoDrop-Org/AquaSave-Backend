import type { PgClient } from '../../../shared/persistence/pg-client.js';
import type {
  RecommendationAction,
  RecommendationDecision,
} from '../domain/recommendation-decision.js';
import type { RecommendationDecisionRepository } from '../domain/repositories/recommendation-decision-repository.js';

type DecisionRow = {
  id: string;
  device_id: string;
  account_id: string;
  action: string;
  recommended_level: string;
  recommendation_reason: string | null;
  note: string | null;
  decided_at: Date;
};

const rowToDecision = (row: DecisionRow): RecommendationDecision => ({
  id: row.id,
  deviceId: row.device_id,
  accountId: row.account_id,
  action: row.action as RecommendationAction,
  recommendedLevel: row.recommended_level,
  recommendationReason: row.recommendation_reason ?? undefined,
  note: row.note ?? undefined,
  decidedAt: row.decided_at.toISOString(),
});

export class PgRecommendationDecisionRepository
  implements RecommendationDecisionRepository
{
  constructor(private readonly sql: PgClient) {}

  async save(decision: RecommendationDecision): Promise<RecommendationDecision> {
    await this.sql`
      INSERT INTO recommendation_decisions (
        id, device_id, account_id, action, recommended_level,
        recommendation_reason, note, decided_at
      ) VALUES (
        ${decision.id}, ${decision.deviceId}, ${decision.accountId},
        ${decision.action}, ${decision.recommendedLevel},
        ${decision.recommendationReason ?? null}, ${decision.note ?? null},
        ${decision.decidedAt}
      )
    `;
    return decision;
  }

  async findLatest(deviceId: string): Promise<RecommendationDecision | undefined> {
    const rows = await this.sql<DecisionRow[]>`
      SELECT * FROM recommendation_decisions
      WHERE device_id = ${deviceId}
      ORDER BY decided_at DESC
      LIMIT 1
    `;
    const row = rows[0];
    return row ? rowToDecision(row) : undefined;
  }

  async listByDevice(
    deviceId: string,
    limit: number,
  ): Promise<RecommendationDecision[]> {
    const rows = await this.sql<DecisionRow[]>`
      SELECT * FROM recommendation_decisions
      WHERE device_id = ${deviceId}
      ORDER BY decided_at DESC
      LIMIT ${limit}
    `;
    return rows.map(rowToDecision);
  }
}
