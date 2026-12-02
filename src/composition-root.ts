import type { AppEnv } from './config/env.js';
import { AuthenticateSessionService } from './contexts/identity-access/application/authenticate-session.service.js';
import { GetCurrentUserQuery } from './contexts/identity-access/application/get-current-user.query.js';
import { LoginUserService } from './contexts/identity-access/application/login-user.service.js';
import { LogoutUserService } from './contexts/identity-access/application/logout-user.service.js';
import { RegisterUserService } from './contexts/identity-access/application/register-user.service.js';
import { JwtService } from './contexts/identity-access/domain/services/jwt-service.js';
import { PasswordHasher } from './contexts/identity-access/domain/services/password-hasher.js';
import { FileSessionRepository } from './contexts/identity-access/infrastructure/file-session.repository.js';
import { FileUserRepository } from './contexts/identity-access/infrastructure/file-user.repository.js';
import { LoginWithGoogleService } from './contexts/identity-access/application/login-with-google.service.js';
import { RequestPasswordResetService } from './contexts/identity-access/application/request-password-reset.service.js';
import { ResetPasswordService } from './contexts/identity-access/application/reset-password.service.js';
import { GoogleIdentityService } from './contexts/identity-access/infrastructure/google-identity.service.js';
import type { PasswordResetRepository } from './contexts/identity-access/domain/repositories/password-reset-repository.js';
import { FilePasswordResetRepository } from './contexts/identity-access/infrastructure/file-password-reset.repository.js';
import { PgPasswordResetRepository } from './contexts/identity-access/infrastructure/pg-password-reset.repository.js';
import { PgSessionRepository } from './contexts/identity-access/infrastructure/pg-session.repository.js';
import { PgUserRepository } from './contexts/identity-access/infrastructure/pg-user.repository.js';
import { GetDeviceQuery } from './contexts/device-management/application/get-device.query.js';
import { ListDevicesQuery } from './contexts/device-management/application/list-devices.query.js';
import { PairDeviceService } from './contexts/device-management/application/pair-device.service.js';
import { RecordTelemetryService } from './contexts/device-management/application/record-telemetry.service.js';
import { UnpairDeviceService } from './contexts/device-management/application/unpair-device.service.js';
import { UpdateDeviceService } from './contexts/device-management/application/update-device.service.js';
import { UpdateDeviceStatusService } from './contexts/device-management/application/update-device-status.service.js';
import { FileDeviceRepository } from './contexts/device-management/infrastructure/file-device.repository.js';
import { PgDeviceRepository } from './contexts/device-management/infrastructure/pg-device.repository.js';
import { GetIrrigationStateQuery } from './contexts/irrigation-intelligence/application/get-irrigation-state.query.js';
import { GetWeatherForecastQuery } from './contexts/irrigation-intelligence/application/get-weather-forecast.query.js';
import { GetRecommendationQuery } from './contexts/irrigation-intelligence/application/get-recommendation.query.js';
import { PlantChatService } from './contexts/irrigation-intelligence/application/plant-chat.service.js';
import { PlantFactService } from './contexts/irrigation-intelligence/application/plant-fact.service.js';
import { PlantSuggestionsService } from './contexts/irrigation-intelligence/application/plant-suggestions.service.js';
import { GeminiAdviceService } from './contexts/irrigation-intelligence/infrastructure/gemini-advice.service.js';
import { PlantInfoService } from './contexts/irrigation-intelligence/infrastructure/plant-info.service.js';
import { ListIrrigationEventsQuery } from './contexts/irrigation-intelligence/application/list-irrigation-events.query.js';
import { ScheduledIrrigationService } from './contexts/irrigation-intelligence/application/scheduled-irrigation.service.js';
import { StartIrrigationService } from './contexts/irrigation-intelligence/application/start-irrigation.service.js';
import { StopIrrigationService } from './contexts/irrigation-intelligence/application/stop-irrigation.service.js';
import { DecideRecommendationService } from './contexts/irrigation-intelligence/application/decide-recommendation.service.js';
import type { RecommendationDecisionRepository } from './contexts/irrigation-intelligence/domain/repositories/recommendation-decision-repository.js';
import { FileRecommendationDecisionRepository } from './contexts/irrigation-intelligence/infrastructure/file-recommendation-decision.repository.js';
import { PgRecommendationDecisionRepository } from './contexts/irrigation-intelligence/infrastructure/pg-recommendation-decision.repository.js';
import { SyncPumpStateService } from './contexts/irrigation-intelligence/application/sync-pump-state.service.js';
import type { EdgeDeviceGateway } from './contexts/irrigation-intelligence/domain/ports/edge-device-gateway.js';
import { FileEdgeDeviceGateway } from './contexts/irrigation-intelligence/infrastructure/file-edge-device-gateway.js';
import { FileIrrigationEventRepository } from './contexts/irrigation-intelligence/infrastructure/file-irrigation-event.repository.js';
import { PgEdgeDeviceGateway } from './contexts/irrigation-intelligence/infrastructure/pg-edge-device-gateway.js';
import { PgIrrigationEventRepository } from './contexts/irrigation-intelligence/infrastructure/pg-irrigation-event.repository.js';
import { OpenMeteoWeatherService } from './contexts/irrigation-intelligence/infrastructure/open-meteo-weather.service.js';
import { EvaluateAlertsService } from './contexts/monitoring-alerts/application/evaluate-alerts.service.js';
import { ListAlertsQuery } from './contexts/monitoring-alerts/application/list-alerts.query.js';
import { ResolveAlertService } from './contexts/monitoring-alerts/application/resolve-alert.service.js';
import type { AlertRepository } from './contexts/monitoring-alerts/domain/repositories/alert-repository.js';
import { FileAlertRepository } from './contexts/monitoring-alerts/infrastructure/file-alert.repository.js';
import { PgAlertRepository } from './contexts/monitoring-alerts/infrastructure/pg-alert.repository.js';
import { ManageSubscriptionService } from './contexts/service-plans/application/manage-subscription.service.js';
import type { SubscriptionRepository } from './contexts/service-plans/domain/repositories/subscription-repository.js';
import { FileSubscriptionRepository } from './contexts/service-plans/infrastructure/file-subscription.repository.js';
import { PgSubscriptionRepository } from './contexts/service-plans/infrastructure/pg-subscription.repository.js';
import type { PgClient } from './shared/persistence/pg-client.js';

