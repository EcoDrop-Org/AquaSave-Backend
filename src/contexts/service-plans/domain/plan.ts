/**
 * Planes de servicio (EP11, US40).
 *
 * El catalogo es fijo en codigo a proposito: son tres planes de un trabajo
 * universitario, no un catalogo que se edite en produccion. Esta en el
 * dominio para que el precio y las prestaciones sean una sola verdad.
 */
export type PlanId = 'gratuito' | 'cuidado' | 'huerto';

export type ServicePlan = {
  id: PlanId;
  name: string;
  /** Precio mensual en soles. 0 = gratuito. */
  pricePen: number;
  /** Vigencia de un ciclo de facturacion, en dias. */
  validityDays: number;
  /** Maximo de plantas; undefined = sin limite. */
  maxPlants?: number;
  features: string[];
};

export const SERVICE_PLANS: ServicePlan[] = [
  {
    id: 'gratuito',
    name: 'Gratuito',
    pricePen: 0,
    validityDays: 0,
    maxPlants: 2,
    features: [
      'Hasta 2 plantas',
      'Monitoreo de humedad y temperatura',
      'Riego manual y automatico',
      'Alertas basicas',
      'Historial de 7 dias',
    ],
  },
  {
    id: 'cuidado',
    name: 'Cuidado',
    pricePen: 12,
    validityDays: 30,
    maxPlants: 8,
    features: [
      'Hasta 8 plantas',
      'Todo lo del plan Gratuito',
      'Recomendaciones con IA y datos curiosos',
      'Aplazamiento de riego por pronostico de lluvia',
      'Historial de 90 dias y comparacion de consumo',
    ],
  },
  {
    id: 'huerto',
    name: 'Huerto',
    pricePen: 25,
    validityDays: 30,
    features: [
      'Plantas ilimitadas',
      'Todo lo del plan Cuidado',
      'Asistente de plantas sin limite de consultas',
      'Historial completo',
      'Soporte prioritario del kit',
    ],
  },
];

export const planById = (id: string): ServicePlan | undefined =>
  SERVICE_PLANS.find((plan) => plan.id === id);

export const FREE_PLAN_ID: PlanId = 'gratuito';
