import postgres from 'postgres';

export type PgClient = postgres.Sql;

export const createPgClient = (connectionString: string, nodeEnv: string): PgClient => {
  return postgres(connectionString, {
    max: 5,
    idle_timeout: 30,
    connect_timeout: 15,
    // Sin esto la libreria reintenta la conexion indefinidamente y el
    // arranque nunca termina ni falla: preferimos un error claro.
    max_lifetime: 60 * 30,
    ssl: connectionString.includes('render.com') ? 'require' : undefined,
  });
};
