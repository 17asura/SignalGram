# SinalReel — Inteligência Comportamental de Interações em Instagram Reels

**SinalReel** é uma aplicação web analítica que correlaciona e pondera as interações dos seus amigos com **Reels do Instagram** (partilhas por DM, guardados, replays, comentários e gostos) para estimar, em **percentagens de probabilidade**, o que estão a pensar, o que estão a planear nos próximos 30 a 90 dias e quais são os seus interesses emergentes.

---

## Principais Funcionalidades

1. **Motor Probabilístico Comportamental (`O(N)` em Tempo Real)**
   - Ponderação diferenciada por intenção cognitiva:
     - **Partilha por DM (`dm_share`)**: peso base `3.8×` (sinal máximo de intenção social e planeamento conjunto)
     - **Guardado (`save`)**: peso base `3.2×` (sinal de utilidade futura e referência ativa)
     - **Replay (`replay`)**: peso base `2.4×` (sinal de fixação cognitiva)
     - **Comentário (`comment`)**: peso base `2.1×` (sinal de opinião pública/ativa)
     - **Gosto (`like`)**: peso base `1.0×` (sinal passivo)
   - Multiplicador de retenção de visualização (`watchCompletionPct` até `1.32×`) e bónus de repetição (`replayCount`).
   - Decaimento temporal exponencial ($\exp(-\Delta t / 35)$) para privilegiar mudanças recentes de comportamento.

2. **Ingestão Multi-Canal do Instagram (Os 3 Métodos Mais Favoráveis na Web)**
   Por políticas de privacidade da Meta, nenhuma API pública lista gostos privados de terceiros em Reels alheios. O **SinalReel** combina os **3 métodos legais e técnicos mais eficazes da web** para obter visibilidade completa sobre as interações dos amigos:
   - **Canal 1 — Instagram Graph API OAuth 2.0 (`/api/auth/instagram/*` & `/api/instagram/reels`)**:
     Liga a sua conta Instagram e sincroniza automaticamente os seus Reels, comentários de amigos, respostas em threads (`replies`) e classificação temática automática.
   - **Canal 2 — Exportação Oficial de DMs e Atividade Meta (`messages/inbox/*/message_1.json`)**:
     90% das partilhas de Reels entre amigos acontecem nas Mensagens Diretas (DMs). O parser nativo suporta o carregamento múltiplo de ficheiros `message_1.json` da exportação oficial da Meta (*Accounts Center > Download Your Information > JSON*), extraindo `share.link`, `share.share_text`, `reactions` e reparando automaticamente a codificação UTF-8 (*mojibake* Latin-1 da Meta). Também suporta `liked_posts.json`, `saved_posts.json` e `reels_comments.json`.
   - **Canal 3 — Captura Rápida Web (`Smart Paste` & `Bookmarklet Extrator`)**:
     Permite colar diretamente linhas com `@handle + link do Reel + descrição` ou executar o Bookmarklet JS diretamente em `instagram.com/direct/` para copiar os Reels partilhados na conversa para a área de transferência num clique.

3. **Análise Profunda por IA (Server-Side Gemini API)**
   - Rota backend segura (`POST /api/analyze`) com schema JSON estruturado que gera sínteses executivas, hipóteses de pensamento, planos a 30–90 dias e deltas de crescimento temático.

4. **Funcionalidades Quality of Life (QoL)**
   - **Paleta de Comandos Rápida (`Ctrl+K` / `Cmd+K`)**: Pesquisa instantânea de amigos, salto direto para perfis, execução de análise IA, filtros temporais (`7d`, `30d`, `90d`) e exportação CSV.
   - **Atalhos de Teclado Globais**: `Ctrl+K` (Comandos), `Alt+1` (Visão Geral), `Alt+2` (Amigos e Perfis), `Alt+3` (Sinais de Reels), `Esc` (Fechar janelas).
   - **Comparador de Afinidade Lado a Lado**: Compare dois amigos no painel *Amigos e Perfis* para calcular o **Índice de Sintonia (%)** e identificar sobreposições para viagens, projetos ou eventos conjuntos.
   - **Simulador Rápido "What-If"**: Injete um sinal num perfil específico e observe a variação imediata nas barras de probabilidade.
   - **Notas Pessoais & Memória Local (`localStorage`)**: Todas as notas por amigo, interações importadas e análises de IA ficam guardadas localmente entre sessões.
   - **Auto-Categorização Inteligente & Exportação CSV / Dossier**: Deteção automática do tema ao escrever o título de um Reel, ordenação multi-coluna e cópia de resumo executivo num clique.

