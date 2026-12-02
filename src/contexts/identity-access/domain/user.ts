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

export type PublicUser = Omit<User, 'passwordHash'>;

export const toPublicUser = (user: User): PublicUser => {
  const { passwordHash: _passwordHash, ...publicUser } = user;
  return publicUser;
};
