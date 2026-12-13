# Sistema de Inventario y Movimientos

Prueba técnica para proceso de selección laboral

Diego Zelada

Aplicación con React + TypeScript, Node.js + Express, Firestore y Firebase Authentication. La publicación utiliza Cloud Run para la API y Firebase Hosting para la interfaz. El desarrollo y las verificaciones de la entrega deben realizarse en Google Cloud Shell Editor, desde el navegador.

## Acceso y código

| Recurso | Dirección |
| --- | --- |
| Aplicación | https://project-2e33dadb-b6ae-45b4-884.web.app |
| API | https://inventario-api-945478947763.us-central1.run.app |
| Repositorio | https://github.com/Diego-Zelada/prueba-tecnica-inventario |

Cuentas de demostración: `admin@inventario.test` y `operador@inventario.test`. Las contraseñas se entregan de forma privada. El commit de la API se consulta en `/api/health`; los resultados de cada ejecución indican su origen, parámetros y estado de aprobación en `evidence`.

## Funcionalidades

- Productos: registro, edición, desactivación, códigos únicos, búsqueda, categoría, estado, mínimo, descripción y precio.
- Inventario: entradas y salidas, motivo obligatorio, fecha y responsable, saldo disponible e historial inalterable desde la aplicación.
- Usuarios: autenticación por correo y contraseña; roles administrador y operador; permisos aplicados en Express.
- Reportes: existencias, productos bajo el mínimo, movimientos por fechas y producto, exportación a CSV.
- Consistencia: transacción de Firestore para saldo, movimiento y respuesta; identificador único persistente para evitar descuentos duplicados.

Los productos normales comienzan con cero unidades: el saldo se incorpora registrando entradas. Una salida insuficiente devuelve HTTP 409 sin descontar. Los movimientos confirmados no tienen rutas de edición ni eliminación. El código del producto es permanente; se puede cambiar su información y estado. Los filtros y listados utilizan consultas de Firestore con índices y cursores.

## Roles

| Operación | Administrador | Operador |
| --- | --- | --- |
| Consultar productos y movimientos | Sí | Sí |
| Registrar entradas y salidas | Sí | Sí |
| Registrar, editar y desactivar productos | Sí | No |
| Administrar usuarios y roles | Sí | No |
| Consultar reportes y exportar CSV | Sí | No |

## Estructura

| Ruta | Contenido |
| --- | --- |
| `frontend/src` | Interfaz React y TypeScript |
| `backend/src/app.js` | API, autenticación, permisos y respuestas HTTP |
| `backend/src/inventory.js` | Transacción e idempotencia |
| `backend/src/catalog.js` | Catálogo y códigos únicos |
| `backend/src/users.js` | Administración de usuarios |
| `backend/src/queries.js` | Consultas y filtros |
| `backend/src/validation.js` | Validación de entradas |
| `scripts` | Configuración, despliegue y pruebas |
| `docs` | Arquitectura, concurrencia y demostración |
| `evidence` | Comprobaciones y resultados generados al ejecutar |

Las librerías adicionales cumplen estas funciones: Vite construye React; React Router resuelve la navegación; Zod valida la API; Helmet configura cabeceras HTTP; Firebase Admin conecta el servidor con Firebase; Firebase CLI publica y ejecuta los emuladores. No sustituyen las tecnologías obligatorias.

## 1. Proyecto de Google Cloud y Firebase