---

## Arquitetura & Stack Tecnológica

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, gráficos SVG vetoriais otimizados com `React.memo` e animações `transform`/`opacity` no compositor (`<= 180ms`).
- **Backend**: Node.js + Express (`server.ts`), cookies de sessão assinados via HMAC-SHA256 (`SameSite=None; Secure; Partitioned` compatíveis com iframe), integração Instagram Graph API e Google GenAI SDK (`@google/genai`).
- **Testes Unitários**: Node.js built-in test runner (`node:test` + `node:assert/strict`) executado via `tsx`.

```text
├── server.ts                         # Servidor Express: OAuth Instagram, Graph API proxy e rota /api/analyze
├── src/
│   ├── App.tsx                       # Gestão de estado persistente, atalhos globais e layout principal
│   ├── components/
│   │   ├── Charts.tsx                # Radar probabilístico, série temporal 4 semanas, matriz e heatmap
│   │   ├── CommandPalette.tsx        # Paleta de comandos e pesquisa rápida (Ctrl+K)
│   │   ├── ConnectModal.tsx          # Hub multi-canal: OAuth, DMs Meta (message_1.json) e Bookmarklet
│   │   ├── FriendsView.tsx           # Dossier individual, Comparador de Afinidade, Notas e Simulador
│   │   ├── OverviewView.tsx          # KPIs, gráficos principais e tabela ordenável por probabilidade
│   │   └── SignalsView.tsx           # Registo com auto-categorização, filtros, paginação e exportação CSV
│   ├── data/
│   │   └── seedData.ts               # Conjunto de dados realista de demonstração (6 perfis, 40 interações)
│   ├── types/
│   │   └── analytics.ts              # Contratos TypeScript do modelo probabilístico
│   └── utils/
│       ├── analyticsEngine.ts        # Motor matemático O(N), pesos, decaimento e exportadores CSV/Texto
│       ├── analyticsEngine.test.ts   # Suite de testes unitários determinísticos
│       └── instagramParser.ts        # Parser multi-formato (Meta DM JSON, Mojibake fix, CSV, Smart Paste)
```

---

## Configuração e Execução Local

### 1. Pré-requisitos
- Node.js 20+
- Conta Meta for Developers (opcional, apenas para OAuth em tempo real)

### 2. Instalação
```bash
npm install
```

### 3. Variáveis de Ambiente
Copie o ficheiro `.env.example` para `.env`:
```bash
cp .env.example .env
```

Preencha as variáveis conforme necessário:
```env
INSTAGRAM_CLIENT_ID=o_seu_client_id_instagram
INSTAGRAM_CLIENT_SECRET=o_seu_client_secret_instagram
GEMINI_API_KEY=a_sua_chave_gemini
```

> **Nota sobre OAuth do Instagram**: No painel [Meta for Developers](https://developers.facebook.com/apps/), adicione o URL de Callback apresentado no modal **"Ligar Instagram"** da aplicação (ex.: `http://localhost:3000/auth/callback` em desenvolvimento local ou o domínio `.run.app/auth/callback` em cloud).

### 4. Executar em Desenvolvimento
```bash
npm run dev
```
A aplicação ficará disponível em `http://localhost:3000`.

### 5. Executar Testes Unitários e Validação de Tipos
```bash
npx --yes tsx --test src/utils/analyticsEngine.test.ts
npm run lint
npm run build
```

---

## Como Importar Todas as Interações dos Amigos a partir da Exportação Oficial da Meta

1. No Instagram (Web ou App), aceda a **Centro de Contas > As tuas informações e permissões > Descarregar as tuas informações**.
2. Escolha **Algumas das tuas informações**, selecione **Mensagens** (e opcionalmente *Gostos*, *Guardados* e *Comentários*) no formato **JSON**.
3. Depois de descarregar o arquivo ZIP, extraia os ficheiros `your_instagram_activity/messages/inbox/<nome_do_amigo>/message_1.json`.
4. No **SinalReel**, clique em **Ligar Instagram**, selecione um ou vários ficheiros `message_1.json` em simultâneo e clique em **Processar e Analisar Dados**.
