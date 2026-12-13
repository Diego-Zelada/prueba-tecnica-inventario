# Evidencia

`preparation-checks.json` registra únicamente las verificaciones de código realizadas durante la preparación, fuera de Cloud Shell.

Los resultados de escenarios y concurrencia se generan al ejecutar los scripts desde Cloud Shell:

- `emulator/scenarios.json`: escenarios A, B y C, permisos y reintentos. El campo `scope` identifica el alcance y `loadTest` indica si también se solicitó la carga opcional.
- `emulator/concurrency-*.json`: intentos adicionales de carga en emuladores, incluidos los que terminaron con `passed: false`.
- `cloud`: diez rondas contra la API publicada y Google Cloud Firestore real.

Cada reporte concurrente contiene origen, parámetros, commit, saldos, movimientos únicos y repeticiones. Solo se considera aprobado con `passed: true`. Los resultados de emuladores y las simulaciones de desarrollo no sustituyen la evidencia de Firestore real. `private` está excluido de Git y permite conservar registros auxiliares de diagnóstico.
