# SignalGram — Guia de Instalação e Operação dos Coletores (`README_COLLECTORS.md`)

Este documento descreve como configurar e operar os dois coletores reais e automatizados do **SignalGram** para extrair interações dos seus amigos a partir da sua sessão autenticada do Instagram no browser e alimentar o motor probabilístico e de IA da aplicação.

---

## Regra Estrita de Âmbito (Exclusão Total de Stories)

- **Recolhido e analisado:**
  - **Republicações (`repost`)** em Reels e publicações (sinal determinístico de peso máximo: `4.2×`).
  - **Comentários (`comment`)** em Reels e publicações (sinal forte determinístico: `2.9×`).
  - **Gostos (`like`)** em Reels e publicações via contexto social (`facepile_top_likers`, `likers`, `social_context` — sinal complementar: `1.0×`).
  - Metadados completos: legenda (`caption`), áudio (`audioTitle`), hashtags (`#...`), criador original (`creatorUsername`), tipo (`reel` | `post`) e URL (`mediaUrl`).
- **Estritamente ignorado e descartado:**
  - **Stories do Instagram** (`reels_tray`, `reels_media`, `story`, `stories`, `PolarisStoriesV3`). Nenhum coletor abre, clica ou armazena Stories, e o normalizador descarta qualquer objeto de Story antes da ingestão.

---

## 1. Obter o Token Local de Ingestão e Configurar Amigos Monitorizados

1. Inicie a webapp SignalGram (`npm run dev` em `http://localhost:3000`).
2. No menu lateral esquerdo, abra a secção **"Fontes de Dados & Recolha"**.
3. Copie o **Token Local de Autenticação (`X-Ingest-Token`)** apresentado no painel (ou defina um token fixo em `.env` com `INGEST_LOCAL_TOKEN=o_seu_token_seguro`).
4. Na secção **Amigos Prioritários Monitorizados**, adicione os `@usernames` dos seus amigos (10 a 20 perfis recomendados). Esta lista fica disponível para ambos os coletores através do endpoint `GET /api/config/targets`.

---

## 2. Coletor 1 — Extensão Chrome Manifest V3 (`/collectors/chrome-extension/`)

A extensão Chrome funciona em dois modos complementares:
- **Interceção Passiva (`world: "MAIN"`):** Enquanto navega normalmente em `instagram.com`, o `inject.js` clona as respostas JSON de `/graphql/query` e `/api/v1/` (ignorando Stories) e envia-as automaticamente para o SignalGram.
- **Recolha Agendada (`chrome.alarms`):** Verifica periodicamente (1–2x por dia) a aba de **Reposts** dos seus amigos prioritários em segundo plano com pausas aleatórias realistas entre perfis.

### Passo a Passo de Instalação (Modo Developer)

1. Abra o Google Chrome / Brave / Edge e aceda a:
   ```
   chrome://extensions/
   ```
2. Ative o interruptor **"Modo de programador"** (*Developer mode*) no canto superior direito.
3. Clique em **"Carregar expandida"** (*Load unpacked*) e selecione a pasta:
   ```
   /collectors/chrome-extension
   ```
4. Clique no ícone da extensão **SignalGram Collector** na barra do browser:
   - **URL do Backend Local:** `http://localhost:3000`
   - **Token Local (`X-Ingest-Token`):** Cole o token copiado da aba *"Fontes de Dados & Recolha"*.
   - **Recolha Agendada de Reposts:** Mantenha ativado.
   - Clique em **Guardar Config**.
5. Abra `https://www.instagram.com` (com a sua sessão iniciada) ou clique em **Verificar Reposts** no popup da extensão para iniciar uma recolha imediata.

---

## 3. Coletor 2 — Worker Autónomo Playwright (`/collectors/playwright-worker/`)

O worker autónomo permite recolher interações em background mesmo sem ter o seu browser pessoal aberto, reutilizando um perfil Chromium persistente e capturando dados **exclusivamente via `page.on('response')`** (sem parsing frágil de DOM).

### Estratégia em Dois Ritmos e Proteções Anti-Bloqueio

1. **Job 1 — Reposts/Perfis (Determinístico):** Visita os 10–20 perfis prioritários sincronizados via `GET /api/config/targets` (máximo 2x por dia), ativa a aba de Reposts e aguarda com jitter aleatório (9 a 21 segundos entre perfis).
2. **Job 2 — Reels (Oportunista):** Sessões curtas de 3 a 5 minutos (máximo 2x por dia) em `https://www.instagram.com/reels/` com pausas aleatórias de 4 a 15 segundos por vídeo para captar `facepile_top_likers` e comentários de amigos.
3. **Proteções Obrigatórias:**
   - Limites diários rígidos guardados em `.worker-daily-state.json`.
   - Janela horária configurável (por omissão `09h00–23h00`).
   - Proibição total de abrir ou processar `/stories/`, `reels_tray` ou `reels_media`.
   - **Kill-Switch de Segurança:** Paragem imediata com alerta crítico nos logs se detetar redirecionamento para `/accounts/login/`, `/challenge/` ou `/checkpoint/`.

### Passo a Passo de Instalação e Arranque

1. Entre na pasta do worker e instale as dependências:
   ```bash
   cd collectors/playwright-worker
   npm install
   npx playwright install chromium
   ```
2. **Primeiro arranque (Autenticação Persistente):**
   Execute o modo de login para abrir a janela Chromium e iniciar sessão na sua conta do Instagram:
   ```bash
   npm run login
   ```
   *(Após iniciar sessão e ver o feed do Instagram, feche a janela do browser. A sessão fica guardada em `.ig-persistent-profile/`).*

3. **Executar a Recolha Autónoma:**
   Defina o token local e execute o worker:
   ```bash
   INGEST_LOCAL_TOKEN="o_seu_token_aqui" SIGNALGRAM_BACKEND_URL="http://localhost:3000" npm start
   ```
   - Para executar apenas o Job de Reposts/Perfis:
     ```bash
     INGEST_LOCAL_TOKEN="o_seu_token_aqui" npm run job:reposts
     ```
   - Para executar apenas o Job Oportunista de Reels:
     ```bash
     INGEST_LOCAL_TOKEN="o_seu_token_aqui" npm run job:reels
     ```
   - **Em servidores Linux sem ecrã físico (via `Xvfb`):**
     ```bash
     INGEST_LOCAL_TOKEN="o_seu_token_aqui" npm run xvfb:start
     ```

---

## 4. Teste Manual e Debug de Payloads JSON (`instagramParserConfig` + `instagramNormalizer`)

Na aba **"Fontes de Dados & Recolha"** da webapp:
1. Localize a área **" Consola de Teste & Debug do Normalizador (DevTools JSON)"**.
2. Cole qualquer resposta JSON capturada na aba *Network* do DevTools do Instagram (`/graphql/query` ou `/api/v1/`) ou clique em **"Carregar Payload Realista de Exemplo (/graphql/query + /api/v1/)"**.
3. Clique em **"Testar Parser & Ingerir Eventos"** para inspecionar os eventos extraídos (`repost`, `comment`, `like`), confirmar quantos objetos de Stories foram descartados e alimentar imediatamente o motor de previsão da webapp.
