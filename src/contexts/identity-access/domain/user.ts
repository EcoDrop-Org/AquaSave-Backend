import type { ProfileType } from './profile-type.js';

export type UserProfile = {
  fullName: string;
  profileType: ProfileType;
  spaceType?: string;
  cropTypes: string[];
  locationCity?: string;
};

export type User = {
  id: string;
  email: string;
  /** Vacio en cuentas creadas con Google que aun no definen contrasena. */
  passwordHash: string;
  /**
   * Identificador del usuario en Google (US03). Se vincula por este valor y
   * nunca por coincidencia de correo, que seria suplantable.
   */
  googleSubject?: string;
  profile: UserProfile;
  avatarUrl?: string;
  phone?: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string;
};

export type PublicUser = Omit<User, 'passwordHash'> & {
  /**
   * Si la cuenta tiene contrasena propia. Las creadas con Google no la
   * tienen, y sin este dato la app no puede saberlo: el hash nunca sale
   * del backend. Se usa para no ofrecer "cambiar contrasena" a quien no
   * tiene una que cambiar.
   */
  hasPassword: boolean;
};

export const toPublicUser = (user: User): PublicUser => {
  const { passwordHash, ...publicUser } = user;
  return { ...publicUser, hasPassword: passwordHash.length > 0 };
};
