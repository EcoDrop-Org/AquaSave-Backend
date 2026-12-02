import { join } from 'node:path';

import { JsonStore } from '../../../shared/persistence/json-store.js';
import type { Subscription } from '../domain/subscription.js';
import type { SubscriptionRepository } from '../domain/repositories/subscription-repository.js';

type SubscriptionsFile = { subscriptions: Subscription[] };

export class FileSubscriptionRepository implements SubscriptionRepository {
  private readonly store: JsonStore<SubscriptionsFile>;

  constructor(dataDir: string) {
    this.store = new JsonStore<SubscriptionsFile>(
      join(dataDir, 'subscriptions.json'),
      { subscriptions: [] },
    );
  }

  async findByAccount(accountId: string): Promise<Subscription | undefined> {
    const data = await this.store.read();
    return data.subscriptions.find((s) => s.accountId === accountId);
  }

  async upsert(subscription: Subscription): Promise<Subscription> {
    const data = await this.store.read();
    const index = data.subscriptions.findIndex(
      (s) => s.accountId === subscription.accountId,
    );
    if (index >= 0) data.subscriptions[index] = subscription;
    else data.subscriptions.push(subscription);
    await this.store.write(data);
    return subscription;
  }
}
