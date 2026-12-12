import { Timestamp } from "firebase-admin/firestore";
import { HttpError, requireAccess } from "./errors.js";

export async function provisionUser(db, auth, uid, input) {
  // Auth y Firestore no comparten transacción. Un usuario sin perfil activo
  // nunca tiene acceso. Si falla Firestore, repetir permite recuperar el alta.
  let user;
  try {
    user = await auth.getUserByEmail(input.email);
  } catch (error) {
    if (error.code !== "auth/user-not-found") throw error;
  }
  if (!user) {
    try {
      user = await auth.createUser({
        email: input.email,
        displayName: input.displayName,
      });
    } catch (error) {
      if (error.code !== "auth/email-already-exists") throw error;
      user = await auth.getUserByEmail(input.email);
    }
  }
  const ref = db.collection("users").doc(user.uid);
  await db.runTransaction(async (tx) => {
    const [actor, current, access] = await tx.getAll(
      db.collection("users").doc(uid),
      ref,
      db.doc("system/access"),
    );
    requireAccess(actor.data(), ["admin"]);
    if (current.exists)
      throw new HttpError(
        409,
        "USER_ALREADY_EXISTS",
        "El usuario ya está registrado; edita sus permisos.",
      );
    if (!access.exists)
      throw new HttpError(
        503,
        "ACCESS_NOT_INITIALIZED",
        "Inicializa el administrador.",
      );
    const now = Timestamp.now();
    tx.create(ref, { ...input, active: true, createdAt: now });
    tx.update(access.ref, {
      activeAdmins:
        access.data().activeAdmins + (input.role === "admin" ? 1 : 0),
    });
    tx.create(db.collection("audit").doc(), {
      actorUid: uid,
      targetUid: user.uid,
      action: "USER_CREATED",
      role: input.role,
      occurredAt: now,
    });
  });
  return {
    uid: user.uid,
    message:
      "Usuario registrado. Debe configurar su contraseña desde la pantalla de acceso.",
  };
}
export async function changeUser(db, uid, targetUid, input) {
  await db.runTransaction(async (tx) => {
    const actorRef = db.collection("users").doc(uid);
    const targetRef = db.collection("users").doc(targetUid);
    const [actor, target, access] = await tx.getAll(
      actorRef,
      targetRef,
      db.doc("system/access"),
    );
    requireAccess(actor.data(), ["admin"]);
    if (!target.exists)
      throw new HttpError(404, "USER_NOT_FOUND", "El usuario no existe.");
    if (uid === targetUid && (!input.active || input.role !== "admin"))
      throw new HttpError(
        409,
        "SELF_LOCKOUT",
        "No puedes quitar tu propio acceso de administrador.",
      );
    const before =
      target.data().active && target.data().role === "admin" ? 1 : 0;
    const after = input.active && input.role === "admin" ? 1 : 0;
    const count = access.data()?.activeAdmins + after - before;
    if (!Number.isSafeInteger(count) || count < 1)
      throw new HttpError(
        409,
        "LAST_ADMIN",
        "Debe existir al menos un administrador activo.",
      );
    tx.update(targetRef, input);
    tx.update(access.ref, { activeAdmins: count });
    tx.create(db.collection("audit").doc(), {
      actorUid: uid,
      targetUid,
      action: "USER_ACCESS_UPDATED",
      ...input,
      occurredAt: Timestamp.now(),
    });
  });
}
