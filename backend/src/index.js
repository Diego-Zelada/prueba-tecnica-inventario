import { db, auth, projectId, testFaultsAllowed } from "./firebase.js";
import { createApp } from "./app.js";

const port = Number(process.env.PORT || 8080);
const server = createApp({ db, auth, projectId, testFaultsAllowed }).listen(
  port,
  "0.0.0.0",
  () => {
    console.log(
      JSON.stringify({ severity: "INFO", event: "listening", port, projectId }),
    );
  },
);
process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 9000).unref();
});
