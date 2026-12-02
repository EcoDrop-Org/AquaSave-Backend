import type { PgClient } from '../../../shared/persistence/pg-client.js';
import type { PlanId } from '../domain/plan.js';
import type {
  Subscription,
  SubscriptionStatus,
} from '../domain/subscription.js';
import type { SubscriptionRepository } from '../domain/repositories/subscription-repository.js';

type SubscriptionRow = {
  account_id: string;
  plan_id: string;
  status: string;
  started_at: Date;
  renews_at: Date | null;
  cancelled_at: Date | null;
};

const rowToSubscription = (row: SubscriptionRow): Subscription => ({
  accountId: row.account_id,
  planId: row.plan_id as PlanId,
  status: row.status as SubscriptionStatus,
  startedAt: row.started_at.toISOString(),
  renewsAt: row.renews_at?.toISOString(),
  cancelledAt: row.cancelled_at?.toISOString(),
});

export class PgSubscriptionRepository implements SubscriptionRepository {
  constructor(private readonly sql: PgClient) {}

  async findByAccount(accountId: string): Promise<Subscription | undefined> {
    const rows = await this.sql<SubscriptionRow[]>`
      SELECT * FROM subscriptions WHERE account_id = ${accountId}
    `;
    const row = rows[0];
    return row ? rowToSubscription(row) : undefined;
  }

  async upsert(subscription: Subscription): Promise<Subscription> {
    await this.sql`
      INSERT INTO subscriptions (
        account_id, plan_id, status, started_at, renews_at, cancelled_at
      ) VALUES (
        ${subscription.accountId}, ${subscription.planId},
        ${subscription.status}, ${subscription.startedAt},
        ${subscription.renewsAt ?? null}, ${subscription.cancelledAt ?? null}
      )
      ON CONFLICT (account_id) DO UPDATE SET
        plan_id      = EXCLUDED.plan_id,
        status       = EXCLUDED.status,
        started_at   = EXCLUDED.started_at,
        renews_at    = EXCLUDED.renews_at,
        cancelled_at = EXCLUDED.cancelled_at
    `;
    return subscription;
  }
}