export type AppServices = ReturnType<typeof buildServices>;

// Con `sql` usa PostgreSQL (produccion); sin `sql` usa almacenamiento en
// archivos JSON dentro de env.dataDir (tests / desarrollo sin base de datos).
export const buildServices = (env: AppEnv, sql?: PgClient) => {
  const userRepository = sql
    ? new PgUserRepository(sql)
    : new FileUserRepository(env.dataDir);
  const sessionRepository = sql
    ? new PgSessionRepository(sql)
    : new FileSessionRepository(env.dataDir);
  const passwordResetRepository: PasswordResetRepository = sql
    ? new PgPasswordResetRepository(sql)
    : new FilePasswordResetRepository(env.dataDir);
  const subscriptionRepository: SubscriptionRepository = sql
    ? new PgSubscriptionRepository(sql)
    : new FileSubscriptionRepository(env.dataDir);
  const googleIdentity = new GoogleIdentityService(env.googleClientId);
  const jwtService = new JwtService(env.jwtSecret);
  const passwordHasher = new PasswordHasher();
  const deviceRepository = sql
    ? new PgDeviceRepository(sql)
    : new FileDeviceRepository(env.dataDir);
  const irrigationEventRepository = sql
    ? new PgIrrigationEventRepository(sql)
    : new FileIrrigationEventRepository(env.dataDir);
  const edgeGateway: EdgeDeviceGateway = sql
    ? new PgEdgeDeviceGateway(sql)
    : new FileEdgeDeviceGateway(env.dataDir);
  const alertRepository: AlertRepository = sql
    ? new PgAlertRepository(sql)
    : new FileAlertRepository(env.dataDir);
  const decisionRepository: RecommendationDecisionRepository = sql
    ? new PgRecommendationDecisionRepository(sql)
    : new FileRecommendationDecisionRepository(env.dataDir);
  const startIrrigationService = new StartIrrigationService(
    deviceRepository,
    irrigationEventRepository,
    edgeGateway,
  );
  const weatherService = new OpenMeteoWeatherService();
  // Ambos son opcionales: sin API key el motor de reglas responde igual.
  const geminiAdvice = new GeminiAdviceService(
    env.geminiApiKey,
    env.geminiModel,
  );
  // Wikipedia + iNaturalist (sin API key); el LLM redacta la descripcion
  // solo si ninguna de las dos la trae.
  const plantInfoService = new PlantInfoService(geminiAdvice);

  return {
    identityAccess: {
      registerUser: new RegisterUserService(
        userRepository,
        jwtService,
        passwordHasher,
        sessionRepository,
      ),
      loginUser: new LoginUserService(
        userRepository,
        jwtService,
        passwordHasher,
        sessionRepository,
      ),
      logoutUser: new LogoutUserService(sessionRepository),
      getCurrentUser: new GetCurrentUserQuery(
        userRepository,
        jwtService,
      ),
      authenticateSession: new AuthenticateSessionService(
        userRepository,
        jwtService,
        sessionRepository,
      ),
      loginWithGoogle: new LoginWithGoogleService(
        userRepository,
        googleIdentity,
        jwtService,
        sessionRepository,
      ),
      requestPasswordReset: new RequestPasswordResetService(
        userRepository,
        passwordResetRepository,
      ),
      resetPassword: new ResetPasswordService(
        userRepository,
        passwordResetRepository,
        passwordHasher,
      ),
      googleEnabled: googleIdentity.enabled,
      userRepository,
      passwordHasher,
    },
    deviceManagement: {
      pairDevice: new PairDeviceService(deviceRepository),
      listDevices: new ListDevicesQuery(deviceRepository),
      getDevice: new GetDeviceQuery(deviceRepository),
      updateDevice: new UpdateDeviceService(deviceRepository),
      unpairDevice: new UnpairDeviceService(deviceRepository),
      recordTelemetry: new RecordTelemetryService(deviceRepository),
      updateDeviceStatus: new UpdateDeviceStatusService(deviceRepository),
      repository: deviceRepository,
    },
    servicePlans: {
      manageSubscription: new ManageSubscriptionService(subscriptionRepository),
    },
    monitoringAlerts: {
      evaluateAlerts: new EvaluateAlertsService(
        alertRepository,
        deviceRepository,
      ),
      listAlerts: new ListAlertsQuery(alertRepository),
      resolveAlert: new ResolveAlertService(alertRepository),
      repository: alertRepository,
    },
    irrigationIntelligence: {
      startIrrigation: startIrrigationService,
      decideRecommendation: new DecideRecommendationService(
        decisionRepository,
        deviceRepository,
        startIrrigationService,
      ),
      decisionRepository,
      stopIrrigation: new StopIrrigationService(
        deviceRepository,
        irrigationEventRepository,
        edgeGateway,
      ),
      getIrrigationState: new GetIrrigationStateQuery(
        deviceRepository,
        irrigationEventRepository,
      ),
      listIrrigationEvents: new ListIrrigationEventsQuery(
        deviceRepository,
        irrigationEventRepository,
      ),
      getWeatherForecast: new GetWeatherForecastQuery(
        deviceRepository,
        weatherService,
      ),
      plantInfo: plantInfoService,
      plantFact: new PlantFactService(geminiAdvice),
      plantSuggestions: new PlantSuggestionsService(geminiAdvice),
      plantChat: new PlantChatService(
        deviceRepository,
        userRepository,
        geminiAdvice,
      ),
      getRecommendation: new GetRecommendationQuery(
        deviceRepository,
        userRepository,
        weatherService,
        geminiAdvice,
        plantInfoService,
      ),
      syncPumpState: new SyncPumpStateService(
        deviceRepository,
        irrigationEventRepository,
        edgeGateway,
      ),
      scheduledIrrigation: new ScheduledIrrigationService(
        deviceRepository,
        irrigationEventRepository,
        edgeGateway,
        env.scheduleTimezone,
        env.scheduledRunMinutes,
        weatherService,
      ),
      edgeGateway,
      eventRepository: irrigationEventRepository,
      weatherService,
    },
  };
};
