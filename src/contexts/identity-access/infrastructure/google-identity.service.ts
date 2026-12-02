const TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const FETCH_TIMEOUT_MS = 8_000;

export type GoogleIdentity = {
  /** Identificador estable del usuario en Google. */
  subject: string;
  email: string;
  emailVerified: boolean;
  fullName?: string;
  pictureUrl?: string;
};

type TokenInfo = {
  sub?: string;
  aud?: string;
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  picture?: string;
  exp?: string;
};

/**
 * Verifica el id_token que devuelve Google en el cliente (US03).
 *
 * Se usa el endpoint tokeninfo en lugar de una libreria: no agrega
 * dependencias, es gratuito y Google valida la firma por nosotros. La
 * contrapartida es una llamada de red por inicio de sesion, aceptable para
 * la frecuencia de un login.
 */
export class GoogleIdentityService {
  constructor(private readonly clientId?: string) {}

  get enabled(): boolean {
    return Boolean(this.clientId);
  }

  async verify(idToken: string): Promise<GoogleIdentity | undefined> {
    if (!this.clientId) return undefined;

    try {
      const url = new URL(TOKENINFO_URL);
      url.searchParams.set('id_token', idToken);

      const response = await fetch(url, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) return undefined;

      const info = (await response.json()) as TokenInfo;

      // El token debe haber sido emitido PARA esta app: sin esta
      // comprobacion, un id_token de cualquier otra aplicacion serviria
      // para entrar.
      if (!info.aud || info.aud !== this.clientId) {
        console.warn('[Google] id_token emitido para otra aplicacion.');
        return undefined;
      }
      if (!info.sub || !info.email) return undefined;

      const verified =
        info.email_verified === true || info.email_verified === 'true';

      return {
        subject: info.sub,
        email: info.email.toLowerCase(),
        emailVerified: verified,
        fullName: info.name,
        pictureUrl: info.picture,
      };
    } catch (err) {
      console.warn(
        '[Google] Verificacion fallida:',
        err instanceof Error ? err.message : err,
      );
      return undefined;
    }
  }
}
