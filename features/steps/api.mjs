import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { After, Before, Given, Then, When } from '@cucumber/cucumber';
import { createApp } from '../../dist/app.js';
import { buildServices } from '../../dist/composition-root.js';

const send = globalThis.fetch;
const edgeKey = 'local-cucumber-edge';
const testPassword = 'local-cucumber-password';

Before(async function () {
  this.dataDir = await mkdtemp(join(tmpdir(), 'aquasave-bdd-'));
  const env = {
    port: 0, nodeEnv: 'test', allowedOrigins: ['*'], dataDir: this.dataDir,
    databaseUrl: '', jwtSecret: 'local-cucumber-session', edgeApiKey: edgeKey,
    weatherProvider: 'open-meteo', scheduleTimezone: 'America/Lima', scheduledRunMinutes: 5,
  };
  // Reproduce la indisponibilidad de proveedores. El cliente de pruebas conserva
  // el fetch original y se conecta exclusivamente al servidor local de este caso.
  globalThis.fetch = async () => { throw new Error('Proveedor externo sin conexión'); };
  this.server = createApp(env, buildServices(env)).listen(0, '127.0.0.1');
  await once(this.server, 'listening');
  this.base = 'http://127.0.0.1:' + this.server.address().port;
  this.email = 'ana@aquasave.test';
});

After(async function () {
  globalThis.fetch = send;
  try {
    if (this.server?.listening) {
      await new Promise((resolve, reject) => this.server.close(error => error ? reject(error) : resolve()));
    }
  } finally {
    if (this.dataDir) await rm(this.dataDir, { recursive: true, force: true });
  }
});

async function request(world, method, path, body, edge = false) {
  const headers = { 'content-type': 'application/json' };
  if (edge) headers['x-edge-api-key'] = edgeKey;
  else if (world.token) headers.authorization = 'Bearer ' + world.token;
  return send(world.base + path, { method, headers, body: JSON.stringify(body) });
}

async function json(response, status = 200) {
  assert.equal(response.status, status);
  return response.json();
}

function register(world, profileType) {
  return request(world, 'POST', '/api/auth/register', {
    email: world.email, password: testPassword, fullName: 'Ana Torres', profileType,
  });
}

function edgePath(world, route) { return '/api/edge/devices/' + world.deviceId + route; }
function irrigationPath(world, route) { return '/api/irrigation/devices/' + world.deviceId + route; }

async function pending(world) {
  return (await json(await request(world, 'GET', edgePath(world, '/commands/pending'), undefined, true))).commands;
}

Given('que registro una cuenta con perfil {string}', async function (profile) {
  this.token = (await json(await register(this, profile), 201)).token;
});

When('inicio sesión con mi correo y contraseña', async function () {
  this.token = (await json(await request(this, 'POST', '/api/auth/login', {
    email: this.email, password: testPassword,
  }))).token;
});

Then('mi perfil autenticado es {string}', async function (profile) {
  const { user } = await json(await request(this, 'GET', '/api/auth/me'));
  assert.equal(user.email, this.email);
  assert.equal(user.profile.profileType, profile);
});

When('intento registrar el mismo correo nuevamente', async function () {
  this.response = await register(this, 'experto');
});

Then('la API responde con estado {int}', function (status) {
  assert.equal(this.response.status, status);
});

Given('que tengo una planta de albahaca en mi cuenta', async function () {
  this.token = (await json(await register(this, 'principiante'), 201)).token;
  const { device } = await json(await request(this, 'POST', '/api/devices', {
    name: 'Mi albahaca', speciesId: 'albahaca', location: { label: 'Lima' },
  }), 201);
  this.deviceId = device.id;
  assert.ok(this.deviceId);
});

When('ingreso con otra cuenta del mismo perfil', async function () {
  this.email = 'luz@aquasave.test';
  this.token = (await json(await register(this, 'principiante'), 201)).token;
});

Then('mi lista de plantas está vacía', async function () {
  assert.deepEqual((await json(await request(this, 'GET', '/api/devices'))).devices, []);
});

Then('la planta de la primera cuenta no aparece en la consulta de detalle', async function () {
  assert.equal((await request(this, 'GET', '/api/devices/' + this.deviceId)).status, 404);
});

Given('que el kit ha comunicado una humedad de suelo de {int} y una temperatura de {int}', async function (soilMoisturePct, temperatureC) {
  const response = await request(this, 'POST', edgePath(this, '/telemetry'),
    { soilMoisturePct, temperatureC, soilSensorOk: true, pumpOn: false }, true);
  assert.equal(response.status, 202);
});

When('consulto el detalle de la planta', async function () {
  this.device = (await json(await request(this, 'GET', '/api/devices/' + this.deviceId))).device;
});

Then('veo la planta en línea con la humedad {int} y la temperatura {int}', function (humidity, temperature) {
  assert.equal(this.device.status, 'online');
  assert.equal(this.device.lastTelemetry.soilMoisturePct, humidity);
  assert.equal(this.device.lastTelemetry.temperatureC, temperature);
});

When('solicito iniciar el riego de la planta', async function () {
  this.response = await request(this, 'POST', irrigationPath(this, '/start'));
});

Then('el dispositivo no tiene órdenes pendientes', async function () {
  assert.deepEqual(await pending(this), []);
});

Then('queda pendiente una orden de apertura para la planta', async function () {
  const { event } = await json(this.response, 202);
  this.eventId = event.id;
  this.commandId = event.commandId;
  const commands = await pending(this);
  assert.deepEqual(commands.map(c => [c.id, c.deviceId, c.type]), [[this.commandId, this.deviceId, 'open-valve']]);
});

When('el kit confirma la recepción de esa orden', async function () {
  const response = await request(this, 'POST', edgePath(this, '/commands/' + this.commandId + '/ack'), undefined, true);
  assert.equal(response.status, 202);
  assert.deepEqual(await pending(this), []);
});

When('solicito detener el riego', async function () {
  this.response = await request(this, 'POST', irrigationPath(this, '/stop'));
});

Then('queda pendiente una orden de cierre para la planta', async function () {
  assert.equal(this.response.status, 202);
  assert.deepEqual((await pending(this)).map(c => [c.deviceId, c.type]), [[this.deviceId, 'close-valve']]);
});

Then('el historial de la cuenta conserva el evento manual', async function () {
  const { events } = await json(await request(this, 'GET', irrigationPath(this, '/events')));
  assert.deepEqual(events.map(e => [e.id, e.triggerType, e.status]), [[this.eventId, 'manual', 'completed']]);
});

When('consulto la recomendación de mi planta', async function () {
  this.advice = (await json(await request(this, 'GET', irrigationPath(this, '/recommendation')))).recommendation;
});

Then('recibo un diagnóstico de atención por reglas con explicación y vigencia de diez minutos', function () {
  assert.equal(this.advice.deviceId, this.deviceId);
  assert.equal(this.advice.irrigation.level, 'act');
  assert.equal(this.advice.irrigation.source, 'rules');
  assert.ok(this.advice.irrigation.reason.trim());
  assert.equal(Date.parse(this.advice.validUntil) - Date.parse(this.advice.generatedAt), 600000);
});

When('pregunto por el estado de mi albahaca al asistente', async function () {
  this.reply = (await json(await request(this, 'POST', '/api/irrigation/chat',
    { deviceId: this.deviceId, message: '¿Cómo está mi planta?' }))).reply;
});

Then('recibo orientación para mi planta basada en la lectura de humedad', function () {
  assert.equal(this.reply.source, 'rules');
  assert.match(this.reply.text, /albahaca/i);
  assert.match(this.reply.text, /20\s*%/);
});
