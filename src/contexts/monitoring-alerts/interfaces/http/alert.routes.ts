import { Router } from 'express';

import type { AppServices } from '../../../../composition-root.js';
import { asyncHandler } from '../../../../shared/http/async-handler.js';
import {
  authMiddleware,
  requireAuth,
} from '../../../../shared/http/auth.middleware.js';
import { param } from '../../../../shared/http/params.js';
import { notFound } from '../../../../shared/http/http-error.js';

/** EP06: alertas de monitoreo (US20-US23, US29). */
export const createAlertRouter = (services: AppServices) => {
  const router = Router();

  router.use(authMiddleware(services));

  // US29: alertas recientes de la cuenta, con resumen para el dashboard.
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const limit = Number(req.query['limit'] ?? 50);
      const onlyOpen = req.query['open'] === 'true';

      const result = await services.monitoringAlerts.listAlerts.execute(
        accountId,
        { limit: Number.isFinite(limit) ? limit : 50, onlyOpen },
      );
      res.json(result);
    }),
  );

  router.get(
    '/devices/:deviceId',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');

      const device = await services.deviceManagement.repository.findById(deviceId);
      if (!device || device.accountId !== accountId) {
        throw notFound('Device not found');
      }

      const limit = Number(req.query['limit'] ?? 50);
      const alerts = await services.monitoringAlerts.repository.listByDevice(
        deviceId,
        Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 200) : 50,
      );
      res.json({ alerts });
    }),
  );

  router.post(
    '/:alertId/resolve',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const alertId = param(req.params, 'alertId');
      await services.monitoringAlerts.resolveAlert.execute(accountId, alertId);
      res.status(204).send();
    }),
  );

  return router;
};
