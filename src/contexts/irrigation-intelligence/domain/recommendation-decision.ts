export type RecommendationAction = 'accepted' | 'dismissed';

/**
 * Decision del usuario sobre una recomendacion (US35).
 *
 * Se guarda aunque la recomendacion se descarte: saber que el usuario dijo
 * "no" es justamente lo que permite no volver a insistir con lo mismo y
 * explicar despues por que no se rego.
 */
export type RecommendationDecision = {
  id: string;
  deviceId: string;
  accountId: string;
  action: RecommendationAction;
  /** El nivel recomendado en ese momento (urgent / soon / hold...). */
  recommendedLevel: string;
  /** Motivo que mostraba la recomendacion, para el historial. */
  recommendationReason?: string;
  /** Nota opcional del usuario al descartar. */
  note?: string;
  decidedAt: string;
};

/**
 * Tras descartar una recomendacion no se vuelve a sugerir lo mismo durante
 * este tiempo: insistir cada vez que se abre la pantalla es molesto y hace
 * que el usuario deje de leer los avisos.
 */
export const DISMISSAL_SILENCE_MS = 6 * 60 * 60 * 1000;

export const isDismissalActive = (
  decision: RecommendationDecision | undefined,
  level: string,
  now = Date.now(),
): boolean => {
  if (!decision || decision.action !== 'dismissed') return false;
  if (decision.recommendedLevel !== level) return false;
  return now - Date.parse(decision.decidedAt) < DISMISSAL_SILENCE_MS;
};
