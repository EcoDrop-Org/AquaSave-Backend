import { randomUUID } from 'node:crypto';

import { badRequest, unauthorized } from '../../../shared/http/http-error.js';
import type { SessionRepository } from '../domain/repositories/session-repository.js';
import type { UserRepository } from '../domain/repositories/user-repository.js';
import type { JwtService } from '../domain/services/jwt-service.js';
import { toPublicUser, type PublicUser, type User } from '../domain/user.js';
import type { GoogleIdentityService } from '../infrastructure/google-identity.service.js';

export type LoginWithGoogleResult = {
  user: PublicUser;
  token: string;
  expiresAt: string;
  /** true cuando este inicio de sesion creo la cuenta. */
  created: boolean;
};

/**
 * Inicio de sesion con Google (US03).
 *
 * Regla critica del criterio de aceptacion: NO se vinculan cuentas
 * "unicamente por coincidencia de correo". Si ya existe una cuenta local con
 * ese correo pero sin googleSubject, se rechaza en lugar de apropiarse de
 * ella: cualquiera que creara una cuenta de Google con ese correo entraria.
 * Esas cuentas se vinculan desde el perfil, ya autenticadas.
 */
export class LoginWithGoogleService {
  constructor(
    private readonly users: UserRepository,
    private readonly google: GoogleIdentityService,
    private readonly jwtService: JwtService,
    private readonly sessions: SessionRepository,
  ) {}

  async execute(idToken: string): Promise<LoginWithGoogleResult> {
    if (!this.google.enabled) {
      throw badRequest('El inicio de sesion con Google no esta configurado.');
    }

    const identity = await this.google.verify(idToken);
    if (!identity) {
      throw unauthorized('No se pudo verificar la identidad de Google.');
    }
    // Un correo sin verificar no prueba nada sobre quien lo usa.
    if (!identity.emailVerified) {
      throw unauthorized('La cuenta de Google no tiene el correo verificado.');
    }

    const bySubject = await this.users.findByGoogleSubject(identity.subject);
    let user: User | undefined = bySubject;
    let created = false;

    if (!user) {
      const byEmail = await this.users.findByEmail(identity.email);
      if (byEmail) {
        // Existe una cuenta con ese correo que no es esta identidad.
        throw badRequest(
          'Ya existe una cuenta con ese correo. Inicia sesion con tu ' +
            'contrasena y vincula Google desde tu perfil.',
        );
      }

      user = await this.users.save({
        id: randomUUID(),
        email: identity.email,
        // Cuenta sin contrasena: solo entra por Google hasta que defina una.
        passwordHash: '',
        googleSubject: identity.subject,
        profile: {
          fullName: identity.fullName?.trim() || identity.email.split('@')[0]!,
          // Por defecto el perfil guiado; se cambia en la configuracion.
          profileType: 'principiante',
          cropTypes: [],
        },
        avatarUrl: identity.pictureUrl,
        isActive: true,
        createdAt: new Date().toISOString(),
      });
      created = true;
    }

    if (!user.isActive) {
      throw unauthorized('La cuenta esta desactivada.');
    }

    const updated = await this.users.updateLastLogin(
      user.id,
      new Date().toISOString(),
    );
    const { token, expiresAt } = this.jwtService.sign(user.id);

    await this.sessions.save({
      id: randomUUID(),
      token,
      userId: user.id,
      createdAt: new Date().toISOString(),
      expiresAt,
    });

    return { user: toPublicUser(updated), token, expiresAt, created };
  }
}
