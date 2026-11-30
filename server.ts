import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import type { FriendProfile, ReelInteraction, TargetFriendConfig } from './src/types/analytics.ts';
import {
  convertNormalizedEventsToInteractions,
  mergeFriendProfiles,
  normalizeInstagramPayload,
  type CollectorSource,
  type NormalizedInstagramEvent,
} from './src/utils/instagramNormalizer.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_COOKIE_NAME = 'sinalreel_ig_session';
const WEB_SESSION_COOKIE_NAME = 'sinalreel_ig_websession';
const STATE_COOKIE_NAME = 'sinalreel_ig_state';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const PERSISTENT_STATE_FILE = path.join(DATA_DIR, 'signalgram-state.json');

interface PersistedServerState {
  localIngestToken?: string;
  sessionSecret?: string;
  targetFriends?: TargetFriendConfig[];
  storedEvents?: NormalizedInstagramEvent[];
  storedInteractions?: ReelInteraction[];
  storedFriends?: FriendProfile[];
  lastSyncAt?: string | null;
  lastSource?: CollectorSource | null;
  storiesDiscardedTotal?: number;
  duplicatesSkippedTotal?: number;
}

function loadPersistedServerState(): PersistedServerState {
  try {
    if (!fs.existsSync(PERSISTENT_STATE_FILE)) return {};
    const raw = fs.readFileSync(PERSISTENT_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as PersistedServerState;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const initialPersistedState = loadPersistedServerState();

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : initialPersistedState.sessionSecret && initialPersistedState.sessionSecret.length >= 32
      ? initialPersistedState.sessionSecret
      : crypto.randomBytes(32).toString('hex');

const localIngestToken =
  process.env.INGEST_LOCAL_TOKEN && process.env.INGEST_LOCAL_TOKEN.trim().length >= 8
    ? process.env.INGEST_LOCAL_TOKEN.trim()
    : initialPersistedState.localIngestToken &&
        initialPersistedState.localIngestToken.trim().length >= 8
      ? initialPersistedState.localIngestToken.trim()
      : `sg_local_${crypto.randomBytes(12).toString('hex')}`;

const IG_WEB_APP_ID = '936619743392459';
const IG_MOBILE_APP_ID = '1217981644879628';
const IG_WEB_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IG_MOBILE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 331.0.0.32.92 (iPhone15,2; iOS 17_5; pt_PT; pt; scale=3.00; 1179x2556; 595163161)';

interface InstagramSessionPayload {
  accessToken: string;
  userId: string;
  username: string;
  mediaCount?: number;
  issuedAt: number;
}

interface InstagramBrowserSessionPayload {
  sessionId: string;
  csrfToken?: string;
  dsUserId?: string;
  username: string;
  fullName?: string;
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

function verifyIngestTokenOrSameOrigin(req: Request): boolean {
  const headerToken =
    typeof req.headers['x-ingest-token'] === 'string'
      ? req.headers['x-ingest-token'].trim()
      : typeof req.headers.authorization === 'string' &&
          req.headers.authorization.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : '';

  if (headerToken && localIngestToken) {
    const bufA = Buffer.from(headerToken);
    const bufB = Buffer.from(localIngestToken);
    if (bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)) {
      return true;
    }
  }
  return isSameOriginMutation(req);
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeCookieToken(val: string): string {
  return val.replace(/[\r\n;]/g, '').trim();
}

function extractInstagramWebCookies(rawInput: string): {
  sessionId: string;
  csrfToken: string;
  dsUserId?: string;
} | null {
  const cleaned = rawInput.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return null;

  const fallbackCsrf = crypto.randomBytes(16).toString('hex');

  if (cleaned.includes('sessionid=')) {
    const map: Record<string, string> = {};
    for (const part of cleaned.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const k = part.slice(0, idx).trim();
      const v = sanitizeCookieToken(part.slice(idx + 1));
      if (k && v) map[k] = v;
    }
    if (!map.sessionid || map.sessionid.length < 8) return null;
    let dsId = map.ds_user_id;
    if (!dsId) {
      try {
        const prefix = decodeURIComponent(map.sessionid).split(':')[0];
        if (/^\d+$/.test(prefix)) dsId = prefix;
      } catch {
        // Ignore
      }
    }
    return {
      sessionId: map.sessionid,
      csrfToken: map.csrftoken || fallbackCsrf,
      dsUserId: dsId,
    };
  }

  const singleToken = sanitizeCookieToken(cleaned);
  if (singleToken.length < 8 || /\s/.test(singleToken)) {
    return null;
  }
  let dsId: string | undefined;
  try {
    const decodedPrefix = decodeURIComponent(singleToken).split(':')[0];
    if (/^\d+$/.test(decodedPrefix)) dsId = decodedPrefix;
  } catch {
    // Ignore decode error
  }
  return {
    sessionId: singleToken,
    csrfToken: fallbackCsrf,
    dsUserId: dsId,
  };
}

function buildIgCookieHeader(session: {
  sessionId: string;
  csrfToken?: string;
  dsUserId?: string;
}): string {
  const csrf = session.csrfToken || 'signalgramcsrf';
  const parts = [`sessionid=${session.sessionId}`, `csrftoken=${csrf}`];
  if (session.dsUserId) parts.push(`ds_user_id=${session.dsUserId}`);
  return parts.join('; ');
}

function buildIgHeaders(
  session: { sessionId: string; csrfToken?: string; dsUserId?: string },
  useMobileProfile = false
): Record<string, string> {
  const csrf = session.csrfToken || 'signalgramcsrf';
  return {
    Cookie: buildIgCookieHeader({ ...session, csrfToken: csrf }),
    'X-IG-App-ID': useMobileProfile ? IG_MOBILE_APP_ID : IG_WEB_APP_ID,
    'X-ASBD-ID': '129477',
    'X-IG-WWW-Claim': '0',
    'X-CSRFToken': csrf,
    'X-Requested-With': 'XMLHttpRequest',
    'User-Agent': useMobileProfile ? IG_MOBILE_USER_AGENT : IG_WEB_USER_AGENT,
    Accept: '*/*',
    'Accept-Language': 'pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    Referer: 'https://www.instagram.com/',
    Origin: 'https://www.instagram.com',
  };
}

async function tryFetchIgJson(
  pathOrUrl: string,
  session: { sessionId: string; csrfToken?: string; dsUserId?: string }
): Promise<Record<string, unknown> | null> {
  // Proibição estrita de endpoints de Stories
  if (/reels_tray|reels_media|\/stories\//i.test(pathOrUrl)) {
    return null;
  }

  const candidateUrls = pathOrUrl.startsWith('http')
    ? [pathOrUrl]
    : [
        `https://i.instagram.com${pathOrUrl}`,
        `https://www.instagram.com${pathOrUrl}`,
      ];

  for (const [idx, url] of candidateUrls.entries()) {
    for (const mobileMode of [idx === 0, !idx]) {
      try {
        const resp = await fetch(url, {
          headers: buildIgHeaders(session, mobileMode),
        });
        const ct = resp.headers.get('content-type') || '';
        if (resp.ok && ct.includes('application/json')) {
          return (await resp.json()) as Record<string, unknown>;
        }
      } catch {
        // Continue to next candidate
      }
    }
  }
  return null;
}

/**
 * Queries Instagram using the user's sessionid across non-Story endpoints:
 * - Current user info & following friends (`/api/v1/friendships/{dsUserId}/following/`)
 * - Friend Reels, reposts, likes & comments (`/api/v1/feed/user/{friendPk}/` and `/api/v1/feed/timeline/`)
 * - Direct inbox shared Reels (`/api/v1/direct_v2/inbox/`)
 * Strictly excludes Stories (`reels_tray`, `reels_media`).
 */
async function fetchInstagramSessionBundle(session: {
  sessionId: string;
  csrfToken?: string;
  dsUserId?: string;
}): Promise<{
  authenticated: boolean;
  username: string;
  fullName?: string;
  dsUserId?: string;
  bundlePayload: Record<string, unknown>;
}> {
  let dsUserId = session.dsUserId;
  let username = dsUserId ? `@ig_${dsUserId}` : '@sessao.instagram';
  let fullName: string | undefined;
  let anyEndpointSucceeded = false;

  const bundlePayload: Record<string, unknown> = {
    following_users: [] as unknown[],
    friend_feeds: [] as unknown[],
    feed_items: [] as unknown[],
    items: [] as unknown[],
    inbox: undefined as unknown,
  };

  // 1. Check current user, timeline, and inbox (NO reels_tray / Stories)
  const [currentUserJson, timelineJson, inboxJson] = await Promise.all([
    dsUserId
      ? tryFetchIgJson(`/api/v1/users/${dsUserId}/info/`, session)
      : tryFetchIgJson('/api/v1/accounts/current_user/?edit=true', session),
    tryFetchIgJson('/api/v1/feed/timeline/', session),
    tryFetchIgJson(
      '/api/v1/direct_v2/inbox/?persistentBadging=true&folder=&limit=20&thread_message_limit=20',
      session
    ),
  ]);

  if (currentUserJson) {
    anyEndpointSucceeded = true;
    const u = (currentUserJson.user ?? currentUserJson) as Record<string, unknown>;
    if (typeof u?.username === 'string' && u.username) {
      username = `@${u.username.replace(/^@/, '')}`;
    }
    if (typeof u?.full_name === 'string' && u.full_name) {
      fullName = u.full_name;
    }
    if (u?.pk) {
      dsUserId = String(u.pk);
    }
  }

  if (inboxJson) {
    anyEndpointSucceeded = true;
    bundlePayload.inbox = inboxJson.inbox ?? inboxJson;
    const viewer = inboxJson.viewer as Record<string, unknown> | undefined;
    if (typeof viewer?.username === 'string' && viewer.username) {
      username = `@${viewer.username.replace(/^@/, '')}`;
    }
    if (typeof viewer?.full_name === 'string' && viewer.full_name) {
      fullName = viewer.full_name;
    }
  }

  const discoveredFriendPks: Array<{
    pk: string;
    username: string;
    full_name?: string;
    profile_pic_url?: string;
  }> = [];

  if (timelineJson) {
    anyEndpointSucceeded = true;
    if (Array.isArray(timelineJson.feed_items)) {
      (bundlePayload.feed_items as unknown[]).push(...timelineJson.feed_items);
    }
    if (Array.isArray(timelineJson.items)) {
      (bundlePayload.items as unknown[]).push(...timelineJson.items);
    }
  }

  // 2. Fetch following list if dsUserId is available
  if (dsUserId) {
    const followingJson = await tryFetchIgJson(
      `/api/v1/friendships/${dsUserId}/following/?count=25`,
      session
    );
    if (followingJson && Array.isArray(followingJson.users)) {
      anyEndpointSucceeded = true;
      for (const u of followingJson.users as Array<Record<string, unknown>>) {
        if (u && typeof u.username === 'string') {
          discoveredFriendPks.push({
            pk: String(u.pk ?? u.id ?? ''),
            username: u.username,
            full_name: typeof u.full_name === 'string' ? u.full_name : u.username,
            profile_pic_url: typeof u.profile_pic_url === 'string' ? u.profile_pic_url : undefined,
          });
        }
      }
    }
  }

  // Deduplicate friends and fetch recent Reels/posts/likes/comments of top 6 friends
  const uniqueFriends = Array.from(
    new Map(discoveredFriendPks.filter((f) => f.pk).map((f) => [f.pk, f])).values()
  );
  bundlePayload.following_users = uniqueFriends;

  if (uniqueFriends.length > 0) {
    const friendFeedResults = await Promise.allSettled(
      uniqueFriends.slice(0, 6).map(async (fr) => {
        const fFeed = await tryFetchIgJson(`/api/v1/feed/user/${fr.pk}/?count=8`, session);
        return fFeed ? { friend: fr, items: fFeed.items ?? [] } : null;
      })
    );
    for (const res of friendFeedResults) {
      if (res.status === 'fulfilled' && res.value) {
        (bundlePayload.friend_feeds as unknown[]).push(res.value);
      }
    }
  }

  const hasValidSessionStructure = Boolean(dsUserId && /^\d{5,}$/.test(dsUserId));

  return {
    authenticated: anyEndpointSucceeded || hasValidSessionStructure,
    username,
    fullName,
    dsUserId,
    bundlePayload,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  // Persistent + in-memory store for automated collectors (Chrome Extension + Playwright Worker)
  const storedEvents: NormalizedInstagramEvent[] = Array.isArray(initialPersistedState.storedEvents)
    ? initialPersistedState.storedEvents.slice(0, 1000)
    : [];
  const seenEventDedupeKeys = new Set<string>(
    storedEvents.map((e) => e.dedupeKey).filter(Boolean)
  );
  const storedInteractions: ReelInteraction[] = Array.isArray(
    initialPersistedState.storedInteractions
  )
    ? initialPersistedState.storedInteractions.slice(0, 1000)
    : [];
  const storedFriendsMap = new Map<string, FriendProfile>(
    (Array.isArray(initialPersistedState.storedFriends)
      ? initialPersistedState.storedFriends
      : []
    ).map((f) => [f.id, f])
  );
  let targetFriends: TargetFriendConfig[] = Array.isArray(initialPersistedState.targetFriends)
    ? initialPersistedState.targetFriends
    : [];
  let lastSyncAt: string | null = initialPersistedState.lastSyncAt ?? null;
  let lastSource: CollectorSource | null = initialPersistedState.lastSource ?? null;
  let storiesDiscardedTotal = Number(initialPersistedState.storiesDiscardedTotal ?? 0);
  let duplicatesSkippedTotal = Number(initialPersistedState.duplicatesSkippedTotal ?? 0);

  const persistServerState = () => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      const payload: PersistedServerState = {
        localIngestToken,
        sessionSecret: SESSION_SECRET,
        targetFriends,
        storedEvents: storedEvents.slice(0, 1000),
        storedInteractions: storedInteractions.slice(0, 1000),
        storedFriends: Array.from(storedFriendsMap.values()),
        lastSyncAt,
        lastSource,
        storiesDiscardedTotal,
        duplicatesSkippedTotal,
      };
      const tmpFile = `${PERSISTENT_STATE_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
      fs.renameSync(tmpFile, PERSISTENT_STATE_FILE);
    } catch {
      // Non-blocking persistence
    }
  };

  // Ensure token and initial state are persisted on startup so local PM2 workers can read it
  persistServerState();

  const setCollectorCorsHeaders = (req: Request, res: Response) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin.startsWith('chrome-extension://') ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) ||
        /^https:\/\/([a-z0-9-]+\.)?instagram\.com$/i.test(origin) ||
        origin.endsWith('.run.app'))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Ingest-Token, X-Requested-With'
      );
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      status: 'ok',
      pid: process.pid,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  // ============================================================================
  // 1. Automated Collector Ingestion & Targets Configuration API
  //    (Chrome Extension MV3 & Playwright Autonomous Worker)
  // ============================================================================
  app.options(['/api/ingest/instagram', '/api/config/targets', '/api/ingest/status'], (req, res) => {
    setCollectorCorsHeaders(req, res);
    res.status(204).end();
  });

  app.get('/api/config/targets', (req, res) => {
    setCollectorCorsHeaders(req, res);
    const hasHeaderToken = Boolean(
      req.headers['x-ingest-token'] || req.headers.authorization
    );
    if (hasHeaderToken && !verifyIngestTokenOrSameOrigin(req)) {
      res.status(401).json({ ok: false, error: 'Token de coletor inválido.' });
      return;
    }
    res.json({
      ok: true,
      targets: targetFriends,
      activeUsernames: targetFriends
        .filter((t) => t.enabled)
        .map((t) => t.username.replace(/^@+/, '')),
    });
  });

  app.put('/api/config/targets', (req, res) => {
    setCollectorCorsHeaders(req, res);
    if (!verifyIngestTokenOrSameOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Não autorizado a alterar alvos.' });
      return;
    }
    const body = req.body as { targets?: unknown };
    if (!Array.isArray(body?.targets)) {
      res.status(400).json({ ok: false, error: 'Lista de amigos alvo inválida.' });
      return;
    }

    const sanitized: TargetFriendConfig[] = [];
    const seen = new Set<string>();
    for (const raw of body.targets) {
      if (!raw || typeof raw !== 'object') continue;
      const r = raw as Record<string, unknown>;
      const uname = String(r.username ?? '')
        .trim()
        .replace(/^@+/, '')
        .toLowerCase();
      if (!uname || !/^[a-z0-9._]{2,30}$/i.test(uname) || seen.has(uname)) continue;
      seen.add(uname);
      sanitized.push({
        username: uname,
        displayName:
          typeof r.displayName === 'string' && r.displayName.trim()
            ? r.displayName.trim()
            : uname,
        priority: r.priority === 'normal' ? 'normal' : 'high',
        enabled: r.enabled !== false,
        addedAt: typeof r.addedAt === 'string' ? r.addedAt : new Date().toISOString(),
        lastCheckedAt: typeof r.lastCheckedAt === 'string' ? r.lastCheckedAt : undefined,
      });
    }
    targetFriends = sanitized;
    persistServerState();
    res.json({ ok: true, targets: targetFriends });
  });

  app.get('/api/ingest/status', (req, res) => {
    setCollectorCorsHeaders(req, res);
    const counts = {
      repost: storedEvents.filter((e) => e.interactionType === 'repost').length,
      like: storedEvents.filter((e) => e.interactionType === 'like').length,
      comment: storedEvents.filter((e) => e.interactionType === 'comment').length,
      total: storedEvents.length,
      storiesDiscarded: storiesDiscardedTotal,
      duplicatesSkipped: duplicatesSkippedTotal,
    };

    res.json({
      ok: true,
      localToken: localIngestToken,
      lastSyncAt,
      lastSource,
      counts,
      targets: targetFriends,
      recentEvents: storedEvents.slice(0, 50),
      interactions: storedInteractions,
      friendsDiscovered: Array.from(storedFriendsMap.values()),
    });
  });

  app.post('/api/ingest/instagram', (req, res) => {
    setCollectorCorsHeaders(req, res);
    if (!verifyIngestTokenOrSameOrigin(req)) {
      res.status(401).json({
        ok: false,
        error: 'UNAUTHORIZED_COLLECTOR_TOKEN',
        message: 'Token local de ingestão inválido ou em falta (X-Ingest-Token).',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    if (!body || typeof body !== 'object') {
      res.status(400).json({
        ok: false,
        error: 'EMPTY_PAYLOAD',
        message: 'Payload JSON vazio ou inválido.',
      });
      return;
    }

    const source: CollectorSource =
      body.source === 'playwright' ? 'playwright' : 'extension';
    const endpointUrl =
      typeof body.url === 'string'
        ? body.url
        : typeof body.endpointUrl === 'string'
          ? body.endpointUrl
          : undefined;
    const targetFriendUsername =
      typeof body.targetFriendUsername === 'string'
        ? body.targetFriendUsername
        : typeof body.targetFriend === 'string'
          ? body.targetFriend
          : undefined;

    const normResult = normalizeInstagramPayload(body, {
      source,
      endpointUrl,
      targetFriendUsername,
      existingDedupeKeys: seenEventDedupeKeys,
    });

    storiesDiscardedTotal += normResult.storiesDiscardedCount;
    duplicatesSkippedTotal += normResult.duplicatesSkippedCount;

    const newInteractions = convertNormalizedEventsToInteractions(normResult.events);

    if (normResult.events.length > 0) {
      storedEvents.unshift(...normResult.events);
      if (storedEvents.length > 1000) storedEvents.length = 1000;
    }
    if (newInteractions.length > 0) {
      storedInteractions.unshift(...newInteractions);
      if (storedInteractions.length > 1000) storedInteractions.length = 1000;
    }
    for (const f of normResult.friendsDiscovered) {
      const prevFriend = storedFriendsMap.get(f.id);
      storedFriendsMap.set(f.id, prevFriend ? mergeFriendProfiles(prevFriend, f) : f);
      // Auto-register discovered friend in targetFriends if not already present
      const cleanUname = f.handle.replace(/^@+/, '').toLowerCase();
      if (cleanUname && !targetFriends.some((t) => t.username === cleanUname)) {
        targetFriends.push({
          username: cleanUname,
          displayName: f.name,
          priority: 'high',
          enabled: true,
          addedAt: new Date().toISOString(),
          lastCheckedAt: new Date().toISOString(),
        });
      }
    }

    if (targetFriendUsername) {
      const cleanTarget = targetFriendUsername.replace(/^@+/, '').toLowerCase();
      targetFriends = targetFriends.map((t) =>
        t.username === cleanTarget ? { ...t, lastCheckedAt: new Date().toISOString() } : t
      );
    }

    lastSyncAt = new Date().toISOString();
    lastSource = source;
    persistServerState();

    const counts = {
      repost: storedEvents.filter((e) => e.interactionType === 'repost').length,
      like: storedEvents.filter((e) => e.interactionType === 'like').length,
      comment: storedEvents.filter((e) => e.interactionType === 'comment').length,
      total: storedEvents.length,
      storiesDiscarded: storiesDiscardedTotal,
      duplicatesSkipped: duplicatesSkippedTotal,
    };

    res.json({
      ok: true,
      extractedCount: normResult.events.length,
      storiesDiscardedCount: normResult.storiesDiscardedCount,
      duplicatesSkippedCount: normResult.duplicatesSkippedCount,
      events: normResult.events,
      interactions: newInteractions,
      friendsDiscovered: Array.from(storedFriendsMap.values()),
      counts,
      lastSyncAt,
      lastSource,
    });
  });

  // ============================================================================
  // 1B. On-Demand Account Scraper (`data-scrape/instagram-account-scraper` style)
  //     Queries web_profile_info + user feed + clips (strictly excluding Stories)
  // ============================================================================
  app.post('/api/scraper/account', async (req, res) => {
    setCollectorCorsHeaders(req, res);
    if (!verifyIngestTokenOrSameOrigin(req)) {
      res.status(401).json({
        ok: false,
        error: 'UNAUTHORIZED',
        message: 'Pedido não autorizado para o scraper de conta.',
      });
      return;
    }

    const body = req.body as { username?: unknown; usernames?: unknown };
    const rawList: string[] = [];
    if (typeof body?.username === 'string' && body.username.trim()) {
      rawList.push(body.username.trim());
    }
    if (Array.isArray(body?.usernames)) {
      for (const u of body.usernames) {
        if (typeof u === 'string' && u.trim()) rawList.push(u.trim());
      }
    }

    const cleanUsernames = Array.from(
      new Set(
        rawList
          .map((u) => u.replace(/^@+/, '').trim().toLowerCase())
          .filter((u) => /^[a-z0-9._]{2,30}$/i.test(u))
      )
    ).slice(0, 5);

    if (cleanUsernames.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'INVALID_USERNAME',
        message: 'Indique pelo menos um @username válido do Instagram para inspeção minuciosa.',
      });
      return;
    }

    const cookies = parseCookies(req);
    const webSession = verifySignedPayload<InstagramBrowserSessionPayload>(
      cookies[WEB_SESSION_COOKIE_NAME]
    );
    const activeSession = webSession ?? {
      sessionId: '',
      csrfToken: 'signalgramcsrf',
    };

    const scrapedPayloads: unknown[] = [];
    const unreachableAccounts: string[] = [];

    for (const uname of cleanUsernames) {
      const profileJson = await tryFetchIgJson(
        `/api/v1/users/web_profile_info/?username=${encodeURIComponent(uname)}`,
        activeSession
      );
      const feedJson = await tryFetchIgJson(
        `/api/v1/feed/user/${encodeURIComponent(uname)}/username/?count=12`,
        activeSession
      );

      if (!profileJson && !feedJson) {
        unreachableAccounts.push(uname);
        continue;
      }

      if (profileJson) {
        scrapedPayloads.push({
          source: 'account_scraper',
          targetFriendUsername: uname,
          url: `/api/v1/users/web_profile_info/?username=${uname}`,
          payload: profileJson,
        });
      }
      if (feedJson) {
        scrapedPayloads.push({
          source: 'account_scraper',
          targetFriendUsername: uname,
          url: `/api/v1/feed/user/${uname}/username/`,
          payload: feedJson,
        });
      }
    }

    if (scrapedPayloads.length === 0) {
      res.status(422).json({
        ok: false,
        error: 'SCRAPER_SESSION_REQUIRED',
        unreachableAccounts,
        message:
          'O Instagram bloqueou o acesso anónimo a partir do IP do servidor para @' +
          cleanUsernames.join(', @') +
          '. Ligue a sua sessão do browser no botão "Sessão Instagram" ou execute o dataset no motor "Scraper Minucioso JSON" abaixo.',
      });
      return;
    }

    const normResult = normalizeInstagramPayload(scrapedPayloads, {
      source: 'account_scraper',
      existingDedupeKeys: seenEventDedupeKeys,
    });

    storiesDiscardedTotal += normResult.storiesDiscardedCount;
    duplicatesSkippedTotal += normResult.duplicatesSkippedCount;
    const newInteractions = convertNormalizedEventsToInteractions(normResult.events);

    if (normResult.events.length > 0) {
      storedEvents.unshift(...normResult.events);
      if (storedEvents.length > 1000) storedEvents.length = 1000;
    }
    if (newInteractions.length > 0) {
      storedInteractions.unshift(...newInteractions);
      if (storedInteractions.length > 1000) storedInteractions.length = 1000;
    }
    for (const f of normResult.friendsDiscovered) {
      const prev = storedFriendsMap.get(f.id);
      storedFriendsMap.set(f.id, prev ? mergeFriendProfiles(prev, f) : f);
      const cleanUname = f.handle.replace(/^@+/, '').toLowerCase();
      if (cleanUname && !targetFriends.some((t) => t.username === cleanUname)) {
        targetFriends.push({
          username: cleanUname,
          displayName: f.name,
          priority: 'high',
          enabled: true,
          addedAt: new Date().toISOString(),
          lastCheckedAt: new Date().toISOString(),
        });
      }
    }

    lastSyncAt = new Date().toISOString();
    lastSource = 'account_scraper';
    persistServerState();

    const counts = {
      repost: storedEvents.filter((e) => e.interactionType === 'repost').length,
      like: storedEvents.filter((e) => e.interactionType === 'like').length,
      comment: storedEvents.filter((e) => e.interactionType === 'comment').length,
      total: storedEvents.length,
      storiesDiscarded: storiesDiscardedTotal,
      duplicatesSkipped: duplicatesSkippedTotal,
    };

    res.json({
      ok: true,
      scrapedUsernames: cleanUsernames,
      unreachableAccounts,
      extractedCount: normResult.events.length,
      storiesDiscardedCount: normResult.storiesDiscardedCount,
      duplicatesSkippedCount: normResult.duplicatesSkippedCount,
      events: normResult.events,
      interactions: newInteractions,
      friendsDiscovered: Array.from(storedFriendsMap.values()),
      counts,
      lastSyncAt,
      lastSource,
    });
  });

  app.get('/api/auth/instagram/status', (req, res) => {
    const cookies = parseCookies(req);
    const webSession = verifySignedPayload<InstagramBrowserSessionPayload>(
      cookies[WEB_SESSION_COOKIE_NAME]
    );
    const oauthSession = verifySignedPayload<InstagramSessionPayload>(
      cookies[SESSION_COOKIE_NAME]
    );

    if (webSession) {
      res.json({
        configured: isInstagramConfigured(),
        connected: true,
        connectionMode: 'browser_session',
        redirectUri: getRedirectUri(req),
        user: {
          id: webSession.dsUserId ?? 'ig_browser_user',
          username: webSession.username,
          name: webSession.fullName,
          source: 'browser_session',
        },
      });
      return;
    }

    res.json({
      configured: isInstagramConfigured(),
      connected: Boolean(oauthSession),
      connectionMode: oauthSession ? 'oauth' : null,
      redirectUri: getRedirectUri(req),
      user: oauthSession
        ? {
            id: oauthSession.userId,
            username: oauthSession.username,
            mediaCount: oauthSession.mediaCount,
            source: 'oauth',
          }
        : undefined,
    });
  });

  // Live Cross-Origin Browser Relay
  let latestBrowserRelay: { payload: unknown; receivedAt: number } | null = null;

  const setRelayCorsHeaders = (req: Request, res: Response) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (/^https:\/\/([a-z0-9-]+\.)?instagram\.com$/i.test(origin) ||
        origin.endsWith('.run.app') ||
        origin.includes('localhost'))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
  };

  app.options('/api/instagram/browser-relay', (req, res) => {
    setRelayCorsHeaders(req, res);
    res.status(204).end();
  });

  app.post('/api/instagram/browser-relay', (req, res) => {
    setRelayCorsHeaders(req, res);
    const body = req.body as { payload?: unknown };
    if (!body || !body.payload) {
      res.status(400).json({ ok: false, error: 'Payload vazio.' });
      return;
    }
    latestBrowserRelay = {
      payload: body.payload,
      receivedAt: Date.now(),
    };
    res.json({ ok: true, receivedAt: latestBrowserRelay.receivedAt });
  });

  app.get('/api/instagram/browser-relay/poll', (_req, res) => {
    if (!latestBrowserRelay) {
      res.json({ hasPayload: false });
      return;
    }
    const data = latestBrowserRelay;
    latestBrowserRelay = null; // Consume once
    res.json({
      hasPayload: true,
      receivedAt: data.receivedAt,
      payload: data.payload,
    });
  });

  // Direct Browser Session Connection (No Meta Developer API required)
  app.post('/api/instagram/web-session/connect', async (req, res) => {
    if (!isSameOriginMutation(req)) {
      res.status(403).json({ error: 'Pedido não autorizado.' });
      return;
    }

    const body = req.body as { sessionCookie?: unknown; sessionCookieInput?: unknown };
    const rawCookieInput =
      typeof body?.sessionCookie === 'string'
        ? body.sessionCookie
        : typeof body?.sessionCookieInput === 'string'
          ? body.sessionCookieInput
          : '';
    if (!rawCookieInput) {
      res.status(400).json({
        error: 'INVALID_SESSION_INPUT',
        message: 'Forneça o cookie de sessão (sessionid) do seu browser onde tem sessão iniciada no Instagram.',
      });
      return;
    }

    const extracted = extractInstagramWebCookies(rawCookieInput);
    if (!extracted) {
      res.status(400).json({
        error: 'INVALID_SESSION_FORMAT',
        message:
          'Formato de sessão inválido. Cole o valor do cookie "sessionid" da sua aba instagram.com.',
      });
      return;
    }

    try {
      const sessionResult = await fetchInstagramSessionBundle(extracted);

      if (!sessionResult.authenticated) {
        res.status(401).json({
          error: 'IG_WEB_SESSION_REJECTED',
          message:
            'Não foi possível validar este sessionid. Certifique-se de que copiou o valor completo do cookie "sessionid" de instagram.com.',
        });
        return;
      }

      const browserSession: InstagramBrowserSessionPayload = {
        sessionId: extracted.sessionId,
        csrfToken: extracted.csrfToken,
        dsUserId: sessionResult.dsUserId ?? extracted.dsUserId ?? '',
        username: sessionResult.username,
        fullName: sessionResult.fullName,
        issuedAt: Date.now(),
      };

      setSecureIframeCookie(
        res,
        WEB_SESSION_COOKIE_NAME,
        signPayload(browserSession),
        60 * 60 * 24 * 7
      );

      res.json({
        connected: true,
        user: {
          id: browserSession.dsUserId || 'ig_browser_user',
          username: browserSession.username,
          name: browserSession.fullName,
          source: 'browser_session',
        },
        rawInboxPayload: sessionResult.bundlePayload,
      });
    } catch (err) {
      res.status(502).json({
        error: 'IG_WEB_CONNECTION_ERROR',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível contactar o Instagram a partir do servidor.',
      });
    }
  });

  // Sync real interactions from connected Browser Session
  app.get('/api/instagram/web-session/sync', async (req, res) => {
    const cookies = parseCookies(req);
    const webSession = verifySignedPayload<InstagramBrowserSessionPayload>(
      cookies[WEB_SESSION_COOKIE_NAME]
    );
    if (!webSession) {
      res.status(401).json({ error: 'Sessão de browser do Instagram não ativa.' });
      return;
    }

    try {
      const sessionResult = await fetchInstagramSessionBundle(webSession);
      res.json({
        username: sessionResult.username,
        inboxPayload: sessionResult.bundlePayload,
        feedPayload: null,
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Falha ao sincronizar sessão do Instagram.',
      });
    }
  });

  app.get('/api/auth/instagram/url', (req, res) => {
    const redirectUri = getRedirectUri(req);
    if (!isInstagramConfigured()) {
      res.status(400).json({
        error: 'INSTAGRAM_NOT_CONFIGURED',
        message:
          'As credenciais INSTAGRAM_CLIENT_ID e INSTAGRAM_CLIENT_SECRET não estão definidas no servidor. Utilize a Ligação Direta da Sessão do Browser (Método Principal) para não depender da API da Meta.',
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
    clearSecureIframeCookie(res, WEB_SESSION_COOKIE_NAME);
    res.json({ ok: true });
  });

  app.get('/api/instagram/reels', async (req, res) => {
    const cookies = parseCookies(req);
    const session = verifySignedPayload<InstagramSessionPayload>(cookies[SESSION_COOKIE_NAME]);
    if (!session) {
      res.status(401).json({ error: 'Conta Instagram OAuth não ligada.' });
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
      personalNote?: unknown;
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
        message: 'São necessários o nome do perfil e pelo menos 1 interação real em Reels para análise.',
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

    const knownContext =
      typeof body.personalNote === 'string' && body.personalNote.trim()
        ? `Contexto adicional que o utilizador sabe sobre esta pessoa: "${body.personalNote.trim()}".`
        : '';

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
        `Analisa as seguintes interações reais em Reels e publicações do Instagram (republicações/reposts, comentários, gostos, partilhas em DM e replays) de: ${body.targetName} (${String(
          body.targetHandle ?? ''
        )}).`,
        knownContext,
        'Com base nos sinais comportamentais e no que se sabe desta pessoa (Republicações/Reposts e Comentários são sinais fortes e determinísticos de intenção e opinião ativa; Partilhas por DM e Guardados refletem planeamento; Gostos isolados são apenas sinais complementares de afinidade), faz suposições fundamentadas e gera uma estimativa probabilística detalhada em Português Europeu.',
        'Regras:',
        '- Todas as probabilidades (probabilityPct, confidencePct, currentProbabilityPct) devem estar entre 1 e 99.',
        '- growthDeltaPct deve variar entre -40 e 140.',
        '- Sê específico, objetivo e fundamentado nos títulos, comentários e contexto observados.',
        '- Usa apenas categorias válidas: "Viagens & Mudança", "Carreira & Empreendedorismo", "Fitness & Bem-Estar", "Finanças & Imobiliário", "Gastronomia & Lifestyle", "Tecnologia & IA".',
        '',
        `Dados das interações (${sanitizedInteractions.length} registos):`,
        JSON.stringify(sanitizedInteractions),
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'És um analista sénior de inteligência comportamental e padrões de consumo em redes sociais. Faz suposições psicológicas e práticas rigorosas baseadas nas interações reais com Reels e no contexto conhecido da pessoa. Responde estritamente no schema JSON pedido em Português de Portugal.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: {
                type: Type.STRING,
                description: 'Síntese analítica e suposições principais sobre a pessoa em 2-3 frases em Português.',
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

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`SignalGram server listening on http://localhost:${PORT}`);
    if (typeof process.send === 'function') {
      process.send('ready');
    }
  });

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `[SignalGram] Erro: a porta ${PORT} já está em uso por outro processo. Defina PORT=3001 (ou outra porta livre) no ficheiro .env e reinicie com PM2.`
      );
      process.exit(1);
    }
    throw err;
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`[SignalGram] Recebido ${signal}. A guardar estado e a encerrar servidor...`);
    persistServerState();
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => {
      process.exit(0);
    }, 4000).unref();
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
