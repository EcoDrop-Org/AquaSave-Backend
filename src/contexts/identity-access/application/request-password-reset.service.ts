import { randomBytes, randomUUID } from 'node:crypto';

import type { PasswordResetRepository } from '../domain/repositories/password-reset-repository.js';
import type { UserRepository } from '../domain/repositories/user-repository.js';
import { RESET_TTL_MS } from '../domain/password-reset.js';

export type RequestPasswordResetResult = {
  /** Mensaje identico exista o no el correo (US04). */
  message: string;
  /**
   * El token solo viaja en la respuesta porque el proyecto no tiene servicio
   * de correo (presupuesto cero). En produccion real esto se enviaria por
   * email y NUNCA se devolveria aqui.
   */
  token?: string;
  expiresAt?: string;
};

const SAME_MESSAGE =
  'Si el correo esta registrado, se genero un enlace para restablecer la ' +
  'contrasena. El enlace vence en una hora.';

/**
 * Emite un token de restablecimiento (US04).
 *
 * El criterio de aceptacion pide que la solicitud inicial muestre el MISMO
 * mensaje exista o no el correo: responder distinto permitiria descubrir que
 * cuentas existen probando correos.
 */
export class RequestPasswordResetService {
  constructor(
    private readonly users: UserRepository,
    private readonly resets: PasswordResetRepository,
  ) {}

  async execute(email: string): Promise<RequestPasswordResetResult> {
    const user = await this.users.findByEmail(email.trim().toLowerCase());
    if (!user) return { message: SAME_MESSAGE };

    const now = new Date();
    // Un token nuevo invalida los anteriores: si el usuario pidio varios,
    // solo el ultimo deberia servir.
    await this.resets.invalidateForUser(user.id, now.toISOString());

    const token = `${randomUUID()}${randomBytes(16).toString('hex')}`;
    const expiresAt = new Date(now.getTime() + RESET_TTL_MS).toISOString();

    await this.resets.save({
      token,
      userId: user.id,
      createdAt: now.toISOString(),
      expiresAt,
    });

    return { message: SAME_MESSAGE, token, expiresAt };
  }
}
