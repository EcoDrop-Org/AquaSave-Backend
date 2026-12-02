import type { User } from '../user.js';

export interface UserRepository {
  findById(userId: string): Promise<User | undefined>;
  findByEmail(email: string): Promise<User | undefined>;
  findByGoogleSubject(subject: string): Promise<User | undefined>;
  save(user: User): Promise<User>;
  updateLastLogin(userId: string, loggedAt: string): Promise<User>;
  updateProfile(userId: string, fields: { fullName?: string; locationCity?: string; avatarUrl?: string; phone?: string; profileType?: string }): Promise<User>;
  updatePassword(userId: string, newHash: string): Promise<void>;
}
