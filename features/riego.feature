# language: es
Característica: Monitoreo y solicitudes de riego por planta
  Antecedentes:
    Dado que tengo una planta de albahaca en mi cuenta

  @US12 @US13
  Escenario: Evitar el inicio de riego sin dispositivo conectado
    Cuando solicito iniciar el riego de la planta
    Entonces la API responde con estado 400
    Y el dispositivo no tiene órdenes pendientes

  @US09 @US10 @US12
  Escenario: Consultar la lectura y el estado después de recibir telemetría
    Dado que el kit ha comunicado una humedad de suelo de 20 y una temperatura de 25
    Cuando consulto el detalle de la planta
    Entonces veo la planta en línea con la humedad 20 y la temperatura 25

  @US13 @US14 @US24
  Escenario: Encolar las solicitudes de apertura y cierre de la planta consultada
    Dado que el kit ha comunicado una humedad de suelo de 20 y una temperatura de 25
    Cuando solicito iniciar el riego de la planta
    Entonces queda pendiente una orden de apertura para la planta
    Cuando el kit confirma la recepción de esa orden
    Y solicito detener el riego
    Entonces queda pendiente una orden de cierre para la planta
    Y el historial de la cuenta conserva el evento manual

  @US34 @TS03 @TS12
  Escenario: Obtener orientación por reglas cuando los proveedores externos no están disponibles
    Dado que el kit ha comunicado una humedad de suelo de 20 y una temperatura de 25
    Cuando consulto la recomendación de mi planta
    Entonces recibo un diagnóstico de atención por reglas con explicación y vigencia de diez minutos
    Y el dispositivo no tiene órdenes pendientes

  @US35 @TS12
  Escenario: Consultar el asistente sobre mi planta sin activar el actuador
    Dado que el kit ha comunicado una humedad de suelo de 20 y una temperatura de 25
    Cuando pregunto por el estado de mi albahaca al asistente
    Entonces recibo orientación para mi planta basada en la lectura de humedad
    Y el dispositivo no tiene órdenes pendientes
