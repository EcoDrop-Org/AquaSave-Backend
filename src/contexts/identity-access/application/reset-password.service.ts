import { badRequest } from '../../../shared/http/http-error.js';
import { checkReset } from '../domain/password-reset.js';
import type { PasswordResetRepository } from '../domain/repositories/password-reset-repository.js';
import type { UserRepository } from '../domain/repositories/user-repository.js';
import type { PasswordHasher } from '../domain/services/password-hasher.js';

/**
 * Consume un token y cambia la contrasena (US04).
 *
 * Al terminar el token queda invalidado, de modo que el mismo enlace no
 * sirve dos veces.
 */
export class ResetPasswordService {
  constructor(
    private readonly users: UserRepository,
    private readonly resets: PasswordResetRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  async execute(token: string, newPassword: string): Promise<void> {
    const reset = await this.resets.findByToken(token.trim());
    const validity = checkReset(reset);

    if (validity !== 'valid' || !reset) {
      // Un mensaje unico para desconocido/vencido/usado: distinguirlos
      // revelaria si un token existio.
      throw badRequest(
        'El enlace no es valido o ya vencio. Solicita uno nuevo.',
      );
    }

    const user = await this.users.findById(reset.userId);
    if (!user) {
      throw badRequest('El enlace no es valido o ya vencio. Solicita uno nuevo.');
    }

    const hash = await this.hasher.hash(newPassword);
    await this.users.updatePassword(user.id, hash);
    await this.resets.markUsed(token.trim(), new Date().toISOString());
  }
}
