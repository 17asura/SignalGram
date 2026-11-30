# SignalGram — Inteligência Comportamental de Interações em Instagram Reels

**SignalGram** é uma aplicação web analítica que recolhe e pondera interações reais dos seus amigos no **Instagram** (**Republicações/Reposts**, **Comentários**, **Gostos**, **Partilhas por DM**, **Guardados** e **Replays**) para estimar, em **percentagens de probabilidade**, o que estão a pensar, o que estão a planear nos próximos 30 a 90 dias e quais são os seus interesses emergentes.

> **Regra Estrita de Âmbito:** A aplicação **não contém dados de teste** e **ignora completamente Stories do Instagram** (`reels_tray`, `reels_media`, `story`, `stories`).

---

## Principais Funcionalidades

1. **Motor Probabilístico Comportamental (`O(N)` em Tempo Real)**
   - Ponderação diferenciada por intenção cognitiva:
     - **Republicação (`repost`)**: peso base `4.2×` (sinal determinístico forte)
     - **Partilha por DM (`dm_share`)**: peso base `3.8×`
     - **Guardado (`save`)**: peso base `3.2×`
     - **Comentário (`comment`)**: peso base `2.9×` (sinal verbal determinístico)
     - **Replay (`replay`)**: peso base `2.4×`
     - **Gosto (`like`)**: peso base `1.0×` (sinal complementar)
   - Decaimento temporal exponencial ($\exp(-\Delta t / 35)$) para privilegiar tendências recentes.

2. **Recolha Real e Automatizada (Sem API da Meta)**
   - **Coletor 1 — Extensão Chrome Manifest V3 (`/collectors/chrome-extension/`):** Interceção passiva (`world: "MAIN"`) de `/graphql/query` e `/api/v1/` + recolha agendada via `chrome.alarms` da aba de **Reposts** dos amigos prioritários.
   - **Coletor 2 — Worker Autónomo Playwright (`/collectors/playwright-worker/`):** Contexto persistente Chromium com captura passiva via `page.on('response')`, limites diários anti-bloqueio e modo `--daemon` nativo para PM2 no Linux.
   - **Painel "Fontes de Dados & Recolha" (`Alt+4`):** Gestão de amigos prioritários (`GET/PUT /api/config/targets`), token local (`X-Ingest-Token`) persistido em disco (`.data/signalgram-state.json`) e consola de teste/debug de JSON do DevTools.
   - Consulte também o guia detalhado dos coletores em [`README_COLLECTORS.md`](./README_COLLECTORS.md).

3. **Análise Profunda por IA (`POST /api/analyze`) & Quality of Life**
   - Análise probabilística com Gemini (`GEMINI_API_KEY`) combinando interações reais e notas pessoais por amigo.
   - Paleta de comandos (`Ctrl+K`), atalhos (`Alt+1`..`Alt+4`), comparador de afinidade lado a lado e exportação CSV.

---

## Como Executar em Produção no Linux com PM2 (Sem Erros)

### 1. Pré-requisitos
- **Linux** com **Node.js 22+ ou 24+** (recomendado; compatível também com Node 20 via `tsx`)
- **PM2** instalado globalmente:
  ```bash
  npm install -g pm2
  ```

### 2. Clonar e Instalar Dependências
```bash
git clone <url-do-repositorio> SignalGram
cd SignalGram
npm install
```

### 3. Configurar o Ficheiro `.env` (Atenção à Porta!)
Crie o ficheiro `.env` a partir do modelo:
```bash
cp .env.example .env
nano .env
```

Preencha as variáveis:
```env
# IMPORTANTE: Se já tiver outra app no PM2 a usar a porta 3000 (ex.: EADDRINUSE),
# altere para uma porta livre como 3001 ou 3010:
PORT=3001

# Chave para a análise profunda por IA (opcional para o motor estatístico local):
GEMINI_API_KEY=a_sua_chave_gemini

# Token fixo para autenticar a Extensão Chrome e o Worker Playwright (opcional;
# se ficar vazio, é gerado automaticamente e guardado em .data/signalgram-state.json):
INGEST_LOCAL_TOKEN=o_seu_token_local_seguro

# Segredo para assinar cookies de sessão (opcional; persistido automaticamente se vazio):
SESSION_SECRET=uma_string_aleatoria_com_pelo_menos_32_caracteres
```

### 4. Compilar o Frontend (Passo Obrigatório antes de Produção)
O servidor em modo produção (`NODE_ENV=production`) serve a pasta `dist/`. Execute sempre:
```bash
npm run build
```

