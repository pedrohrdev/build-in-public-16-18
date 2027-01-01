// Pure security helpers (no React/Firebase/Node-fs dependencies) for input
// validation, URL checks, and safe error/log sanitization.

const GITHUB_USERNAME_RE = /^(?!.*--)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const TOKEN_RE = /\b(gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{20,}|Bearer\s+[A-Za-z0-9._\-]{12,})\b/gi;
const MAX_ERROR_MESSAGE = 240;

export function isValidGithubUsername(value: unknown): value is string {
  return typeof value === "string" && GITHUB_USERNAME_RE.test(value.trim());
}

export function resolveGithubUsername(raw: string | undefined, fallback = "pedrohrdev"): string {
  const candidate = (raw ?? "").trim();
  if (!candidate) {
    if (!isValidGithubUsername(fallback)) {
      throw new Error("Usuário padrão do GitHub inválido.");
    }
    return fallback;
  }
  if (!isValidGithubUsername(candidate)) {
    throw new Error("Configuração GITHUB_USER inválida.");
  }
  return candidate;
}

export function isSafeGithubUrl(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && parsed.hostname === "github.com";
  } catch {
    return false;
  }
}

export function sanitizeErrorMessage(raw: unknown, maxLength = MAX_ERROR_MESSAGE): string {
  const text = raw instanceof Error ? raw.message : typeof raw === "string" ? raw : "Erro desconhecido.";
  const cleaned = text
    .replace(TOKEN_RE, "[redacted-token]")
    .replace(EMAIL_RE, "[redacted-email]")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "Erro desconhecido.";
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned;
}

export function sanitizeGithubError(error: unknown): string {
  const msg = error instanceof Error ? error.message : "";
  if (msg.includes("Limite de buscas do GitHub")) {
    return "Limite de buscas do GitHub atingido. Tente novamente em alguns minutos.";
  }
  if (msg.includes("GITHUB_USER inválida")) {
    return "A configuração do perfil do GitHub no servidor é inválida.";
  }
  if (msg.includes("401") || msg.includes("403")) {
    return "O GitHub recusou a consulta no momento. Tente novamente mais tarde.";
  }
  if (msg.includes("404")) {
    return "Perfil do GitHub não encontrado.";
  }
  return "Não foi possível consultar os dados do GitHub no momento.";
}

export function buildPublicGithubCommitQuery(user: string, from: string, to: string): string {
  return `author:${user} is:public author-date:${from}..${to}`;
}

export function isPublicGithubCacheEntry(
  cached: { key?: unknown; contributions?: unknown } | null | undefined,
  user: string,
): boolean {
  if (!cached || typeof cached.key !== "string") return false;
  const parts = cached.key.split("|");
  return parts.length === 4 && parts[0] === user && parts[2] === "public" && parts[3] === "v3" && cached.contributions === null;
}

export function sanitizeFirestorePath(path: string | null): string | null {
  if (!path) return null;
  // Mask user ID segment so logs preserve collection structure without exposing tenant UIDs.
  return path.replace(/^users\/[^/]+/, "users/<uid>");
}

export type SanitizedFirestoreErrorInfo = {
  code: string;
  message: string;
  operationType: string;
  path: string | null;
  authContext: {
    authenticated: boolean;
    emailVerified: boolean;
  };
};

export function sanitizeFirestoreErrorInfo(params: {
  error: unknown;
  operationType: string;
  path: string | null;
  authenticated: boolean;
  emailVerified: boolean;
}): SanitizedFirestoreErrorInfo {
  const code =
    params.error && typeof params.error === "object" && "code" in params.error && typeof params.error.code === "string"
      ? params.error.code.slice(0, 64)
      : "unknown";
  return {
    code,
    message: sanitizeErrorMessage(params.error),
    operationType: params.operationType,
    path: sanitizeFirestorePath(params.path),
    authContext: {
      authenticated: Boolean(params.authenticated),
      emailVerified: Boolean(params.emailVerified),
    },
  };
}
