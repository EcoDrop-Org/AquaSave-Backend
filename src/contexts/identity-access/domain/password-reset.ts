export type PasswordReset = {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
};

/** Una hora es suficiente para restablecer y corto si el token se filtra. */
export const RESET_TTL_MS = 60 * 60 * 1000;

export type ResetValidity = 'valid' | 'expired' | 'used';

export const checkReset = (
  reset: PasswordReset | undefined,
  now = Date.now(),
): ResetValidity | 'unknown' => {
  if (!reset) return 'unknown';
  if (reset.usedAt) return 'used';
  if (Date.parse(reset.expiresAt) < now) return 'expired';
  return 'valid';
};
