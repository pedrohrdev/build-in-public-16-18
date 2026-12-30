import test from "node:test";
import assert from "node:assert/strict";
import {
  isSafeGithubUrl,
  isValidGithubUsername,
  resolveGithubUsername,
  sanitizeErrorMessage,
  sanitizeFirestoreErrorInfo,
  sanitizeFirestorePath,
  sanitizeGithubError,
} from "../lib/security.ts";
import { validatePreferences } from "../lib/preferences.ts";
import { assertValidDayScore } from "../lib/integrity.ts";

/* ------------------------------------------- GitHub username validation */

test("accepts valid GitHub usernames and rejects injection or malformed names", () => {
  for (const valid of ["pedrohrdev", "octocat", "a", "user-123", "A1-b2-C3"]) {
    assert.equal(isValidGithubUsername(valid), true, `should accept ${valid}`);
    assert.equal(resolveGithubUsername(valid), valid);
  }

  assert.equal(resolveGithubUsername(undefined, "pedrohrdev"), "pedrohrdev");
  assert.equal(resolveGithubUsername("   ", "pedrohrdev"), "pedrohrdev");

  for (const invalid of [
    "-leading",
    "trailing-",
    "double--hyphen",
    'octocat") { viewer { email } } #',
    "user/repo",
    "user?admin=1",
    "user name",
    "a".repeat(40),
    "../etc/passwd",
  ]) {
    assert.equal(isValidGithubUsername(invalid), false, `should reject ${invalid}`);
    assert.throws(() => resolveGithubUsername(invalid));
  }
});

/* --------------------------------------------- GitHub URL safety check */

test("only allows https://github.com URLs for commit links", () => {
  assert.equal(isSafeGithubUrl("https://github.com/octocat/hello-world/commit/abc123"), true);
  assert.equal(isSafeGithubUrl("javascript:alert(1)"), false);
  assert.equal(isSafeGithubUrl("data:text/html,<script>alert(1)</script>"), false);
  assert.equal(isSafeGithubUrl("http://github.com/octocat/hello-world"), false);
  assert.equal(isSafeGithubUrl("https://evil.example/github.com/commit/abc"), false);
  assert.equal(isSafeGithubUrl(null), false);
});

/* --------------------------------------- GitHub API error sanitization */

test("sanitizes GitHub upstream errors without leaking internal details or tokens", () => {
  assert.equal(
    sanitizeGithubError(new Error("Limite de buscas do GitHub atingido.")),
    "Limite de buscas do GitHub atingido. Tente novamente em alguns minutos.",
  );
  assert.equal(
    sanitizeGithubError(new Error("Configuração GITHUB_USER inválida.")),
    "A configuração do perfil do GitHub no servidor é inválida.",
  );
  assert.equal(
    sanitizeGithubError(new Error("GitHub respondeu 401.")),
    "O GitHub recusou a consulta no momento. Tente novamente mais tarde.",
  );
  assert.equal(
    sanitizeGithubError(new Error("GitHub respondeu 404.")),
    "Perfil do GitHub não encontrado.",
  );
  const generic = sanitizeGithubError(new Error("EACCES: open /secret/path with ghp_1234567890abcdefghij"));
  assert.equal(generic, "Não foi possível consultar os dados do GitHub no momento.");
  assert.equal(generic.includes("/secret/path"), false);
  assert.equal(generic.includes("ghp_"), false);
});

/* ----------------------------------------- Firestore log sanitization */

test("sanitizes emails, tokens, and tenant UIDs from Firestore error logs", () => {
  assert.equal(sanitizeFirestorePath("users/uid123456/days/2026-10-15"), "users/<uid>/days/2026-10-15");
  assert.equal(sanitizeFirestorePath("users/uid123456/goals/g1/tasks/t1"), "users/<uid>/goals/g1/tasks/t1");
  assert.equal(sanitizeFirestorePath(null), null);

  const msg = sanitizeErrorMessage(
    "Denied for user@example.com with ghp_abcdefghijklmnopqrstuvwxyz123456 and Bearer secretTokenValue999",
  );
  assert.equal(msg.includes("user@example.com"), false);
  assert.equal(msg.includes("ghp_"), false);
  assert.equal(msg.includes("secretTokenValue999"), false);
  assert.equal(msg.includes("[redacted-email]"), true);
  assert.equal(msg.includes("[redacted-token]"), true);

  const info = sanitizeFirestoreErrorInfo({
    error: Object.assign(new Error("Missing permissions for owner@example.com"), { code: "permission-denied" }),
    operationType: "update",
    path: "users/real-uid-999/settings/preferences",
    authenticated: true,
    emailVerified: false,
  });

  assert.equal(info.code, "permission-denied");
  assert.equal(info.path, "users/<uid>/settings/preferences");
  assert.equal(info.operationType, "update");
  assert.deepEqual(info.authContext, { authenticated: true, emailVerified: false });
  assert.equal(JSON.stringify(info).includes("owner@example.com"), false);
  assert.equal(JSON.stringify(info).includes("real-uid-999"), false);
  assert.equal(Object.hasOwn(info, "authInfo"), false);
  assert.equal(Object.hasOwn(info.authContext, "email"), false);
  assert.equal(Object.hasOwn(info.authContext, "providerInfo"), false);
});

/* ------------------------------ Habit & score validation parity checks */

test("rejects malformed habit items beyond index 0 and out-of-range scores", () => {
  assert.throws(() =>
    validatePreferences({
      version: 1,
      name: "Teste",
      github: false,
      habits: [
        { id: "programming", label: "Programação", unit: "min", enabled: true },
        { id: "bad id!", label: "Inválido", unit: "min", enabled: true },
      ],
    }),
  );
  assert.throws(() =>
    validatePreferences({
      version: 1,
      name: "Teste",
      github: false,
      habits: [
        { id: "programming", label: "Programação", unit: "min", enabled: true },
        { id: "custom-x", label: "Inválido", unit: "unknown", enabled: true },
      ],
    }),
  );
  assert.throws(() => assertValidDayScore(11));
  assert.throws(() => assertValidDayScore(-1));
  assert.equal(assertValidDayScore(0), 0);
  assert.equal(assertValidDayScore(10), 10);
});