### 5. Iniciar com PM2 (`ecosystem.config.cjs`)

**Opção A — Iniciar apenas a Webapp SignalGram (Recomendado se usa a Extensão Chrome):**
```bash
pm2 start ecosystem.config.cjs --only signalgram-web
```

**Opção B — Iniciar Webapp + Worker Autónomo Playwright:**
*(Antes de arrancar o worker, instale as dependências dele e faça o login inicial conforme [`README_COLLECTORS.md`](./README_COLLECTORS.md))*
```bash
pm2 start ecosystem.config.cjs
```

**Opção C — Via scripts npm incluídos no projeto:**
```bash
npm run pm2:start     # Faz `npm run build` e arranca os processos no PM2
npm run pm2:status    # Ver estado dos processos
npm run pm2:logs      # Acompanhar logs em tempo real
npm run pm2:restart   # Reiniciar processos
npm run pm2:stop      # Parar processos
```

### 6. Verificar Saúde e Persistir no Arranque do Linux
```bash
# Confirmar se o servidor está online e sem erros:
pm2 status
pm2 logs signalgram-web --lines 30

# Testar o endpoint de saúde (substitua 3001 pela porta do seu .env):
curl http://localhost:3001/api/health

# Guardar a lista de processos PM2 para arrancar automaticamente após reboot do Linux:
pm2 save
pm2 startup
```
*(Execute o comando `sudo env PATH=...` que o `pm2 startup` imprimir no terminal.)*

---

## Resolução de Problemas Comuns no PM2

| Erro nos Logs do PM2 | Causa | Solução |
|---|---|---|
| `ERR_MODULE_NOT_FOUND: Cannot find module '.../instagramNormalizer'` | Versão antiga do projeto sem extensões `.ts` explícitas nos imports ESM do Node.js 22/24. | Atualize o código (`git pull`), execute `npm run build` e reinicie: `pm2 delete SignalGram && pm2 start ecosystem.config.cjs --only signalgram-web`. |
| `EADDRINUSE: address already in use 0.0.0.0:3000` | Outra aplicação no seu PM2 já está a escutar na porta `3000`. | Defina `PORT=3001` no ficheiro `.env` e faça `pm2 delete signalgram-web && pm2 start ecosystem.config.cjs --only signalgram-web`. |
| `Build not found` no browser | `NODE_ENV=production` foi iniciado sem compilar o frontend. | Execute `npm run build` e depois `pm2 restart signalgram-web`. |
| `signalgram-worker` para em servidores sem ecrã gráfico | Falta de display X11 ou dependências Chromium no Linux. | Instale as bibliotecas do Chromium (`cd collectors/playwright-worker && npx playwright install --with-deps chromium`). Sem `$DISPLAY`, o worker ativa `headless` automaticamente sob PM2. |

---

## Desenvolvimento Local & Testes

```bash
# Servidor de desenvolvimento com Vite (porta 3000):
npm run dev

# Executar testes unitários, validação TypeScript e build:
npx --yes tsx --test src/utils/analyticsEngine.test.ts
npm run lint
npm run build
```

---

## Arquitetura do Projeto

```text
├── ecosystem.config.cjs              # Configuração PM2 para Linux (signalgram-web + signalgram-worker)
├── server.ts                         # Servidor Express ESM (Node 22/24 nativo), persistência .data/ e /api/*
├── collectors/
│   ├── chrome-extension/             # Extensão Chrome Manifest V3 (world: "MAIN" + chrome.alarms)
│   └── playwright-worker/            # Worker autónomo Playwright com modo --daemon para PM2
├── src/
│   ├── App.tsx                       # Estado real (zero dados demo) e sincronização automática
│   ├── components/                   # OverviewView, FriendsView, SignalsView, CollectorsView, Charts, ConnectModal
│   ├── types/analytics.ts            # Contratos TypeScript
│   └── utils/
│       ├── analyticsEngine.ts        # Motor probabilístico O(N) com ponderação Repost > Comentário > Gosto
│       ├── instagramParserConfig.ts  # Caminhos configuráveis de extração JSON + bloqueio estrito de Stories
│       ├── instagramNormalizer.ts    # Normalizador /graphql/query e /api/v1/ com deduplicação
│       └── instagramParser.ts        # Parser de sessão web, JSON, CSV e DM exports
└── README_COLLECTORS.md              # Guia completo de instalação da Extensão Chrome e Worker Playwright
```
