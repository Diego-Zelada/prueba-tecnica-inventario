import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

export const projectId = process.env.GOOGLE_CLOUD_PROJECT;
if (!projectId) throw new Error("Define GOOGLE_CLOUD_PROJECT.");
if (
  process.env.K_SERVICE &&
  (process.env.FIRESTORE_EMULATOR_HOST ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST)
) {
  throw new Error("No se permiten emuladores en Cloud Run.");
}
const emulator = Boolean(
  process.env.FIRESTORE_EMULATOR_HOST &&
  process.env.FIREBASE_AUTH_EMULATOR_HOST,
);
export const app = initializeApp({
  projectId,
  ...(emulator ? {} : { credential: applicationDefault() }),
});
export const db = getFirestore(app);
export const auth = getAuth(app);
export const testFaultsAllowed =
  emulator &&
  process.env.NODE_ENV === "test" &&
  process.env.ALLOW_TEST_FAULTS === "1" &&
  !process.env.K_SERVICE;
