import { loadGithub } from "@/lib/github";
import { localToday } from "@/lib/format";

// Somente leitura para o perfil configurado exclusivamente no servidor (GITHUB_USER).
// Não aceita parâmetros do cliente para impedir abuso como proxy aberto ou enumeração de perfis.
export async function GET() {
  const data = await loadGithub(localToday());
  const status = data.error && data.commits.length === 0 && !data.contributions ? 502 : 200;
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, max-age=60, stale-while-revalidate=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
