import type { PgClient } from './pg-client.js';

export const runMigrations = async (sql: PgClient): Promise<void> => {
  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name     TEXT NOT NULL,
      profile_type  TEXT NOT NULL DEFAULT 'principiante',
      space_type    TEXT,
      crop_types    TEXT[] NOT NULL DEFAULT '{}',
      location_city TEXT,
      is_active     BOOLEAN NOT NULL DEFAULT true,
      created_at    TIMESTAMPTZ NOT NULL,
      last_login_at TIMESTAMPTZ
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS sessions (
      id         TEXT PRIMARY KEY,
      token      TEXT NOT NULL UNIQUE,
      user_id    TEXT NOT NULL REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ
    )
  `;

  await sql`CREATE INDEX IF NOT EXISTS sessions_token_idx ON sessions (token)`;

  await sql`
    CREATE TABLE IF NOT EXISTS devices (
      id                 TEXT PRIMARY KEY,
      account_id         TEXT NOT NULL,
      name               TEXT NOT NULL,
      location_label     TEXT NOT NULL,
      location_latitude  DOUBLE PRECISION,
      location_longitude DOUBLE PRECISION,
      status             TEXT NOT NULL DEFAULT 'offline',
      firmware_version   TEXT,
      is_active          BOOLEAN NOT NULL DEFAULT true,
      plant_count        INTEGER NOT NULL DEFAULT 1,
      crop_type          TEXT,
      valve_state        TEXT NOT NULL DEFAULT 'closed',
      last_telemetry     JSONB,
      created_at         TIMESTAMPTZ NOT NULL,
      updated_at         TIMESTAMPTZ NOT NULL
    )
  `;

  await sql`CREATE INDEX IF NOT EXISTS devices_account_id_idx ON devices (account_id)`;

  await sql`
    CREATE TABLE IF NOT EXISTS irrigation_events (
      id              TEXT PRIMARY KEY,
      device_id       TEXT NOT NULL,
      started_at      TIMESTAMPTZ NOT NULL,
      ended_at        TIMESTAMPTZ,
      liters_consumed DOUBLE PRECISION NOT NULL DEFAULT 0,
      trigger_type    TEXT NOT NULL,
      status          TEXT NOT NULL,
      was_skipped     BOOLEAN NOT NULL DEFAULT false,
      skip_reason     TEXT,
      command_id      TEXT
    )
  `;

  await sql`CREATE INDEX IF NOT EXISTS irrigation_events_device_id_idx ON irrigation_events (device_id)`;

  await sql`
    CREATE TABLE IF NOT EXISTS edge_commands (
      id              TEXT PRIMARY KEY,
      device_id       TEXT NOT NULL,
      type            TEXT NOT NULL,
      status          TEXT NOT NULL DEFAULT 'pending',
      issued_at       TIMESTAMPTZ NOT NULL,
      acknowledged_at TIMESTAMPTZ
    )
  `;

  await sql`CREATE INDEX IF NOT EXISTS edge_commands_device_id_status_idx ON edge_commands (device_id, status)`;

  await sql`
    CREATE TABLE IF NOT EXISTS device_settings (
      device_id  TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
      settings   JSONB NOT NULL DEFAULT '{}',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS avatar_url TEXT
  `;

  await sql`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS phone TEXT
  `;

  // Snapshot de condiciones al iniciar el riego (historial de la app).
  await sql`
    ALTER TABLE irrigation_events
      ADD COLUMN IF NOT EXISTS soil_moisture_pct DOUBLE PRECISION
  `;

  await sql`
    ALTER TABLE irrigation_events
      ADD COLUMN IF NOT EXISTS temperature_c DOUBLE PRECISION
  `;

  // ── Segmentos objetivo: de geograficos a nivel de experiencia ─────────────
  //
  // El informe (seccion 1.3) define los segmentos por experiencia cuidando
  // plantas: principiante y experto. La tabla se creo con la segmentacion
  // anterior (geografica), asi que las cuentas existentes se mapean al
  // segmento equivalente. Es idempotente: tras la primera corrida no hay
  // filas que actualizar.
  await sql`
    UPDATE users SET profile_type = 'principiante'
      WHERE profile_type = 'horticultor-urbano'
  `;

  await sql`
    UPDATE users SET profile_type = 'experto'
      WHERE profile_type = 'micro-agricultor-periurbano'
  `;

  await sql`
    ALTER TABLE users
      ALTER COLUMN profile_type SET DEFAULT 'principiante'
  `;

  // Una planta por dispositivo de riego: la especie reemplaza a plant_count.
  // plant_count se deja con default para no romper filas existentes.
  await sql`
    ALTER TABLE devices
      ADD COLUMN IF NOT EXISTS species_id TEXT
  `;

  await sql`
    ALTER TABLE devices
      ALTER COLUMN plant_count SET DEFAULT 1
  `;

  // EP06: alertas de monitoreo (US20-US23, US29).
  await sql`
    CREATE TABLE IF NOT EXISTS alerts (
      id               TEXT PRIMARY KEY,
      device_id        TEXT NOT NULL,
      account_id       TEXT NOT NULL,
      type             TEXT NOT NULL,
      severity         TEXT NOT NULL,
      message          TEXT NOT NULL,
      guidance         TEXT,
      triggered_value  DOUBLE PRECISION,
      threshold_value  DOUBLE PRECISION,
      created_at       TIMESTAMPTZ NOT NULL,
      resolved_at      TIMESTAMPTZ,
      last_notified_at TIMESTAMPTZ
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS alerts_account_idx
      ON alerts (account_id, created_at DESC)
  `;

  // Buscar la alerta abierta de un tipo es la consulta mas frecuente: ocurre
  // en cada lectura de telemetria (cada 5 s por dispositivo).
  await sql`
    CREATE INDEX IF NOT EXISTS alerts_open_idx
      ON alerts (device_id, type) WHERE resolved_at IS NULL
  `;

  // EP11: planes de servicio y suscripciones (US40, US41).
  await sql`
    CREATE TABLE IF NOT EXISTS subscriptions (
      account_id   TEXT PRIMARY KEY,
      plan_id      TEXT NOT NULL,
      status       TEXT NOT NULL,
      started_at   TIMESTAMPTZ NOT NULL,
      renews_at    TIMESTAMPTZ,
      cancelled_at TIMESTAMPTZ
    )
  `;

  // US04: tokens de restablecimiento de contrasena.
  await sql`
    CREATE TABLE IF NOT EXISTS password_resets (
      token      TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at    TIMESTAMPTZ
    )
  `;

  // US03: identidad federada (Google). Se guarda el subject del proveedor,
  // no el correo: vincular por correo permitiria apropiarse de una cuenta.
  await sql`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS google_subject TEXT
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS users_google_subject_idx
      ON users (google_subject) WHERE google_subject IS NOT NULL
  `;

  // US08: la contrasena es opcional en cuentas creadas con Google.
  await sql`
    ALTER TABLE users
      ALTER COLUMN password_hash DROP NOT NULL
  `;

  // US19: exposicion a lluvia por planta, para el aplazamiento climatico.
  await sql`
    ALTER TABLE devices
      ADD COLUMN IF NOT EXISTS rain_exposed BOOLEAN NOT NULL DEFAULT false
  `;

  // US35: decisiones del usuario sobre las recomendaciones de la IA.
  await sql`
    CREATE TABLE IF NOT EXISTS recommendation_decisions (
      id                    TEXT PRIMARY KEY,
      device_id             TEXT NOT NULL,
      account_id            TEXT NOT NULL,
      action                TEXT NOT NULL,
      recommended_level     TEXT NOT NULL,
      recommendation_reason TEXT,
      note                  TEXT,
      decided_at            TIMESTAMPTZ NOT NULL
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS recommendation_decisions_device_idx
      ON recommendation_decisions (device_id, decided_at DESC)
  `;
};
