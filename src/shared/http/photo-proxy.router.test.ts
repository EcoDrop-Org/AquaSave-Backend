import { get } from 'node:http';

import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createPhotoProxyRouter } from './photo-proxy.router.js';

/** Monta el router en un servidor de prueba. */
const start = async () => {
  const app = express();
  app.use('/api/photo', createPhotoProxyRouter());
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve(null))),
  };
};

/**
 * Peticion con el cliente http de Node, no con fetch: los tests sustituyen
 * fetch para controlar la respuesta del host remoto.
 */
const ask = (base: string, url?: string) =>
  new Promise<{ status: number; cors?: string; type?: string }>((resolve) => {
    const path =
      url === undefined
        ? '/api/photo'
        : `/api/photo?url=${encodeURIComponent(url)}`;
    get(`${base}${path}`, (res) => {
      res.resume();
      resolve({
        status: res.statusCode ?? 0,
        cors: res.headers['access-control-allow-origin'] as string | undefined,
        type: res.headers['content-type'],
      });
    });
  });

describe('photo proxy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sirve la imagen con la cabecera CORS que falta en el origen', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(Buffer.from([0xff, 0xd8, 0xff]), {
            status: 200,
            headers: { 'content-type': 'image/jpeg' },
          }),
      ),
    );
    const { base, close } = await start();

    const res = await ask(
      base,
      'https://static.inaturalist.org/photos/1/medium.jpeg',
    );

    expect(res.status).toBe(200);
    expect(res.type).toBe('image/jpeg');
    // Sin esta cabecera la foto queda en blanco en Flutter web.
    expect(res.cors).toBe('*');
    await close();
  });

  it('rechaza hosts fuera de la lista sin llegar a pedirlos', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    const { base, close } = await start();

    const res = await ask(base, 'https://evil.test/x.jpg');

    expect(res.status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
    await close();
  });

  it('rechaza lo que no sea https', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    const { base, close } = await start();

    // El endpoint de metadatos de la nube es el riesgo de un proxy abierto:
    // entrega credenciales a quien lo alcance desde dentro.
    const meta = await ask(base, 'http://169.254.169.254/latest/meta-data/');
    const file = await ask(base, 'file:///etc/passwd');

    expect([meta.status, file.status]).toEqual([403, 403]);
    expect(upstream).not.toHaveBeenCalled();
    await close();
  });

  it('no reenvia respuestas que no sean imagenes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('<html>no soy una foto</html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          }),
      ),
    );
    const { base, close } = await start();

    const res = await ask(
      base,
      'https://static.inaturalist.org/photos/1/medium.jpeg',
    );

    expect(res.status).toBe(502);
    await close();
  });

  it('pide la url cuando falta', async () => {
    const { base, close } = await start();

    expect((await ask(base)).status).toBe(400);
    await close();
  });
});
