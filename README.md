# SignalGram — Inteligência Comportamental de Interações em Instagram Reels

**SignalGram** é uma aplicação web analítica que correlaciona e pondera as interações dos seus amigos com **Reels do Instagram** (partilhas por DM, guardados, replays, comentários e gostos) para estimar, em **percentagens de probabilidade**, o que estão a pensar, o que estão a planear nos próximos 30 a 90 dias e quais são os seus interesses emergentes.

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

2. **Ligação Direta à Sessão do Browser (Sem Depender da API da Meta — Zero Dados de Teste)**
   A aplicação **não contém dados de teste nem perfis de demonstração** — apenas são apresentados dados reais da conta que iniciou sessão no Instagram:
   - **Método Principal A — Ponte Direta no Browser (`window.opener.postMessage` + `/api/v1/direct_v2/inbox/`)**:
     Abre o `instagram.com` onde já tem sessão iniciada no seu navegador e executa o conector direto que lê os Reels partilhados, comentários, reações e gostos de todos os seus amigos diretamente da sessão autenticada do browser e transmite-os automaticamente para o **SignalGram**.
   - **Método Principal B — Ligação Contínua de Sessão do Browser (`/api/instagram/web-session/connect` & `/sync`)**:
     Conecta o cookie de sessão (`sessionid`) da sua sessão ativa no navegador através de um túnel seguro no servidor (`HttpOnly; Secure; SameSite=None; Partitioned`) para sincronizar continuamente `direct_v2/inbox` e `feed/reels_tray` sem necessitar de chaves da API de programador da Meta.
   - **Método Complementar — Ficheiros JSON/CSV (`messages/inbox/*/message_1.json`) & OAuth Opcional**:
     Permite também arrastar ficheiros `message_1.json` ou usar OAuth da Meta apenas como alternativa secundária opcional.

3. **Suposições Automáticas & Análise Profunda por IA (Server-Side Gemini API)**
   - **Síntese Automática de Suposições**: Assim que um amigo real é sincronizado, o motor cruza os Reels partilhados, comentários verbais, gostos e retenção para gerar automaticamente suposições probabilísticas sobre o que essa pessoa está a pensar e a planear.
   - **Análise Profunda com Contexto Pessoal (`POST /api/analyze`)**: Combina os sinais de Reels com a nota/contexto pessoal que sabe sobre cada amigo para gerar hipóteses calibradas em percentagem.

4. **Funcionalidades Quality of Life (QoL)**
   - **Paleta de Comandos Rápida (`Ctrl+K` / `Cmd+K`)**: Pesquisa instantânea de amigos reais, salto direto para perfis, execução de análise IA, filtros temporais (`7d`, `30d`, `90d`) e exportação CSV.
   - **Atalhos de Teclado Globais**: `Ctrl+K` (Comandos), `Alt+1` (Visão Geral), `Alt+2` (Amigos e Perfis), `Alt+3` (Sinais de Reels), `Esc` (Fechar janelas).
   - **Comparador de Afinidade Lado a Lado**: Compare dois amigos no painel *Amigos e Perfis* para calcular o **Índice de Sintonia (%)** e identificar sobreposições para viagens, projetos ou eventos conjuntos.
   - **Notas Pessoais & Memória Local (`localStorage`)**: Todas as notas por amigo, interações reais sincronizadas e análises de IA ficam guardadas localmente entre sessões.

---

## Arquitetura & Stack Tecnológica

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, gráficos SVG vetoriais otimizados com `React.memo` e animações `transform`/`opacity` no compositor (`<= 180ms`).
- **Backend**: Node.js + Express (`server.ts`), sincronização direta da sessão Instagram Web (`/api/instagram/web-session/*`), cookies de sessão assinados via HMAC-SHA256 (`SameSite=None; Secure; Partitioned`) e Google GenAI SDK (`@google/genai`).
- **Testes Unitários**: Node.js built-in test runner (`node:test` + `node:assert/strict`) executado via `tsx`.

```text
├── server.ts                         # Servidor Express: Sessão Web Instagram, OAuth opcional e rota /api/analyze
├── src/
│   ├── App.tsx                       # Estado real (zero dados demo), ponte postMessage e atalhos globais
│   ├── components/
│   │   ├── Charts.tsx                # Radar probabilístico, série temporal 4 semanas, matriz e heatmap
│   │   ├── CommandPalette.tsx        # Paleta de comandos e pesquisa rápida (Ctrl+K)
│   │   ├── ConnectModal.tsx          # Ligação Direta à Sessão do Browser (Principal) + Importação + OAuth opcional
│   │   ├── FriendsView.tsx           # Dossier individual, suposições automáticas, Comparador e Notas
│   │   ├── OverviewView.tsx          # Ecrã de ligação inicial (sem dados de teste), KPIs, gráficos e tabela
│   │   └── SignalsView.tsx           # Registo com auto-categorização, filtros, paginação e exportação CSV
│   ├── types/
│   │   └── analytics.ts              # Contratos TypeScript do modelo probabilístico
│   └── utils/
│       ├── analyticsEngine.ts        # Motor matemático O(N), suposições automáticas e exportadores CSV/Texto
│       ├── analyticsEngine.test.ts   # Suite de testes unitários determinísticos
│       └── instagramParser.ts        # Parser de sessão Instagram Web (direct_v2/inbox, feed, DM JSON, CSV)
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
4. No **SignalGram**, clique em **Ligar Instagram**, selecione um ou vários ficheiros `message_1.json` em simultâneo e clique em **Processar e Analisar Dados**.
