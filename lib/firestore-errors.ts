"use client";

import { auth } from "./firebase";
import { sanitizeFirestoreErrorInfo, type SanitizedFirestoreErrorInfo } from "./security";

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export type FirestoreErrorInfo = SanitizedFirestoreErrorInfo;

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo = sanitizeFirestoreErrorInfo({
    error,
    operationType,
    path,
    authenticated: Boolean(auth.currentUser),
    emailVerified: Boolean(auth.currentUser?.emailVerified),
  });
  console.error("Firestore Error:", errInfo);
  throw new Error(JSON.stringify(errInfo));
}