1. En [Google Cloud Console](https://console.cloud.google.com/), crea o selecciona el proyecto de esta prueba y conserva su ID exacto.
2. Revisa los créditos y la facturación y define el presupuesto autorizado antes de habilitar recursos de pago. Cloud Run requiere una cuenta de facturación vinculada. Incluye Cloud Run, Firestore, Hosting, Cloud Build, Artifact Registry y registros en esa revisión.
3. En [Firebase Console](https://console.firebase.google.com/), agrega Firebase al mismo proyecto. No crees otro proyecto diferente.
4. Crea Firestore Standard en modo Native, con reglas restrictivas. Para un proyecto nuevo, utiliza `us-central1`, igual que el despliegue preparado. Si ya existe otra región, ajusta la región de Cloud Run y el rewrite de `firebase.json` antes de desplegar.
5. En Authentication habilita correo/contraseña. Registra una aplicación web y copia su configuración. No se necesita Analytics.
6. Abre [Cloud Shell Editor](https://shell.cloud.google.com/) desde el navegador. Carga este código en su máquina remota y continúa el desarrollo allí. No se requiere un servidor en tu computadora.

## 2. Instalación en Cloud Shell

Desde la carpeta que contiene este README, con Node.js 22.12 o posterior:

```bash
export GOOGLE_CLOUD_PROJECT='ID_REAL_DEL_PROYECTO'
gcloud config set project "$GOOGLE_CLOUD_PROJECT"
npm ci
npm run check
npm test
npm run build
cp frontend/.env.example frontend/.env.local
```

Completa los cuatro valores `VITE_FIREBASE_*` de `frontend/.env.local` con la configuración de la aplicación web de Firebase. Mantén `VITE_USE_EMULATORS=false` para el sistema publicado. La configuración web identifica al proyecto; nunca agregues claves privadas ni secretos del servidor a variables `VITE_`.

El Admin SDK utiliza Application Default Credentials. Si Cloud Shell lo solicita, autentica mediante `gcloud auth application-default login`. Para Firebase CLI, usa `npx --no-install firebase login --no-localhost`. Completa los accesos en el navegador; no descargues claves JSON de cuentas de servicio.

## 3. GitHub y commits durante el desarrollo

Crea un repositorio de GitHub en tu cuenta para este proyecto. En Cloud Shell importa honestamente el material existente y registra las modificaciones, pruebas y configuración conforme las realices. No fabriques fechas ni un historial retrospectivo.

```bash
git init -b main
git add .
git commit -m "chore: incorporar código inicial del sistema de inventario"
git remote add origin 'URL_REAL_DEL_REPOSITORIO'
git push -u origin main
```

Si Git solicita identidad, configura tu nombre y correo. Autentica GitHub con su flujo web desde Cloud Shell. Después de cada cambio real, revisa `git diff`, agrega los archivos correspondientes y crea un commit descriptivo. Comparte el repositorio con el evaluador. El código desplegado debe coincidir con el commit de GitHub.

`.gitignore` excluye dependencias, compilados, entornos y credenciales. No publiques contraseñas, tokens, claves privadas ni archivos de credenciales. `frontend/.env.example` contiene únicamente nombres de variables sin valores.

## 4. Servicios y usuarios

Solo después de tener presupuesto autorizado para este proyecto:

```bash
export BILLING_APPROVED_FOR_PROJECT="$GOOGLE_CLOUD_PROJECT"
bash scripts/setup-gcp.sh
```

El script habilita los servicios necesarios y crea las cuentas `inventario-api` y `inventario-build`. La cuenta de ejecución recibe acceso a Firestore y Firebase Authentication; la cuenta de construcción recibe `roles/run.builder`. El script no crea ni vincula cuentas de facturación. La persona que despliega debe poder usar esas cuentas de servicio.

En Firebase Authentication crea personalmente la cuenta del administrador y configura su contraseña. Después ejecuta:

```bash
node scripts/bootstrap-admin.mjs --project "$GOOGLE_CLOUD_PROJECT" --email 'CORREO_REAL_DEL_ADMINISTRADOR' --name 'Diego Zelada'
```

Para las cuentas de demostración, crea también al operador con contraseña en Firebase Authentication. El administrador registra después su correo y rol desde la aplicación; el alta admite esa cuenta ya existente y conserva su contraseña. Para usuarios con buzón real también está disponible la recuperación del acceso. Entrega las credenciales de evaluación de forma privada; no incluyas contraseñas en GitHub.

## 5. Desarrollo y pruebas en Cloud Shell

En dos terminales del editor:

```bash
npm run dev:api
```

```bash
npm run dev:web
```

Abre la vista previa web del puerto 5173 de Cloud Shell. El frontend envía `/api` al proceso Express del puerto 8080 en la misma máquina remota. Comprueba el catálogo, entradas, salidas, filtros, permisos y reportes antes de publicar.

Para verificar los escenarios A, B y C con fallas controladas, los permisos y los reintentos entre rondas, ejecuta en Cloud Shell:

```bash
npm run test:emulators
```

Requiere Java compatible con Firebase Emulator y los puertos 8080, 8081 y 9099 disponibles. Genera `evidence/emulator/scenarios.json`, con el alcance de lo ejecutado. Las diez rondas obligatorias del escenario D se ejecutan contra Cloud Run y Firestore real, según el apartado 7. El emulador utiliza bloqueos distintos y no reproduce todos los comportamientos transaccionales del servicio real; véanse sus [limitaciones documentadas](https://docs.cloud.google.com/firestore/native/docs/emulator#how_the_emulator_differs_from_production).

La carga en emuladores se conserva como comprobación adicional explícita:

```bash
npx --no-install firebase emulators:exec --only firestore,auth --project demo-inventario 'node scripts/emulator-suite.mjs --with-load'
```

Las fallas artificiales solo están disponibles con los dos emuladores, en modo test y fuera de Cloud Run.

## 6. Publicar y volver a desplegar

Confirma y sube a GitHub el código y la configuración que se publicarán. El script exige que el árbol esté limpio y que el commit local coincida con la rama remota.

```bash
bash scripts/deploy.sh
```

El script instala con el archivo de bloqueo, verifica, compila, publica la API `inventario-api` en Cloud Run y despliega reglas, índices y Firebase Hosting. Usa `us-central1`, cero instancias mínimas y dos máximas. `firebase.json` envía `/api/**` a Cloud Run antes del fallback de React. Todas las rutas de negocio requieren un token válido y un perfil activo aunque Cloud Run acepte el transporte HTTP público.

Espera a que los índices estén listos. Abre la URL real de Hosting y comprueba ambos roles desde sesiones diferentes. Compara la versión de `/api/health` con `git rev-parse HEAD`.

Para un nuevo despliegue: modifica en Cloud Shell, ejecuta las verificaciones, crea el commit, sube a GitHub y vuelve a ejecutar `bash scripts/deploy.sh`.

## 7. Diez pruebas contra el sistema publicado

Ejecuta desde Cloud Shell con permisos para preparar y consultar Firestore y con una cuenta activa de la aplicación. La API y la base de datos deben pertenecer al mismo proyecto.

```bash
export API_BASE_URL='URL_REAL_DE_CLOUD_RUN'
export RUN_LOAD_TESTS_FOR_PROJECT="$GOOGLE_CLOUD_PROJECT"
read -rp 'API key web de Firebase: ' FIREBASE_API_KEY
export FIREBASE_API_KEY
read -rp 'Correo del usuario de prueba: ' TEST_EMAIL
export TEST_EMAIL
read -rsp 'Contraseña del usuario de prueba: ' TEST_PASSWORD
export TEST_PASSWORD
node scripts/load-test.mjs --api "$API_BASE_URL" --project "$GOOGLE_CLOUD_PROJECT" --runs 10 --requests 100 --stock 50 --quantity 1
unset TEST_PASSWORD TEST_ID_TOKEN
```

El script restablece la existencia a 50 antes de cada ronda. Inicia las 100 solicitudes concurrentemente, con claves distintas y una unidad cada una. Exige exactamente 50 confirmadas, 50 rechazadas por falta de stock, saldo final 0 y 50 movimientos únicos. Repite las solicitudes confirmadas y exige la misma respuesta sin cambios adicionales. Verifica directamente Firestore, no solo las respuestas HTTP.

La preparación de cada ronda restablece el saldo y limpia los movimientos del producto ficticio `loadtest-concurrency`, marcado como fixture. Conserva los resultados idempotentes anteriores para que un reintento tardío no vuelva a descontar sobre el saldo de otra ronda. Los cien resultados comprobados en cada ronda corresponden a sus cien claves nuevas. No ejecutes dos pruebas sobre la misma fixture a la vez. Los movimientos normales siguen sin poder editarse ni eliminarse mediante la aplicación.

El JSON real queda en `evidence/cloud`. Solo muestra `passed: true` cuando todas las aserciones concluyen. Los errores transitorios reintentan la misma clave y no se cuentan como falta de stock. El reporte no guarda contraseñas ni tokens.

El evaluador puede variar los parámetros, por ejemplo:

```bash
node scripts/load-test.mjs --api "$API_BASE_URL" --project "$GOOGLE_CLOUD_PROJECT" --runs 10 --requests 150 --stock 60 --quantity 2 --fixture loadtest-alternativa
```

## 8. Registros, arquitectura y demostración

Consulta registros de ejecución y errores:

```bash
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="inventario-api"' --project "$GOOGLE_CLOUD_PROJECT" --limit 30 --format json
```

Los registros incluyen `traceId`, estado HTTP y eventos `inventory_result` con el identificador de solicitud y la marca de repetición. No registran cuerpos ni credenciales.

- [Diagrama sencillo de arquitectura](docs/ARQUITECTURA.md).
- [Explicación de concurrencia, duplicados e interrupciones](docs/CONCURRENCIA.md).
- [Demostración del sistema y entrega](docs/DEMOSTRACION.md).

La entrega se acompaña de las URLs, las cuentas de ambos roles, los JSON reales de las pruebas y la demostración descrita en `docs/DEMOSTRACION.md`. Comprueba el campo `passed` y el commit de cada reporte; una ejecución fallida se conserva como tal.

## Referencias oficiales

- [Transacciones de Firestore](https://firebase.google.com/docs/firestore/manage-data/transactions).
- [Concurrencia y aislamiento](https://firebase.google.com/docs/firestore/transaction-data-contention).
- [Firebase Hosting con Cloud Run](https://firebase.google.com/docs/hosting/cloud-run).
- [Cloud Shell Editor](https://docs.cloud.google.com/shell/docs/editor-overview).
