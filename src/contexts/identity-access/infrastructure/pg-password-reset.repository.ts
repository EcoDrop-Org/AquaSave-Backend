import type { PgClient } from '../../../shared/persistence/pg-client.js';
import type { PasswordReset } from '../domain/password-reset.js';
import type { PasswordResetRepository } from '../domain/repositories/password-reset-repository.js';

type ResetRow = {
  token: string;
  user_id: string;
  created_at: Date;
  expires_at: Date;
  used_at: Date | null;
};

const rowToReset = (row: ResetRow): PasswordReset => ({
  token: row.token,
  userId: row.user_id,
  createdAt: row.created_at.toISOString(),
  expiresAt: row.expires_at.toISOString(),
  usedAt: row.used_at?.toISOString(),
});

export class PgPasswordResetRepository implements PasswordResetRepository {
  constructor(private readonly sql: PgClient) {}

  async save(reset: PasswordReset): Promise<PasswordReset> {
    await this.sql`
      INSERT INTO password_resets (token, user_id, created_at, expires_at, used_at)
      VALUES (${reset.token}, ${reset.userId}, ${reset.createdAt},
              ${reset.expiresAt}, ${reset.usedAt ?? null})
    `;
    return reset;
  }

  async findByToken(token: string): Promise<PasswordReset | undefined> {
    const rows = await this.sql<ResetRow[]>`
      SELECT * FROM password_resets WHERE token = ${token} LIMIT 1
    `;
    const row = rows[0];
    return row ? rowToReset(row) : undefined;
  }

  async markUsed(token: string, usedAt: string): Promise<void> {
    await this.sql`
      UPDATE password_resets SET used_at = ${usedAt}
      WHERE token = ${token} AND used_at IS NULL
    `;
  }

  async invalidateForUser(userId: string, at: string): Promise<void> {
    await this.sql`
      UPDATE password_resets SET used_at = ${at}
      WHERE user_id = ${userId} AND used_at IS NULL
    `;
  }
}
