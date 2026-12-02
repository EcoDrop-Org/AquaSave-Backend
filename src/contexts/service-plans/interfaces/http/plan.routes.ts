import { Router } from 'express';
import { z } from 'zod';

import type { AppServices } from '../../../../composition-root.js';
import { asyncHandler } from '../../../../shared/http/async-handler.js';
import {
  authMiddleware,
  requireAuth,
} from '../../../../shared/http/auth.middleware.js';

const subscribeSchema = z.object({
  planId: z.string().min(2).max(30),
});

/** EP11: planes de servicio y suscripciones (US40, US41). */
export const createPlanRouter = (services: AppServices) => {
  const router = Router();

  // US40: el catalogo es publico. Comparar planes no exige tener cuenta, y
  // asi la landing (otro equipo) puede consumirlo sin autenticar.
  router.get('/', (_req, res) => {
    res.json({ plans: services.servicePlans.manageSubscription.listPlans() });
  });

  router.use(authMiddleware(services));

  router.get(
    '/subscription',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      res.json(await services.servicePlans.manageSubscription.get(accountId));
    }),
  );

  router.post(
    '/subscription',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const { planId } = subscribeSchema.parse(req.body);
      res.json(
        await services.servicePlans.manageSubscription.subscribe(
          accountId,
          planId,
        ),
      );
    }),
  );

  router.delete(
    '/subscription',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      res.json(
        await services.servicePlans.manageSubscription.cancel(accountId),
      );
    }),
  );

  return router;
};
