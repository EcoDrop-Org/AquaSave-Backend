import { join } from 'node:path';

import { JsonStore } from '../../../shared/persistence/json-store.js';
import type { PasswordReset } from '../domain/password-reset.js';
import type { PasswordResetRepository } from '../domain/repositories/password-reset-repository.js';

type ResetsFile = { resets: PasswordReset[] };

export class FilePasswordResetRepository implements PasswordResetRepository {
  private readonly store: JsonStore<ResetsFile>;

  constructor(dataDir: string) {
    this.store = new JsonStore<ResetsFile>(
      join(dataDir, 'password-resets.json'),
      { resets: [] },
    );
  }

  async save(reset: PasswordReset): Promise<PasswordReset> {
    const data = await this.store.read();
    data.resets.push(reset);
    await this.store.write(data);
    return reset;
  }

  async findByToken(token: string): Promise<PasswordReset | undefined> {
    const data = await this.store.read();
    return data.resets.find((r) => r.token === token);
  }

  async markUsed(token: string, usedAt: string): Promise<void> {
    const data = await this.store.read();
    const reset = data.resets.find((r) => r.token === token && !r.usedAt);
    if (!reset) return;
    reset.usedAt = usedAt;
    await this.store.write(data);
  }

  async invalidateForUser(userId: string, at: string): Promise<void> {
    const data = await this.store.read();
    let changed = false;
    for (const reset of data.resets) {
      if (reset.userId === userId && !reset.usedAt) {
        reset.usedAt = at;
        changed = true;
      }
    }
    if (changed) await this.store.write(data);
  }
}
