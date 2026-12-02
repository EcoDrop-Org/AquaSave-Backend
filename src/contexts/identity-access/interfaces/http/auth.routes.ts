import { Router } from 'express';
import { z } from 'zod';

import type { AppServices } from '../../../../composition-root.js';
import { asyncHandler } from '../../../../shared/http/async-handler.js';
import { toPublicUser } from '../../domain/user.js';
import {
  authMiddleware,
  extractBearerToken,
  requireAuth,
} from '../../../../shared/http/auth.middleware.js';

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  // Los dos primeros son los segmentos actuales (informe 1.3). Los dos
  // ultimos son la segmentacion anterior: se siguen aceptando para no romper
  // apps ya instaladas, y normalizeProfileType los convierte.
  profileType: z
    .enum([
      'principiante',
      'experto',
      'horticultor-urbano',
      'micro-agricultor-periurbano',
    ])
    .optional(),
  spaceType: z.string().min(2).optional(),
  cropTypes: z.array(z.string().min(2)).optional(),
  locationCity: z.string().min(2).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const updateProfileSchema = z.object({
  fullName: z.string().min(2).optional(),
  locationCity: z.string().min(2).optional(),
  avatarUrl: z.string().optional(),
  phone: z.string().optional(),
  // Quien entra con Google no elige perfil al registrarse: se le asigna
  // 'principiante' y lo corrige aqui.
  profileType: z.enum(['principiante', 'experto']).optional(),
});

// US03: el cliente obtiene el id_token con el SDK de Google y lo manda aqui.
const googleLoginSchema = z.object({
  idToken: z.string().min(20),
});

// US04
const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z.object({
  token: z.string().min(20),
  newPassword: z.string().min(8),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

export const createAuthRouter = (services: AppServices) => {
  const router = Router();

  // US03: inicio de sesion con Google.
  router.post(
    '/google',
    asyncHandler(async (req, res) => {
      const { idToken } = googleLoginSchema.parse(req.body);
      const result =
        await services.identityAccess.loginWithGoogle.execute(idToken);
      res.status(result.created ? 201 : 200).json(result);
    }),
  );

  // La app usa esto para mostrar u ocultar el boton de Google.
  router.get('/providers', (_req, res) => {
    res.json({ google: services.identityAccess.googleEnabled });
  });

  // US04: solicitar el restablecimiento. Responde lo mismo exista o no el
  // correo, para no revelar que cuentas estan registradas.
  router.post(
    '/forgot-password',
    asyncHandler(async (req, res) => {
      const { email } = forgotPasswordSchema.parse(req.body);
      const result =
        await services.identityAccess.requestPasswordReset.execute(email);
      res.json(result);
    }),
  );

  router.post(
    '/reset-password',
    asyncHandler(async (req, res) => {
      const { token, newPassword } = resetPasswordSchema.parse(req.body);
      await services.identityAccess.resetPassword.execute(token, newPassword);
      res.json({ message: 'Contrasena actualizada. Inicia sesion de nuevo.' });
    }),
  );

  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const input = registerSchema.parse(req.body);
      const result = await services.identityAccess.registerUser.execute(input);
      res.status(201).json(result);
    }),
  );

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const input = loginSchema.parse(req.body);
      const result = await services.identityAccess.loginUser.execute(input);
      res.json(result);
    }),
  );

  router.post(
    '/logout',
    asyncHandler(async (req, res) => {
      const token = extractBearerToken(req.header('authorization'));
      await services.identityAccess.logoutUser.execute(token);
      res.status(204).send();
    }),
  );

  router.get(
    '/me',
    authMiddleware(services),
    asyncHandler(async (req, res) => {
      const auth = requireAuth(req);
      res.json({ user: auth.user });
    }),
  );

  router.patch(
    '/me',
    authMiddleware(services),
    asyncHandler(async (req, res) => {
      const auth = requireAuth(req);
      const input = updateProfileSchema.parse(req.body);
      const updated = await services.identityAccess.userRepository.updateProfile(
        auth.user.id,
        input,
      );
      // toPublicUser y no un destructuring a mano: asi la respuesta del
      // PATCH trae los mismos campos que /me, hasPassword incluido.
      res.json({ user: toPublicUser(updated) });
    }),
  );

  router.post(
    '/change-password',
    authMiddleware(services),
    asyncHandler(async (req, res) => {
      const auth = requireAuth(req);
      const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);

      const user = await services.identityAccess.userRepository.findById(auth.user.id);
      if (!user) {
        res.status(404).json({ message: 'Usuario no encontrado' });
        return;
      }

      const valid = await services.identityAccess.passwordHasher.verify(
        currentPassword,
        user.passwordHash,
      );
      if (!valid) {
        res.status(401).json({ message: 'La contraseña actual es incorrecta' });
        return;
      }

      const newHash = await services.identityAccess.passwordHasher.hash(newPassword);
      await services.identityAccess.userRepository.updatePassword(auth.user.id, newHash);

      res.status(204).send();
    }),
  );

  return router;
};
