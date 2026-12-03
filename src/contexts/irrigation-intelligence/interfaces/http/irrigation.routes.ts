import { Router } from 'express';
import { z } from 'zod';

import type { AppServices } from '../../../../composition-root.js';
import { asyncHandler } from '../../../../shared/http/async-handler.js';
import {
  authMiddleware,
  requireAuth,
} from '../../../../shared/http/auth.middleware.js';
import { param } from '../../../../shared/http/params.js';
import { notFound } from '../../../../shared/http/http-error.js';
import { speciesById } from '../../../device-management/domain/plant-species.js';
import { compareWithBaseline } from '../../domain/consumption-baseline.js';
import {
  consumptionForEvent,
  consumptionForPeriod,
} from '../../domain/water-consumption.js';

// US35: el usuario acepta o descarta una recomendacion.
const decisionSchema = z.object({
  action: z.enum(['accepted', 'dismissed']),
  recommendedLevel: z.string().min(1).max(30),
  recommendationReason: z.string().max(500).optional(),
  note: z.string().max(300).optional(),
});

const chatSchema = z.object({
  message: z.string().min(1).max(500),
  deviceId: z.string().min(1).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().min(1).max(2000),
      }),
    )
    .max(20)
    .optional(),
});

export const createIrrigationRouter = (services: AppServices) => {
  const router = Router();

  router.use(authMiddleware(services));

  // Candidatos con foto para "Otra planta": el usuario escribe un nombre
  // y elige la imagen que corresponde a su planta. Solo vienen los que
  // tienen foto, porque la pantalla exige elegir una.
  router.get(
    '/plant-suggestions',
    asyncHandler(async (req, res) => {
      requireAuth(req);
      const term = String(req.query.q ?? '').trim().slice(0, 80);
      const suggestions =
        await services.irrigationIntelligence.plantInfo.suggest(term);
      res.json({ suggestions });
    }),
  );

  // Ficha (foto + descripcion) de varias especies de una vez: las tarjetas
  // de "Mis plantas" las necesitan sin pedir una recomendacion completa.
  router.get(
    '/species-info',
    asyncHandler(async (req, res) => {
      requireAuth(req);
      const raw = String(req.query.ids ?? '').trim();
      const ids = raw
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
        .slice(0, 40);

      const entries = await Promise.all(
        ids.map(async (id) => {
          const species = speciesById(id);
          const info = await services.irrigationIntelligence.plantInfo.getInfo(
            species,
          );
          return [
            id,
            {
              speciesName: species.commonName,
              soilMinPct: species.soilMinPct,
              soilMaxPct: species.soilMaxPct,
              sunlight: species.sunlight,
              description: info?.description,
              imageUrl: info?.imageUrl,
            },
          ] as const;
        }),
      );

      res.json({ species: Object.fromEntries(entries) });
    }),
  );

  // Sugerencias con foto para el nombre que escribe el usuario.
  router.get(
    '/plant-suggestions',
    asyncHandler(async (req, res) => {
      requireAuth(req);
      const term = String(req.query.q ?? '').trim().slice(0, 80);
      const suggestions =
        await services.irrigationIntelligence.plantSuggestions.suggest(term);
      res.json({ suggestions });
    }),
  );

  // Ficha de las plantas de la cuenta, resuelta por dispositivo.
  //
  // No basta con species-info: las plantas creadas como "Otra planta"
  // comparten el id 'otra' y su nombre real esta en cropType, asi que la foto
  // solo se puede resolver dispositivo a dispositivo.
  router.get(
    '/plants-info',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const devices =
        await services.deviceManagement.repository.findByAccountId(accountId);

      const entries = await Promise.all(
        devices.slice(0, 40).map(async (device) => {
          const species = speciesById(device.speciesId);
          const info = await services.irrigationIntelligence.plantInfo.getInfo(
            species,
            device.cropType,
          );
          return [
            device.id,
            {
              speciesName: species.commonName,
              soilMinPct: species.soilMinPct,
              soilMaxPct: species.soilMaxPct,
              sunlight: species.sunlight,
              description: info?.description,
              imageUrl: info?.imageUrl,
            },
          ] as const;
        }),
      );

      res.json({ plants: Object.fromEntries(entries) });
    }),
  );

  // Dato curioso de la planta, para la ficha. Rota en cada visita.
  router.get(
    '/devices/:deviceId/fact',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');
      const device =
        await services.deviceManagement.repository.findById(deviceId);
      if (!device || device.accountId !== accountId) {
        throw notFound('Device not found');
      }

      const fact = await services.irrigationIntelligence.plantFact.getFact(
        device.speciesId,
        device.cropType,
      );
      res.json({ fact });
    }),
  );

  // Plantas disponibles para preguntar en el chat.
  router.get(
    '/chat/plants',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const plants =
        await services.irrigationIntelligence.plantChat.listPlants(accountId);
      res.json({ plants });
    }),
  );

  // Chat sobre las plantas del usuario.
  router.post(
    '/chat',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const input = chatSchema.parse(req.body);
      const reply = await services.irrigationIntelligence.plantChat.reply({
        accountId,
        ...input,
      });
      res.json({ reply });
    }),
  );

  // Recomendacion de la planta: riego (sensores + clima), cuidados de la
  // especie (sirven sin dispositivo) y ficha informativa.
  router.get(
    '/devices/:deviceId/recommendation',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');
      const recommendation =
        await services.irrigationIntelligence.getRecommendation.execute(
          deviceId,
          accountId,
        );
      res.json({ recommendation });
    }),
  );

  router.get(
    '/devices/:deviceId/state',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');
      const state =
        await services.irrigationIntelligence.getIrrigationState.execute(
          deviceId,
          accountId,
        );
      res.json({ state });
    }),
  );

  router.post(
    '/devices/:deviceId/start',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');
      const event =
        await services.irrigationIntelligence.startIrrigation.execute(
          deviceId,
          accountId,
        );
      res.status(202).json({ event });
    }),
  );

  router.post(
    '/devices/:deviceId/stop',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');
      const event =
        await services.irrigationIntelligence.stopIrrigation.execute(
          deviceId,
          accountId,
        );
      res.status(202).json({ event });
    }),
  );

  router.get(
    '/devices/:deviceId/events',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');
      const events =
        await services.irrigationIntelligence.listIrrigationEvents.execute(
          deviceId,
          accountId,
        );
      // US11: cada evento dice como se obtuvo su volumen, para no presentar
      // una estimacion como una medicion.
      res.json({
        events: events.map((event) => ({
          ...event,
          consumption: consumptionForEvent(event),
        })),
      });
    }),
  );

  // US35: registrar la decision del usuario. Aceptar un nivel que pide agua
  // inicia el riego en el mismo paso.
  router.post(
    '/devices/:deviceId/recommendation/decision',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');
      const body = decisionSchema.parse(req.body);

      const result =
        await services.irrigationIntelligence.decideRecommendation.execute({
          deviceId,
          accountId,
          ...body,
        });
      res.status(201).json(result);
    }),
  );

  router.get(
    '/devices/:deviceId/recommendation/decisions',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');

      const device = await services.deviceManagement.repository.findById(deviceId);
      if (!device || device.accountId !== accountId) {
        throw notFound('Device not found');
      }

      const decisions =
        await services.irrigationIntelligence.decisionRepository.listByDevice(
          deviceId,
          50,
        );
      res.json({ decisions });
    }),
  );

  // US23: ciclos omitidos agrupados por motivo, separados de los ejecutados.
  router.get(
    '/devices/:deviceId/skipped',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');
      const events =
        await services.irrigationIntelligence.listIrrigationEvents.execute(
          deviceId,
          accountId,
        );

      const skipped = events.filter((event) => event.wasSkipped);
      const byReason = new Map<string, number>();
      for (const event of skipped) {
        const reason = event.skipReason ?? 'Sin motivo registrado';
        byReason.set(reason, (byReason.get(reason) ?? 0) + 1);
      }

      res.json({
        skipped,
        executed: events.filter((event) => !event.wasSkipped).length,
        groups: [...byReason.entries()]
          .map(([reason, count]) => ({ reason, count }))
          .sort((a, b) => b.count - a.count),
      });
    }),
  );

  // US25 + US26: consumo del periodo y comparacion con la linea base.
  router.get(
    '/devices/:deviceId/consumption',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = param(req.params, 'deviceId');
      const rawDays = Number(req.query['days'] ?? 7);
      const days = Number.isFinite(rawDays)
        ? Math.min(Math.max(Math.trunc(rawDays), 1), 365)
        : 7;

      const events =
        await services.irrigationIntelligence.listIrrigationEvents.execute(
          deviceId,
          accountId,
        );

      const periodEnd = new Date();
      const periodStart = new Date(
        periodEnd.getTime() - days * 24 * 60 * 60 * 1000,
      );
      const inPeriod = events.filter((event) => {
        const at = Date.parse(event.startedAt);
        return at >= periodStart.getTime() && at < periodEnd.getTime();
      });

      res.json({
        periodDays: days,
        consumption: consumptionForPeriod(inPeriod),
        baseline: compareWithBaseline(events, periodStart, periodEnd),
      });
    }),
  );

  // GET /api/irrigation/analytics?deviceId=<id>
  // Returns aggregated KPIs and daily/cumulative data for the last 30 days.
  router.get(
    '/analytics',
    asyncHandler(async (req, res) => {
      const { accountId } = requireAuth(req);
      const deviceId = typeof req.query['deviceId'] === 'string' ? req.query['deviceId'] : undefined;

      // Verify device ownership if deviceId provided
      if (deviceId) {
        const device = await services.deviceManagement.repository.findById(deviceId);
        if (!device || device.accountId !== accountId) throw notFound('Device not found');
      }

      // Fetch all user devices (always needed for cropBreakdown)
      const allDevices = await services.deviceManagement.repository.findByAccountId(accountId);

      // Verify ownership if filtering by deviceId
      if (deviceId) {
        const target = allDevices.find(d => d.id === deviceId);
        if (!target) throw notFound('Device not found');
      }

      // Build a map deviceId → cropType for breakdown
      const cropByDevice: Record<string, string> = {};
      for (const d of allDevices) {
        cropByDevice[d.id] = d.cropType ?? 'Otro';
      }

      // Fetch events
      const devicesToFetch = deviceId ? [{ id: deviceId }] : allDevices;
      const allEventArrays = await Promise.all(
        devicesToFetch.map(d => services.irrigationIntelligence.eventRepository.findByDeviceId(d.id))
      );
      const events = allEventArrays.flat();

      const now = new Date();
      const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const recent = events.filter(e => new Date(e.startedAt) >= cutoff && e.status === 'completed');

      // KPIs
      const totalLiters = recent.reduce((sum, e) => sum + e.litersConsumed, 0);
      const totalEvents = recent.length;
      const avgDailyLiters = totalEvents > 0 ? totalLiters / 30 : 0;
      const totalDurationSec = recent.reduce((sum, e) => {
        if (!e.endedAt) return sum;
        return sum + (new Date(e.endedAt).getTime() - new Date(e.startedAt).getTime()) / 1000;
      }, 0);
      const avgDurationMin = totalEvents > 0 ? totalDurationSec / 60 / totalEvents : 0;

      // Daily buckets (last 30 days)
      const dailyMap: Record<string, number> = {};
      for (let i = 29; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
        const key = `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}`;
        dailyMap[key] = 0;
      }
      for (const e of recent) {
        const d = new Date(e.startedAt);
        const key = `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}`;
        if (key in dailyMap) dailyMap[key] = (dailyMap[key] ?? 0) + e.litersConsumed;
      }
      const dailyLabels = Object.keys(dailyMap);
      const dailyValues = Object.values(dailyMap);

      // Cumulative
      const cumulative: number[] = [];
      let running = 0;
      for (const v of dailyValues) { running += v; cumulative.push(parseFloat(running.toFixed(2))); }

      // Crop breakdown — group total liters by cropType
      const cropMap: Record<string, number> = {};
      for (const e of recent) {
        const crop = cropByDevice[e.deviceId] ?? 'Otro';
        cropMap[crop] = (cropMap[crop] ?? 0) + e.litersConsumed;
      }
      const cropBreakdown = Object.entries(cropMap)
        .map(([crop, liters]) => ({ crop, liters: parseFloat(liters.toFixed(1)) }))
        .sort((a, b) => b.liters - a.liters);

      res.json({
        kpis: {
          totalLiters: parseFloat(totalLiters.toFixed(1)),
          avgDailyLiters: parseFloat(avgDailyLiters.toFixed(1)),
          totalEvents,
          avgDurationMin: parseFloat(avgDurationMin.toFixed(1)),
        },
        daily: { labels: dailyLabels, values: dailyValues },
        cumulative,
        cropBreakdown,
      });
    }),
  );

  return router;
};
