import { Router } from 'express';

import { asyncHandler } from './async-handler.js';

const FETCH_TIMEOUT_MS = 10_000;
const USER_AGENT = 'AquaSave/1.0 (proyecto universitario UPC)';

/**
 * Hosts cuyas fotos se pueden servir por aqui.
 *
 * Lista cerrada a proposito: un proxy que acepte cualquier URL se puede
 * usar para alcanzar servicios internos o para repartir contenido ajeno
 * desde nuestro dominio.
 */
const ALLOWED_HOSTS = new Set([
  'static.inaturalist.org',
  'inaturalist-open-data.s3.amazonaws.com',
  'upload.wikimedia.org',
]);

/** Un dia: las fotos de una especie no cambian. */
const CACHE_SECONDS = 86_400;

/**
 * Sirve fotos de especies a traves del backend (US07).
 *
 * Flutter web pinta las imagenes en un canvas, y para eso el navegador
 * exige la cabecera CORS del servidor de origen. static.inaturalist.org no
 * la manda, asi que cerca de una de cada cinco fotos quedaba en blanco en
 * la web aunque la URL fuera correcta; en Android se veian bien, porque ahi
 * no hay politica de origen cruzado.
 *
 * Reescribir el host no sirve: las fotos de static no estan en el bucket
 * abierto (responde 404). Hay que reenviarlas nosotros.
 */
export const createPhotoProxyRouter = (): Router => {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const raw = String(req.query.url ?? '').trim();
      if (!raw) {
        res.status(400).json({ error: 'BadRequest', message: 'Falta url.' });
        return;
      }

      let target: URL;
      try {
        target = new URL(raw);
      } catch {
        res.status(400).json({ error: 'BadRequest', message: 'URL invalida.' });
        return;
      }

      if (target.protocol !== 'https:' || !ALLOWED_HOSTS.has(target.host)) {
        res.status(403).json({
          error: 'Forbidden',
          message: 'Host no permitido.',
        });
        return;
      }

      const upstream = await fetch(target, {
        headers: { 'user-agent': USER_AGENT, accept: 'image/*' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      const contentType = upstream.headers.get('content-type') ?? '';
      // Solo imagenes: si la respuesta es HTML o JSON, algo no cuadra y no
      // se reenvia.
      if (!upstream.ok || !contentType.startsWith('image/')) {
        res.status(502).json({
          error: 'BadGateway',
          message: 'No se pudo obtener la imagen.',
        });
        return;
      }

      res.setHeader('content-type', contentType);
      res.setHeader('cache-control', `public, max-age=${CACHE_SECONDS}`);
      // La cabecera que falta en el origen y que el navegador exige.
      res.setHeader('access-control-allow-origin', '*');

      const body = Buffer.from(await upstream.arrayBuffer());
      res.end(body);
    }),
  );

  return router;
};
