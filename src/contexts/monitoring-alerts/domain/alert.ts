/**
 * Alerta de monitoreo (EP06).
 *
 * Se genera a partir de una lectura valida que cruza un umbral configurado.
 * Vive en su propio contexto porque su ciclo de vida no es el del
 * dispositivo ni el del riego: una alerta se abre, se mantiene abierta
 * mientras la condicion persiste y se cierra cuando se normaliza.
 */
export type AlertType =
  | 'low-moisture'
  | 'high-moisture'
  | 'hot-temperature'
  | 'cold-temperature'
  | 'sensor-error'
  | 'skipped-irrigation';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export type Alert = {
  id: string;
  deviceId: string;
  accountId: string;
  type: AlertType;
  severity: AlertSeverity;
  /** Mensaje listo para mostrar al usuario. */
  message: string;
  /** Orientacion de revision (US20 pide "una orientacion de revision"). */
  guidance?: string;
  /** Valor que disparo la alerta, para poder mostrarlo en el historial. */
  triggeredValue?: number;
  /** Umbral con el que se comparo. */
  thresholdValue?: number;
  createdAt: string;
  /** Mientras sea undefined la alerta sigue abierta. */
  resolvedAt?: string;
  /** Ultima vez que se notifico, para el control de repeticion. */
  lastNotifiedAt?: string;
};

/**
 * US20 escenario 2: una alerta abierta no se repite durante dos horas salvo
 * que empeore. Se define aqui, en el dominio, porque es una regla de negocio
 * y no un detalle de la capa de datos.
 */
export const REPEAT_SILENCE_MS = 2 * 60 * 60 * 1000;

/** Una alerta agravada si sube de severidad respecto a la abierta. */
const SEVERITY_ORDER: Record<AlertSeverity, number> = {
  info: 0,
  warning: 1,
  critical: 2,
};

export const shouldNotifyAgain = (
  open: Alert,
  nextSeverity: AlertSeverity,
  now = Date.now(),
): boolean => {
  const worsened =
    SEVERITY_ORDER[nextSeverity] > SEVERITY_ORDER[open.severity];
  if (worsened) return true;

  const last = Date.parse(open.lastNotifiedAt ?? open.createdAt);
  return now - last >= REPEAT_SILENCE_MS;
};
