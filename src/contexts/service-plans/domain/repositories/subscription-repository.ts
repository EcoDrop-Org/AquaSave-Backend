import type { Subscription } from '../subscription.js';

export interface SubscriptionRepository {
  findByAccount(accountId: string): Promise<Subscription | undefined>;
  /** Alta o reemplazo: hay una suscripcion por cuenta. */
  upsert(subscription: Subscription): Promise<Subscription>;
}
