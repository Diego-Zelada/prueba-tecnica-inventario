#!/usr/bin/env bash
set -euo pipefail
[[ "${CLOUD_SHELL:-}" == "true" || -n "${DEVSHELL_PROJECT_ID:-}" ]] || { echo 'Ejecuta este archivo en Google Cloud Shell.' >&2; exit 1; }
: "${GOOGLE_CLOUD_PROJECT:?Define GOOGLE_CLOUD_PROJECT con el ID real.}"
: "${BILLING_APPROVED_FOR_PROJECT:?Falta autorización explícita del presupuesto para este proyecto.}"
[[ "$BILLING_APPROVED_FOR_PROJECT" == "$GOOGLE_CLOUD_PROJECT" ]] || { echo 'La autorización no corresponde a este proyecto.' >&2; exit 1; }
gcloud config set project "$GOOGLE_CLOUD_PROJECT"
# La cuenta de facturación y el presupuesto se verifican antes, en la consola.
# Este archivo no vincula cuentas de facturación ni crea bases de datos.
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com identitytoolkit.googleapis.com firebase.googleapis.com firebasehosting.googleapis.com firebaserules.googleapis.com securetoken.googleapis.com iam.googleapis.com logging.googleapis.com
task_runtime_sa="inventario-api@${GOOGLE_CLOUD_PROJECT}.iam.gserviceaccount.com"
task_build_sa="inventario-build@${GOOGLE_CLOUD_PROJECT}.iam.gserviceaccount.com"
if ! gcloud iam service-accounts describe "$task_runtime_sa" >/dev/null 2>&1; then
  gcloud iam service-accounts create inventario-api --display-name='API de inventario'
fi
if ! gcloud iam service-accounts describe "$task_build_sa" >/dev/null 2>&1; then
  gcloud iam service-accounts create inventario-build --display-name='Compilación de inventario'
fi
gcloud projects add-iam-policy-binding "$GOOGLE_CLOUD_PROJECT" --member="serviceAccount:$task_runtime_sa" --role=roles/datastore.user --condition=None --quiet
gcloud projects add-iam-policy-binding "$GOOGLE_CLOUD_PROJECT" --member="serviceAccount:$task_runtime_sa" --role=roles/firebaseauth.admin --condition=None --quiet
gcloud projects add-iam-policy-binding "$GOOGLE_CLOUD_PROJECT" --member="serviceAccount:$task_build_sa" --role=roles/run.builder --condition=None --quiet
echo 'Servicios y cuentas preparados. Revisa Firebase, Firestore, Authentication y el presupuesto antes del despliegue.'
