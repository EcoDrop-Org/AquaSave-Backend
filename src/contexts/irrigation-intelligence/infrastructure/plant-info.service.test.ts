import { afterEach, describe, expect, it, vi } from 'vitest';

import { PlantInfoService, proxiedPhotoUrl } from './plant-info.service.js';

/** Respuesta de la API de taxones con los campos que lee el servicio. */
const taxaResponse = (
  taxa: { name: string; rank?: string; common?: string }[],
) =>
  new Response(
    JSON.stringify({
      results: taxa.map((t) => ({
        name: t.name,
        rank: t.rank ?? 'species',
        preferred_common_name: t.common,
        iconic_taxon_name: 'Plantae',
        default_photo: { medium_url: `https://fotos.test/${t.name}.jpg` },
      })),
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

describe('PlantInfoService.suggest', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('devuelve los candidatos con foto del termino buscado', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        taxaResponse([
          { name: 'Origanum vulgare', common: 'Oregano' },
          { name: 'Mentha spicata', common: 'Hierbabuena' },
        ]),
      ),
    );

    const suggestions = await new PlantInfoService().suggest('oregano');

    expect(suggestions).toHaveLength(2);
    expect(suggestions[0]?.commonName).toBe('Oregano');
    expect(suggestions[0]?.scientificName).toBe('Origanum vulgare');
    expect(suggestions.every((s) => s.imageUrl.startsWith('https://'))).toBe(
      true,
    );
  });

  it('pone las especies antes que las familias', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        taxaResponse([
          { name: 'Lamiaceae', rank: 'family', common: 'Mentas y parientes' },
          { name: 'Origanum', rank: 'genus' },
          { name: 'Origanum vulgare', rank: 'species', common: 'Oregano' },
        ]),
      ),
    );

    const suggestions = await new PlantInfoService().suggest('oregano');

    // Quien busca su planta quiere la especie, no el grupo que la contiene.
    expect(suggestions[0]?.scientificName).toBe('Origanum vulgare');
    expect(suggestions.at(-1)?.scientificName).toBe('Lamiaceae');
  });

  it('descarta los candidatos sin foto', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              results: [
                {
                  name: 'Sin Foto',
                  rank: 'species',
                  iconic_taxon_name: 'Plantae',
                  default_photo: null,
                },
                {
                  name: 'Con Foto',
                  rank: 'species',
                  iconic_taxon_name: 'Plantae',
                  default_photo: { medium_url: 'https://fotos.test/ok.jpg' },
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );

    const suggestions = await new PlantInfoService().suggest('algo');

    // La pantalla obliga a elegir una foto: un candidato sin ella no sirve.
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]?.scientificName).toBe('Con Foto');
  });

  it('cae a otro termino cuando el nombre escrito no da resultados', async () => {
    // "planta verde" no existe como taxon, pero "verde" si devuelve algo.
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('planta+verde') || url.includes('planta%20verde')) {
        return taxaResponse([]);
      }
      return taxaResponse([{ name: 'Planta Generica', common: 'Generica' }]);
    });
    vi.stubGlobal('fetch', fetchMock);

    const suggestions = await new PlantInfoService().suggest('planta verde');

    // Nunca una lista vacia: sin opciones el usuario no podria continuar.
    expect(suggestions.length).toBeGreaterThan(0);
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
  });

  it('ofrece plantas comunes cuando nada coincide', async () => {
    // Un nombre inventado: ni el termino ni sus palabras dan resultados,
    // asi que el respaldo son plantas de maceta corrientes.
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      const isCommon =
        url.includes('interior') ||
        url.includes('suculenta') ||
        url.includes('helecho');
      return isCommon
        ? taxaResponse([{ name: 'Monstera deliciosa', common: 'Costilla' }])
        : taxaResponse([]);
    });
    vi.stubGlobal('fetch', fetchMock);

    const suggestions = await new PlantInfoService().suggest('zzzqwx');

    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0]?.commonName).toBe('Costilla');
  });

  it('no busca con menos de dos caracteres', async () => {
    const fetchMock = vi.fn(async () => taxaResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    expect(await new PlantInfoService().suggest('a')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('proxiedPhotoUrl', () => {
  it('reenvia por el proxy las fotos de hosts sin CORS', () => {
    const url = 'https://static.inaturalist.org/photos/1/medium.jpeg';

    // Sin esto la foto queda en blanco en la web: Flutter pinta en canvas
    // y el navegador exige la cabecera que ese host no manda.
    expect(proxiedPhotoUrl(url)).toBe(
      `/api/photo?url=${encodeURIComponent(url)}`,
    );
  });

  it('deja intactas las fotos que ya traen CORS', () => {
    const url =
      'https://inaturalist-open-data.s3.amazonaws.com/photos/1/medium.jpg';

    expect(proxiedPhotoUrl(url)).toBe(url);
  });

  it('no toca lo que no sea una URL valida', () => {
    expect(proxiedPhotoUrl('no-es-una-url')).toBe('no-es-una-url');
  });
});
