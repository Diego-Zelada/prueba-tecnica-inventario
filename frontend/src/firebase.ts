import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
export const configured = Boolean(
  config.apiKey && config.projectId && config.authDomain && config.appId,
);
export const auth = getAuth(
  initializeApp(
    configured
      ? config
      : {
          apiKey: "not-configured",
          projectId: "not-configured",
          appId: "not-configured",
        },
  ),
);
if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === "true")
  connectAuthEmulator(
    auth,
    import.meta.env.VITE_AUTH_EMULATOR_URL || "http://127.0.0.1:9099",
  );
