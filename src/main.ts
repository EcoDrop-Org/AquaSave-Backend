import { createApp } from './app.js';
import { buildServices } from './composition-root.js';
import { env } from './config/env.js';
import { createPgClient } from './shared/persistence/pg-client.js';
import { runMigrations } from './shared/persistence/run-migrations.js';

const sql = createPgClient(env.databaseUrl, env.nodeEnv);
const services = buildServices(env, sql);
const app = createApp(env, services);

// Escuchar ANTES de migrar. Si la base no responde (en Render las gratuitas
// se eliminan a los 30 dias), migrar primero dejaba el proceso colgado sin
// abrir nunca el puerto: el proxy aceptaba la conexion y la peticion se
// quedaba esperando para siempre, sin ningun error visible. Arrancando el
// servidor primero, /health responde y dice que la base es el problema.
app.listen(env.port, () => {
  console.log(`AquaSave API listening on http://localhost:${env.port}`);
});

// El scheduler necesita la base: solo arranca si las migraciones pasaron.
const startScheduler = () => {
  setInterval(() => {
    services.irrigationIntelligence.scheduledIrrigation
      .tick()
      .catch((err) => console.error('[Scheduler] tick fallo:', err));
  }, 20_000);
};

try {
  await runMigrations(sql);
  app.locals.dbReady = true;
  console.log('Database migrations applied');
  startScheduler();
} catch (err) {
  // No tumbar el proceso: sin base la API no sirve datos, pero /health tiene
  // que poder explicar por que. Un exit aqui solo provocaria un bucle de
  // reinicios silenciosos en el hosting.
  app.locals.dbError = err instanceof Error ? err.message : String(err);
  console.error('[Startup] Migraciones fallidas:', app.locals.dbError);
}
