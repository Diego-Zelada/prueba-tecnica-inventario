# Concurrencia idempotencia y recuperación

El mecanismo está en `backend/src/inventory.js`. Usa una transacción del SDK de servidor de Firestore para la lectura del saldo y la escritura conjunta del producto, el movimiento y el resultado de la solicitud. Las ejecuciones se identifican mediante el origen y el commit en los reportes de `evidence`.

## Secuencia de una operación

1. Express valida el ID token, el perfil activo y la estructura de la solicitud.
2. Se exige `Idempotency-Key`, con entre ocho y ciento veintiocho caracteres alfanuméricos, guion o guion bajo. La interfaz genera UUID con `crypto.randomUUID()`.
3. Se calcula una huella SHA256 a partir del UID, producto, tipo, cantidad y nota normalizada. El orden de propiedades del JSON no altera la huella.
4. En una transacción se leen el perfil del actor y el documento de la operación. Si ya existe, el actor y la huella deben coincidir; entonces se devuelve el estado HTTP y el cuerpo originales.
5. Si es nueva, se lee el producto dentro de la misma transacción. Una salida solo se acepta si existe stock suficiente. Se comprueban también estado activo, cantidades enteras y límite de stock.
6. Una confirmación actualiza el saldo, crea el movimiento y guarda la respuesta idempotente de forma conjunta. Un rechazo de negocio guarda solo su resultado estable.
7. El servidor responde cuando la transacción ha terminado. Los registros de ejecución y la respuesta HTTP se producen fuera del callback transaccional.

Las lecturas preceden a las escrituras. El callback puede repetirse por contención; no envía correos, no descuenta en memoria y no produce efectos externos. Firestore evita escrituras parciales y vuelve a evaluar los datos cuando es necesario. Véanse las referencias de transacciones y contención al final.

## Escenario A con tres salidas

Con diez unidades y salidas concurrentes de seis, cinco y cuatro, el orden de confirmación no está definido. Se permiten las combinaciones que puedan completarse sin saldo negativo. Por ejemplo, seis y cuatro dejan cero; cinco y cuatro dejan uno. No se fuerza que gane el usuario A ni se permite que el saldo llegue a menos cinco.

La propiedad comprobable es `saldo final = saldo inicial - suma de las salidas confirmadas`, con saldo no negativo y un movimiento por confirmación. La simple consulta previa seguida de una actualización independiente no cumple esta propiedad ante carreras. Aquí la lectura que decide la salida participa en la transacción que escribe el resultado.

## Escenario B con respuesta perdida

Si el servidor confirma cinco unidades y el navegador pierde la respuesta, el cliente conserva tanto el identificador como los datos originales. El reintento consulta el documento `operations` dentro de otra transacción y devuelve el mismo resultado. No vuelve a descontar.

La clave no puede usarse con otra cantidad, producto, nota o usuario. Se devuelve `409 IDEMPOTENCY_CONFLICT`. El servidor aplica esta regla aunque dos instancias reciban al mismo tiempo la misma solicitud; no depende de un mapa de memoria compartido ni de un botón deshabilitado.

Los rechazos por falta de stock también permanecen estables. Si luego se registra una entrada, repetir la solicitud rechazada conserva el rechazo. Una salida nueva requiere un identificador nuevo. Esto evita que un reintento tardío cambie el significado de una operación ya resuelta.

## Escenario C durante un fallo

| Momento del fallo                            | Efecto esperado                                 | Recuperación                                                 |
| -------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| Antes de que Firestore confirme              | No hay cambios parciales                        | Reintentar la misma solicitud                                |
| Después del commit y antes de responder      | Saldo, movimiento y resultado ya existen juntos | El reintento devuelve el resultado guardado                  |
| Contención que agota reintentos              | HTTP 503 si no se obtiene un resultado terminal | Reintentar con la misma clave y los mismos datos             |
| Error de comunicación con resultado incierto | El cliente conserva la solicitud pendiente      | Consultar el resultado o reintentar sin crear otra intención |

No se promete que una red nunca falle ni que todo termine en un tiempo fijo. Se evita que un fallo o un reintento legítimo genere efectos adicionales. Un error transitorio no se cuenta como rechazo por falta de stock.

Cada llamada transaccional permite cinco intentos del SDK. La contención o el agotamiento de reintentos devuelve HTTP 503 con `Retry-After`; el cliente conserva la clave y el contenido para volver a intentar. Un rechazo por existencias insuficientes conserva HTTP 409. Los errores desconocidos conservan HTTP 500 y no exponen su detalle interno.

La suite de emuladores permite inyectar una falla después de preparar las escrituras pero antes del commit, y otra que cierra la conexión después de confirmar. Estos mecanismos solo se habilitan con ambos emuladores, `NODE_ENV=test`, `ALLOW_TEST_FAULTS=1` y fuera de Cloud Run. En producción, un intento de utilizarlos es rechazado.

## Escenario D y evidencia

El script `scripts/load-test.mjs` prepara una fixture aislada con cincuenta unidades, lanza cien solicitudes de una unidad sin esperar unas a otras, espera todos los resultados terminales y repite las confirmadas usando sus identificadores originales. Se repite diez veces con restablecimiento previo.

El resultado esperado de cada ronda es cincuenta confirmaciones, cincuenta rechazos `INSUFFICIENT_STOCK`, saldo cero y cincuenta documentos de movimiento únicos. Los cien resultados de operación corresponden a las claves de esa ronda e incluyen también los cincuenta rechazos. Los resultados idempotentes de rondas anteriores permanecen guardados: borrarlos al restablecer el saldo permitiría que una petición tardía anterior se procesara otra vez. La conservación se verifica consultando Firestore, no únicamente contando respuestas HTTP.

El script acepta parámetros para otros saldos, cantidades y números de solicitudes. Para una cantidad uniforme, las confirmaciones esperadas son `min(solicitudes, floor(saldo inicial / cantidad))`. El máximo de conexiones del cliente permite emitir las cien solicitudes concurrentemente. Los reintentos conservan la clave y se registran en la evidencia.

Los JSON se generan al ejecutar el script y registran el commit comprobado. Un error deja `passed: false`, incluye los resultados de la ronda fallida y detiene el reinicio de la fixture si quedan solicitudes sin resolver. La evidencia obligatoria de carga se obtiene de `evidence/cloud`, contra el servicio real.

La suite de emuladores comprueba A, B, C, permisos y estabilidad de los reintentos. Se puede añadir la carga D con `--with-load`; el reporte indica si fue solicitada y ejecutada. Los fallos de esos intentos se conservan. El emulador no reproduce todos los bloqueos ni límites de producción, según su [documentación oficial](https://docs.cloud.google.com/firestore/native/docs/emulator#how_the_emulator_differs_from_production).

## Fuentes técnicas

- Firebase, [transacciones y escrituras agrupadas](https://firebase.google.com/docs/firestore/manage-data/transactions).
- Firebase, [aislamiento y contención de transacciones](https://firebase.google.com/docs/firestore/transaction-data-contention).
- Firebase, [buenas prácticas de Firestore](https://firebase.google.com/docs/firestore/best-practices).
