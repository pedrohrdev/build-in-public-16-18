# Evoluo

Aplicação web pessoal para acompanhamento de hábitos, metas e evolução diária, construída com **Next.js**, **React**, **TypeScript** e **Firebase** (Authentication e Cloud Firestore).

## Estrutura do projeto

```text
evoluo/
├── app/                     # Rotas, layout, estilos globais e API (/api/github)
├── components/              # Componentes de interface e FirebaseProvider
├── lib/                     # Lógica de domínio, integridade de dados e acesso ao Firestore
├── public/                  # Ativos estáticos
├── tests/                   # Testes unitários automatizados (node:test)
├── data/                    # Cache local de execução (ex.: github-cache.json, ignorado no Git)
├── firebase-blueprint.json  # Esquema de dados das coleções Firestore
├── firestore.rules          # Regras de segurança do Firestore
├── security_spec.md         # Invariantes e cenários de segurança
├── eslint.config.mjs        # Configuração unificada (Next.js, TypeScript e Firestore Rules)
├── next.config.ts           # Configuração do Next.js
├── postcss.config.mjs       # Configuração do PostCSS / Tailwind CSS
├── tsconfig.json            # Configuração do TypeScript
└── package.json             # Dependências e scripts principais
```

## Requisitos

- **Bun** (gerenciador de pacotes e lockfile `bun.lock`) ou **Node.js 20+**
- Projeto Firebase configurado em `firebase-applet-config.json` (com Authentication Google e Firestore habilitados)

## Instalação e execução

Na raiz do projeto:

```bash
bun install
bun run dev
```

A aplicação ficará disponível em `http://localhost:3000`.

## Scripts disponíveis

Execute diretamente na raiz:

| Comando | Descrição |
| --- | --- |
| `bun run dev` | Inicia o servidor de desenvolvimento na porta `3000` |
| `bun run build` | Gera o build de produção do Next.js |
| `bun run start` | Inicia o servidor de produção na porta `3000` |
| `bun run lint` | Executa o ESLint no código Next.js/TypeScript e em `firestore.rules` |
| `bun run test` | Executa os testes unitários em `tests/` via `node --test` |

*(Os comandos equivalentes com `npm run ...` / `npm test` também funcionam.)*

## Variáveis de ambiente (opcional)

A integração de commits do GitHub é opcional. Copie `.env.example` para `.env.local` se quiser configurá-la:

```dotenv
GITHUB_USER=
```

- A rota pública `/api/github` consulta **apenas commits de repositórios públicos** e não utiliza `GITHUB_TOKEN` nem retorna contribuições privadas (sujeita ao limite público da API do GitHub).
- O cache da API do GitHub é salvo em `data/github-cache.json` por 30 minutos (pasta ignorada pelo Git).

## Firebase

- Inicialização do SDK: `lib/firebase.ts` (importa `firebase-applet-config.json` da raiz).
- Persistência e operações atômicas: `lib/firestore-store.ts`.
- Esquema de dados e regras: `firebase-blueprint.json` e `firestore.rules`.
- Autenticação: Google Sign-In via `signInWithPopup`.

Após alterar `firestore.rules`, valide com `bun run lint` e publique as regras no seu projeto Firebase (por exemplo, `firebase deploy --only firestore:rules` ou pelo Firebase Console).

## Testes

Os testes em `tests/` rodam totalmente offline usando o runner nativo `node:test`, cobrindo preferências, dashboard, validação de notas (`0–10`), preservação de valores booleanos (`0`), regras de desativação/exclusão de hábitos, planejamento em lotes para exclusão de metas e consistência de progresso:

```bash
npm test
```
