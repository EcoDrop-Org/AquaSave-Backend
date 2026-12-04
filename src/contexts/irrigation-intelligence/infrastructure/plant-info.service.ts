import type { PlantSpecies } from '../../device-management/domain/plant-species.js';
import type { GeminiAdviceService } from './gemini-advice.service.js';

const FETCH_TIMEOUT_MS = 8_000;

/**
 * Hosts que no mandan cabecera CORS. Sus fotos se sirven por /api/photo,
 * porque Flutter web pinta en canvas y sin esa cabecera el navegador no las
 * muestra (en Android si se ven: ahi no hay politica de origen cruzado).
 */
const HOSTS_SIN_CORS = new Set(['static.inaturalist.org']);

/**
 * Ruta relativa a proposito: el backend no conoce su URL publica y asi no
 * hace falta configurar una. El cliente la resuelve contra su apiBaseUrl.
 */
export const proxiedPhotoUrl = (imageUrl: string): string => {
  try {
    if (!HOSTS_SIN_CORS.has(new URL(imageUrl).host)) return imageUrl;
    return `/api/photo?url=${encodeURIComponent(imageUrl)}`;
  } catch {
    return imageUrl;
  }
};
const USER_AGENT = 'AquaSave/1.0 (proyecto universitario UPC)';

export type PlantInfo = {
  description?: string;
  imageUrl?: string;
};

/** Candidato para elegir la planta por foto cuando no esta en el catalogo. */
export type PlantSuggestion = {
  /** Nombre comun en espanol si lo hay; si no, el cientifico. */
  commonName: string;
  scientificName: string;
  imageUrl: string;
};

/**
 * Ficha de la planta: descripcion de Wikipedia y foto de iNaturalist.
 *
 * Se usan dos fuentes porque cada una cubre lo que a la otra le falta:
 * Wikipedia describe bien pero muchos articulos de plantas no tienen imagen
 * destacada, y ademas responde 429 si se la consulta seguido. iNaturalist es
 * una base de biodiversidad y casi siempre tiene foto de la especie.
 *
 * Ninguna pide API key. Se consultan en paralelo y cada una se cachea por su
 * cuenta, asi un fallo de una no deja la ficha vacia.
 *
 * Como ultimo recurso la descripcion la redacta el LLM. La FOTO nunca: un
 * modelo de texto no puede dar una URL de imagen que exista de verdad, y las
 * que inventa dan 404.
 */
export class PlantInfoService {
  private readonly wiki = new Map<string, WikiSummary>();
  private readonly images = new Map<string, string | undefined>();
  private readonly aiDescriptions = new Map<string, string>();
  private readonly suggestions = new Map<string, PlantSuggestion[]>();

  constructor(private readonly gemini?: GeminiAdviceService) {}

  /** Siempre disponible: no necesita credenciales. */
  get enabled(): boolean {
    return true;
  }

  /**
   * @param species especie del catalogo.
   * @param userTerm nombre que escribio el usuario, para "Otra planta".
   */
  async getInfo(
    species: PlantSpecies,
    userTerm?: string,
  ): Promise<PlantInfo | undefined> {
    const scientific = species.scientificName?.trim() ?? '';
    const typed = userTerm?.trim() ?? '';
    // Sin nombre cientifico (caso "Otra planta") se busca lo que escribio.
    const term = scientific || typed;
    if (!term) return undefined;

    const [summary, photo] = await Promise.all([
      this.getWiki(term),
      this.getImage(term),
    ]);

    // iNaturalist suele tener mejor foto de la especie; la de Wikipedia
    // cubre lo que no es un taxon ("planta carnivora").
    const rawImageUrl = photo ?? summary.imageUrl;
    const imageUrl = rawImageUrl ? proxiedPhotoUrl(rawImageUrl) : undefined;

    // Sin descripcion de Wikipedia, la redacta el LLM.
    const description =
      summary.description ?? (await this.describeWithAi(term));

    if (!description && !imageUrl) return undefined;
    return { description, imageUrl };
  }

