import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';

const PORT = 3000;
const SESSION_COOKIE_NAME = 'sinalreel_ig_session';
const STATE_COOKIE_NAME = 'sinalreel_ig_state';
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface InstagramSessionPayload {
  accessToken: string;
  userId: string;
  username: string;
  mediaCount?: number;
  issuedAt: number;
}

function signPayload(payload: object): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySignedPayload<T>(token: string | undefined): T | null {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function setSecureIframeCookie(res: Response, name: string, value: string, maxAgeSeconds: number) {
  const serialized = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`;
  res.append('Set-Cookie', serialized);
}

function clearSecureIframeCookie(res: Response, name: string) {
  const serialized = `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
  res.append('Set-Cookie', serialized);
}

function getAppBaseUrl(req?: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  if (req) {
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto =
      typeof protoHeader === 'string'
        ? protoHeader.split(',')[0].trim()
        : req.protocol || 'http';
    const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
    if (typeof hostHeader === 'string' && hostHeader.trim()) {
      const host = hostHeader.split(',')[0].trim();
      return `${proto}://${host}`;
    }
  }
  return `http://localhost:${PORT}`;
}

function getRedirectUri(req?: Request): string {
  return `${getAppBaseUrl(req)}/auth/callback`;
}

function isInstagramConfigured(): boolean {
  return Boolean(
    process.env.INSTAGRAM_CLIENT_ID?.trim() && process.env.INSTAGRAM_CLIENT_SECRET?.trim()
  );
}

function isSameOriginMutation(req: Request): boolean {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin && host) {
    try {
      const parsed = new URL(origin);
      if (parsed.host === host) return true;
    } catch {
      return false;
    }
  }
  return req.headers['x-requested-with'] === 'XMLHttpRequest';
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/instagram/status', (req, res) => {
    const cookies = parseCookies(req);
    const session = verifySignedPayload<InstagramSessionPayload>(cookies[SESSION_COOKIE_NAME]);
    res.json({
      configured: isInstagramConfigured(),
      connected: Boolean(session),
      redirectUri: getRedirectUri(req),
      user: session
        ? {
            id: session.userId,
            username: session.username,
            mediaCount: session.mediaCount,
            source: 'oauth',
          }
        : undefined,
    });
  });

  app.get('/api/auth/instagram/url', (req, res) => {
    const redirectUri = getRedirectUri(req);
    if (!isInstagramConfigured()) {
      res.status(400).json({
        error: 'INSTAGRAM_NOT_CONFIGURED',
        message:
          'As credenciais INSTAGRAM_CLIENT_ID e INSTAGRAM_CLIENT_SECRET não estão definidas no servidor. Configure-as no painel Secrets para ativar o OAuth oficial do Instagram, ou utilize a Importação Oficial Meta / Captura Web.',
        redirectUri,
      });
      return;
    }

    const state = crypto.randomBytes(16).toString('hex');
    setSecureIframeCookie(res, STATE_COOKIE_NAME, signPayload({ state, ts: Date.now() }), 600);

    const params = new URLSearchParams({
      client_id: process.env.INSTAGRAM_CLIENT_ID!.trim(),
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'instagram_business_basic,instagram_business_manage_comments',
      state,
    });

    const authUrl = `https://www.instagram.com/oauth/authorize?${params.toString()}`;
    res.json({ url: authUrl, redirectUri });
  });

  const handleInstagramCallback = async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const stateParam = typeof req.query.state === 'string' ? req.query.state : '';
    const errorDesc =
      typeof req.query.error_description === 'string'
        ? req.query.error_description
        : typeof req.query.error === 'string'
          ? req.query.error
          : '';

    if (errorDesc) {
      res.status(400).send(`
        <!doctype html>
        <html lang="pt-PT">
          <body style="font-family:sans-serif;padding:32px;color:#0f172a;">
            <h2>Autorização cancelada ou recusada</h2>
            <p>${escapeHtml(errorDesc)}</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_ERROR', error: ${JSON.stringify(errorDesc)} }, '*');
              }
            </script>
          </body>
        </html>
      `);
      return;
    }

    const cookies = parseCookies(req);
    const savedState = verifySignedPayload<{ state: string; ts: number }>(
      cookies[STATE_COOKIE_NAME]
    );
    clearSecureIframeCookie(res, STATE_COOKIE_NAME);

    if (!code || !savedState || savedState.state !== stateParam) {
      res.status(400).send(`
        <!doctype html>
        <html lang="pt-PT">
          <body style="font-family:sans-serif;padding:32px;color:#0f172a;">
            <h2>Falha na validação OAuth</h2>
            <p>O código ou estado de segurança expirou. Feche esta janela e tente novamente.</p>
          </body>
        </html>
      `);
      return;
    }

    try {
      const tokenForm = new URLSearchParams({
        client_id: process.env.INSTAGRAM_CLIENT_ID!.trim(),
        client_secret: process.env.INSTAGRAM_CLIENT_SECRET!.trim(),
        grant_type: 'authorization_code',
        redirect_uri: getRedirectUri(req),
        code,
      });

      const tokenResp = await fetch('https://api.instagram.com/oauth/access_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenForm.toString(),
      });

      const tokenJson = (await tokenResp.json()) as {
        access_token?: string;
        user_id?: string | number;
        error_message?: string;
      };

      if (!tokenResp.ok || !tokenJson.access_token) {
        throw new Error(tokenJson.error_message || 'Erro ao obter token de acesso do Instagram.');
      }

      const profileResp = await fetch(
        `https://graph.instagram.com/me?fields=id,username,media_count&access_token=${encodeURIComponent(
          tokenJson.access_token
        )}`
      );
      const profileJson = (await profileResp.json()) as {
        id?: string;
        username?: string;
        media_count?: number;
      };

      const session: InstagramSessionPayload = {
        accessToken: tokenJson.access_token,
        userId: String(profileJson.id ?? tokenJson.user_id ?? 'ig_user'),
        username: profileJson.username ? `@${profileJson.username}` : '@conta_instagram',
        mediaCount: profileJson.media_count,
        issuedAt: Date.now(),
      };

      setSecureIframeCookie(res, SESSION_COOKIE_NAME, signPayload(session), 60 * 60 * 24);

      res.send(`
        <!doctype html>
        <html lang="pt-PT">
          <body style="font-family:sans-serif;padding:32px;color:#0f172a;">
            <p>Conta Instagram ligada com sucesso. Esta janela fechará automaticamente.</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS' }, '*');
                window.close();
              } else {
                window.location.href = '/';
              }
            </script>
          </body>
        </html>
      `);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido no callback OAuth';
      res.status(500).send(`
        <!doctype html>
        <html lang="pt-PT">
          <body style="font-family:sans-serif;padding:32px;color:#0f172a;">
            <h2>Erro ao concluir ligação ao Instagram</h2>
            <p>${escapeHtml(msg)}</p>
          </body>
        </html>
      `);
    }
  };

  app.get(['/auth/callback', '/auth/callback/'], handleInstagramCallback);

  app.post('/api/auth/instagram/logout', (req, res) => {
    if (!isSameOriginMutation(req)) {
      res.status(403).json({ error: 'Pedido não autorizado.' });
      return;
    }
    clearSecureIframeCookie(res, SESSION_COOKIE_NAME);
    res.json({ ok: true });
  });

  app.get('/api/instagram/reels', async (req, res) => {
    const cookies = parseCookies(req);
    const session = verifySignedPayload<InstagramSessionPayload>(cookies[SESSION_COOKIE_NAME]);
    if (!session) {
      res.status(401).json({ error: 'Conta Instagram não ligada.' });
      return;
    }

    try {
      const fields = [
        'id',
        'caption',
        'media_type',
        'media_product_type',
        'timestamp',
        'permalink',
        'like_count',
        'comments_count',
        'comments.limit(50){id,text,username,timestamp,like_count,replies{id,text,username,timestamp}}',
      ].join(',');

      const mediaUrl = `https://graph.instagram.com/me/media?fields=${encodeURIComponent(
        fields
      )}&limit=50&access_token=${encodeURIComponent(session.accessToken)}`;
      const mediaResp = await fetch(mediaUrl);
      const mediaJson = (await mediaResp.json()) as {
        data?: Array<{
          id: string;
          caption?: string;
          media_type?: string;
          media_product_type?: string;
          timestamp?: string;
          permalink?: string;
          like_count?: number;
          comments_count?: number;
          comments?: {
            data?: Array<{
              id: string;
              text?: string;
              username?: string;
              timestamp?: string;
              like_count?: number;
              replies?: {
                data?: Array<{
                  id: string;
                  text?: string;
                  username?: string;
                  timestamp?: string;
                }>;
              };
            }>;
          };
        }>;
        error?: { message?: string };
      };

      if (!mediaResp.ok || mediaJson.error) {
        res.status(502).json({
          error: mediaJson.error?.message || 'Erro ao consultar Reels na API do Instagram.',
        });
        return;
      }

      const reels = (mediaJson.data ?? []).filter(
        (m) =>
          m.media_type === 'VIDEO' ||
          m.media_type === 'REELS' ||
          m.media_product_type === 'REELS' ||
          Boolean(m.comments?.data?.length)
      );

      res.json({
        username: session.username,
        reelsCount: reels.length,
        rawMedia: reels,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Falha de comunicação com Instagram Graph API.',
      });
    }
  });

  app.post('/api/analyze', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'GEMINI_KEY_MISSING',
        message:
          'A chave GEMINI_API_KEY não está configurada no ambiente do servidor. Configure-a em Settings > Secrets para executar a análise profunda por IA.',
      });
      return;
    }

    const body = req.body as {
      targetName?: unknown;
      targetHandle?: unknown;
      interactions?: unknown;
    };

    if (
      typeof body?.targetName !== 'string' ||
      !body.targetName.trim() ||
      !Array.isArray(body.interactions) ||
      body.interactions.length === 0
    ) {
      res.status(400).json({
        error: 'INVALID_INPUT',
        message: 'São necessários o nome do perfil e pelo menos 1 interação em Reels para análise.',
      });
      return;
    }

    const sanitizedInteractions = body.interactions.slice(0, 40).map((item) => {
      const i = (item ?? {}) as Record<string, unknown>;
      return {
        friend: String(i.friendName ?? ''),
        reelTitle: String(i.reelTitle ?? ''),
        category: String(i.category ?? ''),
        signal: String(i.interactionType ?? ''),
        watchCompletionPct: Number(i.watchCompletionPct ?? 80),
        replayCount: Number(i.replayCount ?? 1),
        commentText: typeof i.commentText === 'string' ? i.commentText : undefined,
        timestamp: String(i.timestamp ?? ''),
      };
    });

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = [
        `Analisa as seguintes interações com Instagram Reels de: ${body.targetName} (${String(
          body.targetHandle ?? ''
        )}).`,
        'Com base nos sinais comportamentais (Partilhas por DM e Guardados têm intenção muito superior a Gostos; Replays e elevada retenção indicam fixação cognitiva; comentários revelam opinião ativa), gera uma estimativa probabilística detalhada em Português Europeu.',
        'Regras:',
        '- Todas as probabilidades (probabilityPct, confidencePct, currentProbabilityPct) devem estar entre 1 e 99.',
        '- growthDeltaPct deve variar entre -40 e 140.',
        '- Sê específico, objetivo e fundamentado nos títulos dos Reels observados.',
        '- Usa apenas categorias válidas: "Viagens & Mudança", "Carreira & Empreendedorismo", "Fitness & Bem-Estar", "Finanças & Imobiliário", "Gastronomia & Lifestyle", "Tecnologia & IA".',
        '',
        `Dados das interações (${sanitizedInteractions.length} registos):`,
        JSON.stringify(sanitizedInteractions),
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'És um analista sénior de inteligência comportamental e padrões de consumo em redes sociais. Responde estritamente no schema JSON pedido em Português de Portugal.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: {
                type: Type.STRING,
                description: 'Síntese analítica objetiva de 2 frases em Português.',
              },
              thoughts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    probabilityPct: { type: Type.INTEGER },
                    confidencePct: { type: Type.INTEGER },
                    category: { type: Type.STRING },
                    evidenceCount: { type: Type.INTEGER },
                    rationale: { type: Type.STRING },
                  },
                  required: [
                    'label',
                    'probabilityPct',
                    'confidencePct',
                    'category',
                    'evidenceCount',
                    'rationale',
                  ],
                },
              },
              plans: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    probabilityPct: { type: Type.INTEGER },
                    confidencePct: { type: Type.INTEGER },
                    category: { type: Type.STRING },
                    evidenceCount: { type: Type.INTEGER },
                    rationale: { type: Type.STRING },
                  },
                  required: [
                    'label',
                    'probabilityPct',
                    'confidencePct',
                    'category',
                    'evidenceCount',
                    'rationale',
                  ],
                },
              },
              emergingInterests: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    topic: { type: Type.STRING },
                    currentProbabilityPct: { type: Type.INTEGER },
                    growthDeltaPct: { type: Type.INTEGER },
                  },
                  required: ['topic', 'currentProbabilityPct', 'growthDeltaPct'],
                },
              },
            },
            required: ['executiveSummary', 'thoughts', 'plans', 'emergingInterests'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      res.json({
        analysis: parsed,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erro ao executar análise de IA com Gemini.';
      res.status(502).json({
        error: 'GEMINI_ANALYSIS_FAILED',
        message,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SinalReel server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
