import { loadGithub } from "@/lib/github";
import { localToday } from "@/lib/format";

// Somente leitura e exclusivamente dados PÚBLICOS do perfil configurado no servidor (GITHUB_USER).
// Não utiliza GITHUB_TOKEN, não retorna contribuições privadas e não aceita parâmetros do cliente.
// Cache + single-flight evitam concorrência redundante na mesma instância (rate limiting distribuído requer borda/infraestrutura).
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
