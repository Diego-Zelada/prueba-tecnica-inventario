# Demostración y entrega

1. Desde otra computadora abre la URL real de Firebase Hosting e inicia sesión como administrador.
2. Registra un producto con código único, descripción, precio, categoría y mínimo. Prueba un código repetido.
3. Edita su información, búscalo y filtra por categoría y estado. Desactívalo y verifica que conserva el historial.
4. Con un producto activo registra una entrada y una salida, ambas con motivo. Muestra fecha, responsable y saldo.
5. Solicita una salida mayor que el saldo: debe rechazarse sin alterar la existencia.
6. Abre otra sesión como operador. Demuestra que consulta y registra movimientos. Una petición directa a administración debe devolver 403.
7. Como administrador muestra existencias, productos bajo el mínimo, rango de fechas, historial por producto y CSV.
8. Desde Cloud Shell ejecuta los escenarios A, B y C de `npm run test:emulators`. Explica el saldo coherente, la repetición de una clave y la recuperación ante fallas. Identifica estos resultados como pruebas en emuladores.
9. Ejecuta el script de 100 salidas contra Cloud Run y Firestore real y muestra los resultados de las diez rondas. Repite identificadores confirmados sin descuentos adicionales.
10. Muestra los registros de Cloud Run y la relación entre solicitud, resultado y repetición.
11. Si se solicita una regla diferente, modifícala en Cloud Shell. Las cantidades y límites se concentran en `backend/src/domain.js` y `backend/src/validation.js`. Verifica, crea el commit, sube a GitHub, publica y demuestra el cambio.

## Entrega solicitada

| Elemento | Evidencia necesaria |
| --- | --- |
| Sistema público | URL real de Firebase Hosting y comprobación funcional |
| Repositorio | URL real de GitHub con frontend, backend y commits del trabajo |
| API y base de datos | Cloud Run desplegado y Firestore operativo |
| Usuarios | Administrador y operador verificados; acceso entregado en privado |
| Instalación y nuevo despliegue | README y scripts |
| Concurrencia | Código, script y resultados reales de diez ejecuciones |
| Arquitectura | Diagrama incluido en `ARQUITECTURA.md` |
| Presentación | Demostración en vivo de funcionalidades, permisos, fallas y cambios |

El proyecto de Google Cloud ya fue identificado y Cloud Shell está abierto. Aún están pendientes la configuración de servicios, la publicación, el repositorio, los usuarios reales y las pruebas ejecutadas contra Firestore real. La evidencia de código no sustituye esos entregables.
