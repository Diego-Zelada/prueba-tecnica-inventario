#!/usr/bin/env bash
set -euo pipefail
[[ "${CLOUD_SHELL:-}" == "true" || -n "${DEVSHELL_PROJECT_ID:-}" ]] || { echo 'Ejecuta este archivo desde Cloud Shell Editor.' >&2; exit 1; }
: "${GOOGLE_CLOUD_PROJECT:?Define GOOGLE_CLOUD_PROJECT.}"
[[ "${BILLING_APPROVED_FOR_PROJECT:-}" == "$GOOGLE_CLOUD_PROJECT" ]] || { echo 'Falta presupuesto autorizado para este proyecto.' >&2; exit 1; }
task_region="${REGION:-us-central1}"
task_service="inventario-api"
task_runtime_sa="inventario-api@${GOOGLE_CLOUD_PROJECT}.iam.gserviceaccount.com"
task_build_sa="inventario-build@${GOOGLE_CLOUD_PROJECT}.iam.gserviceaccount.com"
[[ -f frontend/.env.local ]] || { echo 'Completa frontend/.env.local con la configuración web de Firebase.' >&2; exit 1; }
node --input-type=module -e 'import fs from "node:fs";const text=fs.readFileSync("frontend/.env.local","utf8");for(const key of ["VITE_FIREBASE_API_KEY","VITE_FIREBASE_AUTH_DOMAIN","VITE_FIREBASE_PROJECT_ID","VITE_FIREBASE_APP_ID"]){if(!text.match(new RegExp("^"+key+"=.+$","m")))throw Error("Falta configuración web: "+key);}const match=text.match(/^VITE_FIREBASE_PROJECT_ID=(.*)$/m);if(match?.[1].trim()!==process.env.GOOGLE_CLOUD_PROJECT)throw Error("La configuración web apunta a otro proyecto.");if(/^VITE_USE_EMULATORS=true$/m.test(text))throw Error("Desactiva los emuladores antes de publicar.");'
git rev-parse --is-inside-work-tree >/dev/null
[[ -z "$(git status --porcelain --untracked-files=all)" ]] || { echo 'Confirma y sube los cambios a GitHub antes de desplegar.' >&2; exit 1; }
task_commit="$(git rev-parse HEAD)"
task_branch="$(git branch --show-current)"
task_remote_commit="$(git ls-remote origin "refs/heads/$task_branch" | cut -f1)"
[[ "$task_commit" == "$task_remote_commit" ]] || { echo 'El commit actual todavía no coincide con GitHub.' >&2; exit 1; }
npm ci --no-fund
npm run check
npm test
npm run build
# Confirma que el nombre de servicio y la región coinciden con firebase.json.
node --input-type=module -e 'import fs from "node:fs";const c=JSON.parse(fs.readFileSync("firebase.json"));const run=c.hosting.rewrites.find(x=>x.run).run;if(run.region!==(process.env.REGION||"us-central1")||run.serviceId!=="inventario-api")throw Error("Actualiza firebase.json y confirma el cambio antes de desplegar.");'
gcloud run deploy "$task_service" --source . --project "$GOOGLE_CLOUD_PROJECT" --region "$task_region" --service-account "$task_runtime_sa" --build-service-account "projects/$GOOGLE_CLOUD_PROJECT/serviceAccounts/$task_build_sa" --allow-unauthenticated --cpu 1 --memory 512Mi --min-instances 0 --max-instances 2 --concurrency 100 --timeout 300 --set-env-vars "GOOGLE_CLOUD_PROJECT=$GOOGLE_CLOUD_PROJECT,COMMIT_SHA=$task_commit" --quiet
npx --no-install firebase deploy --only firestore:rules,firestore:indexes,hosting --project "$GOOGLE_CLOUD_PROJECT"
gcloud run services describe "$task_service" --region "$task_region" --project "$GOOGLE_CLOUD_PROJECT" --format='value(status.url)'
echo 'Comprueba en una sesión nueva el inicio de sesión, los permisos y el commit de /api/health. Espera a que los índices estén listos antes de las pruebas.'
