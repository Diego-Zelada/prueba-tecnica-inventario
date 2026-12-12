import { parseArgs } from "node:util";
import { getAuth } from "firebase-admin/auth";
import { Timestamp } from "firebase-admin/firestore";
import { database, firebaseApp } from "./common.mjs";
const { values } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
    project: { type: "string" },
  },
});
try {
  const projectId = values.project || process.env.GOOGLE_CLOUD_PROJECT;
  if (!projectId || !values.email || !values.name)
    throw new Error(
      "Uso: node scripts/bootstrap-admin.mjs --project ID --email CORREO --name NOMBRE",
    );
  const db = database(projectId);
  const user = await getAuth(firebaseApp(projectId)).getUserByEmail(
    values.email,
  );
  await db.runTransaction(async (tx) => {
    const accessRef = db.doc("system/access");
    const profileRef = db.collection("users").doc(user.uid);
    const [access, profile] = await tx.getAll(accessRef, profileRef);
    if (access.exists || profile.exists)
      throw new Error(
        "El acceso ya fue inicializado. Usa la administración de usuarios de la aplicación.",
      );
    tx.create(profileRef, {
      email: user.email.toLowerCase(),
      displayName: values.name,
      role: "admin",
      active: true,
      createdAt: Timestamp.now(),
    });
    tx.create(accessRef, { activeAdmins: 1 });
  });
  console.log(
    "Administrador inicializado. Puedes iniciar sesión con su cuenta de Firebase Authentication.",
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
