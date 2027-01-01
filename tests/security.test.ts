import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildPublicGithubCommitQuery,
  isPublicGithubCacheEntry,
  isSafeGithubUrl,
  isValidGithubUsername,
  resolveGithubUsername,
  sanitizeErrorMessage,
  sanitizeFirestoreErrorInfo,
  sanitizeFirestorePath,
  sanitizeGithubError,
} from "../lib/security.ts";
import { loadGithub } from "../lib/github.ts";
import { assertNoGoalCycle, assertValidDayScore } from "../lib/integrity.ts";
import { validatePreferences } from "../lib/preferences.ts";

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

/* --------------------------------- Public-only GitHub query & cache key */

test("public commit query enforces is:public and legacy private cache entries are rejected", () => {
  const query = buildPublicGithubCommitQuery("octocat", "2026-01-01", "2026-12-31");
  assert.equal(query, "author:octocat is:public author-date:2026-01-01..2026-12-31");

  // Accepts v3 public cache with null contributions
  assert.equal(
    isPublicGithubCacheEntry({ key: "octocat|2026-12-31|public|v3", contributions: null }, "octocat"),
    true,
  );
  // Rejects legacy auth|v2 cache, non-null contributions, and mismatched user
  assert.equal(
    isPublicGithubCacheEntry({ key: "octocat|2026-12-31|auth|v2", contributions: null }, "octocat"),
    false,
  );
  assert.equal(
    isPublicGithubCacheEntry({ key: "octocat|2026-12-31|public|v3", contributions: { total: 10 } }, "octocat"),
    false,
  );
  assert.equal(
    isPublicGithubCacheEntry({ key: "other|2026-12-31|public|v3", contributions: null }, "octocat"),
    false,
  );
});

test("presence of GITHUB_TOKEN never widens public GitHub API data, never sends Authorization, and uses cache", async () => {
  const cacheFile = path.join(process.cwd(), "data", "github-cache.json");
  const hadCache = fs.existsSync(cacheFile);
  const previousCache = hadCache ? fs.readFileSync(cacheFile, "utf8") : null;
  const previousToken = process.env.GITHUB_TOKEN;
  const previousUser = process.env.GITHUB_USER;
  const originalFetch = globalThis.fetch;

  const seenRequests: { url: string; hasAuth: boolean }[] = [];
  process.env.GITHUB_TOKEN = "ghp_dummyTokenThatMustNeverBeSent123456";
  process.env.GITHUB_USER = "publictestuser";

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const h = new Headers(init?.headers);
    seenRequests.push({ url, hasAuth: h.has("Authorization") });

    if (url.includes("/graphql")) {
      throw new Error("GraphQL must never be called for public endpoint");
    }
    if (url.includes("/users/")) {
      return new Response(JSON.stringify({ created_at: "2026-01-01T00:00:00Z" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        total_count: 2,
        items: [
          {
            sha: "pub-sha-1",
            html_url: "https://github.com/publictestuser/open-repo/commit/pub-sha-1",
            commit: { author: { date: "2026-05-10T10:00:00Z" }, message: "feat: public commit" },
            repository: { full_name: "publictestuser/open-repo", private: false },
          },
          {
            sha: "priv-sha-2",
            html_url: "https://github.com/publictestuser/secret-repo/commit/priv-sha-2",
            commit: { author: { date: "2026-05-10T11:00:00Z" }, message: "secret commit" },
            repository: { full_name: "publictestuser/secret-repo", private: true },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const first = await loadGithub("2026-05-15");
    assert.equal(first.error, null);
    assert.equal(first.user, "publictestuser");
    assert.equal(first.authenticated, false);
    assert.equal(first.contributions, null);
    assert.equal(first.commits.length, 1);
    assert.equal(first.commits[0].sha, "pub-sha-1");
    assert.ok(seenRequests.every((r) => !r.hasAuth), "Authorization header must never be sent");
    assert.ok(seenRequests.some((r) => r.url.includes("is%3Apublic")), "search query must include is:public");
    assert.equal(seenRequests.some((r) => r.url.includes("/graphql")), false);

    // Second call within TTL must hit cache without making extra HTTP calls
    const countAfterFirst = seenRequests.length;
    const second = await loadGithub("2026-05-15");
    assert.equal(second.commits.length, 1);
    assert.equal(seenRequests.length, countAfterFirst);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = previousToken;
    if (previousUser === undefined) delete process.env.GITHUB_USER;
    else process.env.GITHUB_USER = previousUser;
    if (hadCache && previousCache !== null) fs.writeFileSync(cacheFile, previousCache);
    else if (fs.existsSync(cacheFile)) fs.unlinkSync(cacheFile);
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

/* ------------------------------ Goal hierarchy deep cycle protection */

test("rejects self-links, 2-node cycles, deep cycles, missing parents, and excessive depth", async () => {
  const tree = new Map<string, string | null>([
    ["A", null],
    ["B", "A"],
    ["C", "B"],
    ["D", "C"],
  ]);
  const lookup = async (id: string) =>
    tree.has(id) ? { exists: true, parentGoalId: tree.get(id) ?? null } : { exists: false, parentGoalId: null };

  // Valid link: E -> D -> C -> B -> A -> null
  await assert.doesNotReject(() => assertNoGoalCycle("E", "D", lookup));
  // Self-link: A -> A
  await assert.rejects(() => assertNoGoalCycle("A", "A", lookup), /si mesma/);
  // 2-node cycle: A -> B -> A
  await assert.rejects(() => assertNoGoalCycle("A", "B", lookup), /circular/);
  // 3+ node deep cycle: A -> D -> C -> B -> A
  await assert.rejects(() => assertNoGoalCycle("A", "D", lookup), /circular/);
  // Missing parent
  await assert.rejects(() => assertNoGoalCycle("E", "missing", lookup), /não existe mais/);
  // Depth limit exceeded
  await assert.rejects(() => assertNoGoalCycle("E", "D", lookup, 2), /limite máximo/);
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
