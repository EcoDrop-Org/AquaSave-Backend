export type SensorReading = {
  deviceId: string;
  soilMoisturePct: number;
  temperatureC: number;
  /** Humedad relativa del aire (DHT11/DHT22), opcional. */
  humidityPct?: number;
  /**
   * false = el sensor de suelo leyo fuera del rango fisico plausible
   * (desconectado o roto). El firmware deja de regar en automatico, asi que
   * la app debe poder avisar al usuario en lugar de mostrar 0 % como real.
   */
  soilSensorOk?: boolean;
  /** Estado de la bomba reportado por el dispositivo. */
  pumpOn?: boolean;
  flowRateLMin?: number;
  batteryPct?: number;
  recordedAt: string;
};

export const normalizeReading = (reading: SensorReading): SensorReading => {
  return {
    ...reading,
    soilMoisturePct: clamp(reading.soilMoisturePct, 0, 100),
    humidityPct:
      reading.humidityPct === undefined
        ? undefined
        : clamp(reading.humidityPct, 0, 100),
    batteryPct:
      reading.batteryPct === undefined
        ? undefined
        : Math.round(clamp(reading.batteryPct, 0, 100)),
  };
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);