  /**
   * Candidatos con foto para lo que el usuario escribio.
   *
   * Solo devuelve los que TIENEN foto: la pantalla obliga a elegir una
   * imagen, asi que un candidato sin ella no serviria de nada.
   */
  async suggest(term: string): Promise<PlantSuggestion[]> {
    const query = term.trim();
    if (query.length < 2) return [];

    const key = query.toLowerCase();
    const cached = this.suggestions.get(key);
    if (cached) return cached;

    let found: PlantSuggestion[] = [];
    try {
      found = await this.fetchSuggestions(query);

      // Nunca se devuelve una lista vacia: la pantalla obliga a elegir una
      // foto, asi que sin opciones el usuario se queda sin poder continuar.
      // Pasa con nombres que iNaturalist no reconoce ("planta verde", un
      // nombre local o un error de tecleo). Se cae a las ultimas palabras
      // de lo escrito y, si tampoco, a plantas de interior comunes.
      if (found.length === 0) found = await this.fetchFallback(query);
    } catch (err) {
      console.warn(
        `[iNaturalist] sugerencias ${query}:`,
        err instanceof Error ? err.message : err,
      );
    }

    if (found.length > 0) this.suggestions.set(key, found);
    return found;
  }

  /**
   * Opciones cuando la busqueda exacta no devuelve nada.
   *
   * Primero con cada palabra por separado ("planta verde" -> "verde"), por
   * si el nombre llevaba palabras de mas. Si sigue vacio, un surtido de
   * plantas de maceta corrientes: no acertaran la especie, pero el usuario
   * puede elegir la que mas se parezca y seguir adelante.
   */
  private async fetchFallback(query: string): Promise<PlantSuggestion[]> {
    const words = query
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 4);

    for (const word of words) {
      const byWord = await this.fetchSuggestions(word);
      if (byWord.length > 0) return byWord;
    }

