// Busca exclusivamente commits PÚBLICOS do perfil configurado no servidor.
// Não utiliza GITHUB_TOKEN nem retorna contribuições privadas na rota pública.
import fs from "node:fs";
import path from "node:path";

import {
  buildPublicGithubCommitQuery,
  isPublicGithubCacheEntry,
  isSafeGithubUrl,
  resolveGithubUsername,
  sanitizeGithubError,
} from "./security.ts";

const TTL = 30 * 60 * 1000; // 30 min
const CACHE_FILE = path.join(process.cwd(), "data", "github-cache.json");
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function getConfiguredGithubUser(): string {
  return resolveGithubUsername(process.env.GITHUB_USER, "pedrohrdev");
}

export type Commit = {
  sha: string;
  date: string; // YYYY-MM-DD no fuso do autor
  time: string; // HH:MM
  repo: string; // dono/nome
  message: string; // primeira linha
  url: string;
};

// Mantido apenas como tipo de compatibilidade para a UI; a rota pública sempre retorna contributions: null.
export type Contributions = {
  days: { date: string; count: number }[];
  total: number;
  lastYear: number;
  commits: number;
  pullRequests: number;
  issues: number;
  reviews: number;
  repositories: number;
  restricted: number;
};

export type GithubData = {
  user: string;
  createdAt: string | null;
  contributions: Contributions | null;
  commits: Commit[];
  fetchedAt: string | null;
  error: string | null;
  authenticated: boolean;
};

type Cache = {
  key: string;
  fetchedAt: string;
  commits: Commit[];
  createdAt: string | null;
  contributions: null;
};

let memory: Cache | null = null;
let inflight: Promise<GithubData> | null = null;

type SearchItem = {
  sha: string;
  html_url: string;
  commit: { author: { date: string }; message: string };
  repository: { full_name: string; private?: boolean };
};

const PUBLIC_HEADERS = {
  Accept: "application/vnd.github+json",
  "User-Agent": "evoluo",
};

async function accountCreatedAt(user: string): Promise<string> {
  const res = await fetch(`https://api.github.com/users/${encodeURIComponent(user)}`, {
    headers: PUBLIC_HEADERS,
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`GitHub respondeu ${res.status} ao buscar o perfil.`);
  const created = ((await res.json()) as { created_at?: unknown }).created_at;
  const iso = typeof created === "string" ? created.slice(0, 10) : "";
  if (!ISO_DATE_RE.test(iso)) throw new Error("Data de criação do perfil inválida.");
  return iso;
}

async function searchPage(user: string, from: string, to: string, page: number) {
  const q = encodeURIComponent(buildPublicGithubCommitQuery(user, from, to));
  const res = await fetch(`https://api.github.com/search/commits?q=${q}&sort=author-date&order=desc&per_page=100&page=${page}`, {
    headers: PUBLIC_HEADERS,
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (res.status === 403 || res.status === 429) {
    throw new Error("Limite de buscas do GitHub atingido. Tente de novo em alguns minutos.");
  }
  if (!res.ok) throw new Error(`GitHub respondeu ${res.status}.`);
  return (await res.json()) as { total_count: number; items: SearchItem[] };
}

// A busca devolve no máximo 1000 resultados por consulta: se passar disso, divide o período ao meio.
async function fetchRange(user: string, from: string, to: string): Promise<SearchItem[]> {
  const first = await searchPage(user, from, to, 1);
  if (first.total_count > 1000 && from < to) {
    const mid = new Date((Date.parse(from) + Date.parse(to)) / 2).toISOString().slice(0, 10);
    const next = new Date(Date.parse(mid) + 86400000).toISOString().slice(0, 10);
    return [...(await fetchRange(user, from, mid)), ...(await fetchRange(user, next, to))];
  }
  const items = [...first.items];
  const pages = Math.min(10, Math.ceil(first.total_count / 100));
  for (let p = 2; p <= pages; p++) items.push(...(await searchPage(user, from, to, p)).items);
  return items;
}

function toCommit(i: SearchItem): Commit {
  const iso = i.commit.author.date;
  return {
    sha: i.sha,
    date: iso.slice(0, 10),
    time: iso.slice(11, 16),
    repo: i.repository.full_name,
    message: i.commit.message.split("\n")[0],
    url: isSafeGithubUrl(i.html_url) ? i.html_url : "https://github.com",
  };
}

function readDisk(): Cache | null {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) as Cache;
  } catch {
    return null;
  }
}

export async function loadGithub(until: string): Promise<GithubData> {
  let user: string;
  try {
    user = getConfiguredGithubUser();
  } catch (e) {
    return {
      user: "",
      createdAt: null,
      contributions: null,
      commits: [],
      fetchedAt: null,
      error: sanitizeGithubError(e),
      authenticated: false,
    };
  }

  const safeUntil = ISO_DATE_RE.test(until) ? until : new Date().toISOString().slice(0, 10);
  const key = `${user}|${safeUntil}|public|v3`;
  const rawCached = memory?.key === key ? memory : readDisk();
  const cached = isPublicGithubCacheEntry(rawCached, user) ? rawCached : null;
  const fresh = cached?.key === key && Date.now() - Date.parse(cached.fetchedAt) < TTL;
  const base = { user, authenticated: false };
  if (fresh && cached) return { ...base, ...pick(cached), error: null };

  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const createdAt = await accountCreatedAt(user);
      const items = await fetchRange(user, createdAt, safeUntil);
      const seen = new Set<string>();
      const commits = items
        .filter((i) => i.repository?.private !== true && !seen.has(i.sha) && seen.add(i.sha))
        .map(toCommit)
        .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
      memory = { key, fetchedAt: new Date().toISOString(), commits, createdAt, contributions: null };
      try {
        fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
        fs.writeFileSync(CACHE_FILE, JSON.stringify(memory));
      } catch {
        // Read-only filesystem in serverless deployments: keep memory cache only.
      }
      return { ...base, ...pick(memory), error: null };
    } catch (e) {
      // Falhou (sem internet, limite do GitHub...): reutiliza apenas cache público anterior válido.
      return {
        ...base,
        ...(cached ? pick(cached) : { commits: [], fetchedAt: null, createdAt: null, contributions: null }),
        error: sanitizeGithubError(e),
      };
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

const pick = (c: Cache) => ({
  commits: c.commits,
  fetchedAt: c.fetchedAt,
  createdAt: c.createdAt,
  contributions: null,
});
