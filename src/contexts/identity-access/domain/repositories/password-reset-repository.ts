import type { PasswordReset } from '../password-reset.js';

export interface PasswordResetRepository {
  save(reset: PasswordReset): Promise<PasswordReset>;
  findByToken(token: string): Promise<PasswordReset | undefined>;
  markUsed(token: string, usedAt: string): Promise<void>;
  /** Invalida los pendientes del usuario al emitir uno nuevo. */
  invalidateForUser(userId: string, at: string): Promise<void>;
}