    const common = ['planta de interior', 'suculenta', 'helecho'];
    for (const term of common) {
      const generic = await this.fetchSuggestions(term);
      if (generic.length > 0) return generic;
    }
    return [];
  }

  private async fetchSuggestions(term: string): Promise<PlantSuggestion[]> {
    const url = new URL('https://api.inaturalist.org/v1/taxa');
    url.searchParams.set('q', term);
    url.searchParams.set('per_page', '20');
    // Pide los nombres comunes en espanol para no mostrar solo latin.
    url.searchParams.set('locale', 'es');

    const response = await fetch(url, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return [];

    const body = (await response.json()) as {
      results?: {
        name?: string;
        preferred_common_name?: string;
        rank?: string;
        iconic_taxon_name?: string;
        default_photo?: { medium_url?: string } | null;
      }[];
    };

    // iNaturalist devuelve primero la familia o el orden ("Lamiaceae"
    // antes que "Origanum vulgare"). El usuario busca SU planta, asi que
    // van delante las especies y al final los grupos amplios.
    const rankOrder = (rank?: string): number => {
      switch (rank) {
        case 'subspecies':
        case 'variety':
        case 'form':
        case 'species':
          return 0;
        case 'genus':
          return 1;
        default:
          return 2;
      }
    };
    const ranked = [...(body.results ?? [])].sort(
      (a, b) => rankOrder(a.rank) - rankOrder(b.rank),
    );

    const seen = new Set<string>();
    const out: PlantSuggestion[] = [];
    for (const taxon of ranked) {
      // Igual que en fetchPhoto: hay que filtrar Plantae aqui, porque el
      // parametro iconic_taxa de la API no filtra.
      if (taxon.iconic_taxon_name !== 'Plantae') continue;
      const imageUrl = taxon.default_photo?.medium_url;
      const scientificName = taxon.name?.trim() ?? '';
      if (!imageUrl || !scientificName) continue;
      if (seen.has(scientificName)) continue;
      seen.add(scientificName);

      out.push({
        commonName: taxon.preferred_common_name?.trim() || scientificName,
        scientificName,
        imageUrl: proxiedPhotoUrl(imageUrl),
      });
      if (out.length === 8) break;
    }
    return out;
  }

  // ── Descripcion: Wikipedia ────────────────────────────────────────────────

  /** Descripcion y, de paso, la imagen del articulo como respaldo. */
  private async getWiki(term: string): Promise<WikiSummary> {
    const key = term.toLowerCase();
    const cached = this.wiki.get(key);
    if (cached) return cached;

    let summary: WikiSummary = {};
    try {
      summary = await this.fetchSummary(term);
      // El titulo exacto puede no existir (nombre comun como "diente de
      // leon"): se busca el articulo y se reintenta.
      if (!summary.description && !summary.imageUrl) {
        const title = await this.searchTitle(term);
        if (title) summary = await this.fetchSummary(title);
      }
    } catch (err) {
      console.warn(
        `[Wikipedia] ${term}:`,
        err instanceof Error ? err.message : err,
      );
    }

    // Solo se cachea lo que sirvio: un 429 pasajero no debe dejar la planta
    // sin ficha de forma permanente.
    if (summary.description || summary.imageUrl) this.wiki.set(key, summary);
    return summary;
  }

  private async fetchSummary(title: string): Promise<WikiSummary> {
    const encoded = encodeURIComponent(title.replace(/\s+/g, '_'));
    const response = await fetch(
      `https://es.wikipedia.org/api/rest_v1/page/summary/${encoded}`,
      {
        headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      },
    );

    // 404: no existe con ese titulo. 429: Wikipedia nos esta limitando.
    if (!response.ok) return {};

    const body = (await response.json()) as {
      extract?: string;
      type?: string;
      thumbnail?: { source?: string };
      originalimage?: { source?: string };
    };
    if (body.type === 'disambiguation') return {};

    return {
      description: trimDescription(body.extract),
      imageUrl: body.thumbnail?.source ?? body.originalimage?.source,
    };
  }

  /** Busca el articulo por nombre comun ("diente de leon"). */
  private async searchTitle(term: string): Promise<string | undefined> {
    const url = new URL('https://es.wikipedia.org/w/api.php');
    url.searchParams.set('action', 'query');
    url.searchParams.set('format', 'json');
    url.searchParams.set('list', 'search');
    url.searchParams.set('srsearch', term);
    url.searchParams.set('srlimit', '1');

    const response = await fetch(url, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return undefined;

    const body = (await response.json()) as {
      query?: { search?: { title?: string }[] };
    };
    return body.query?.search?.[0]?.title;
  }

  // ── Foto: iNaturalist ─────────────────────────────────────────────────────

  private async getImage(term: string): Promise<string | undefined> {
    const key = term.toLowerCase();
    const cached = this.images.get(key);
    if (cached) return cached;

    let imageUrl: string | undefined;
    try {
      imageUrl = await this.fetchPhoto(term);
    } catch (err) {
      console.warn(
        `[iNaturalist] ${term}:`,
        err instanceof Error ? err.message : err,
      );
    }

    if (imageUrl) this.images.set(key, imageUrl);
    return imageUrl;
  }

  private async fetchPhoto(term: string): Promise<string | undefined> {
    const url = new URL('https://api.inaturalist.org/v1/taxa');
    url.searchParams.set('q', term);
    url.searchParams.set('per_page', '10');

    const response = await fetch(url, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return undefined;

    const body = (await response.json()) as {
      results?: {
        iconic_taxon_name?: string;
        default_photo?: { medium_url?: string } | null;
      }[];
    };

    // El filtro iconic_taxa de la API no funciona: sin filtrar aqui,
    // "carnivora" devuelve el orden de mamiferos antes que la planta.
    const plant = (body.results ?? []).find(
      (t) => t.iconic_taxon_name === 'Plantae' && t.default_photo?.medium_url,
    );
    return plant?.default_photo?.medium_url ?? undefined;
  }

  /** Descripcion generada por el LLM, cuando las fuentes no la traen. */
  private async describeWithAi(term: string): Promise<string | undefined> {
    if (!this.gemini?.enabled) return undefined;

    const key = term.toLowerCase();
    const cached = this.aiDescriptions.get(key);
    if (cached) return cached;

    try {
      const text = await this.gemini.generate(
        `Describe la planta "${term}" en dos frases: que es y de donde viene. ` +
          'Sin consejos de cuidado. En espanol, sin markdown. ' +
          'Responde SOLO con JSON: {"description":"..."}',
      );
      const parsed = JSON.parse(
        text
          .trim()
          .replace(/^```(?:json)?/i, '')
          .replace(/```$/, '')
          .trim(),
      ) as { description?: unknown };

      const description =
        typeof parsed.description === 'string'
          ? parsed.description.trim()
          : '';
      if (description.length < 15) return undefined;

      this.aiDescriptions.set(key, description);
      return description;
    } catch (err) {
      console.warn(
        `[PlantInfo] LLM no disponible (${term}):`,
        err instanceof Error ? err.message : err,
      );
      return undefined;
    }
  }
}

type WikiSummary = { description?: string; imageUrl?: string };

/** Recorta el extracto a las dos primeras frases. */
const trimDescription = (extract?: string): string | undefined => {
  const text = extract?.trim();
  if (!text) return undefined;

  const sentences = text.split(/(?<=\.)\s+/);
  const short = sentences.slice(0, 2).join(' ').trim();
  return short.length > 0 ? short : undefined;
};
