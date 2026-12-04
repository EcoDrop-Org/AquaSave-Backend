# language: es
Característica: Acceso a las plantas de la cuenta

  @US01 @US02
  Esquema del escenario: Registrar una cuenta y volver a ingresar con el perfil seleccionado
    Dado que registro una cuenta con perfil "<perfil>"
    Cuando inicio sesión con mi correo y contraseña
    Entonces mi perfil autenticado es "<perfil>"

    Ejemplos:
      | perfil       |
      | principiante |
      | experto      |

  @US01
  Escenario: Rechazar un correo ya registrado
    Dado que registro una cuenta con perfil "principiante"
    Cuando intento registrar el mismo correo nuevamente
    Entonces la API responde con estado 409

  @TS08 @US33
  Escenario: Mostrar a la segunda cuenta únicamente sus plantas
    Dado que tengo una planta de albahaca en mi cuenta
    Cuando ingreso con otra cuenta del mismo perfil
    Entonces mi lista de plantas está vacía
    Y la planta de la primera cuenta no aparece en la consulta de detalle
