import type { FriendProfile, InteractionType, ReelInteraction, TopicCategory } from '../types/analytics';
import { ALL_CATEGORIES, ALL_SIGNAL_TYPES } from './analyticsEngine';

export type ParseResult =
  | {
      ok: true;
      interactions: ReelInteraction[];
      friendsDiscovered: FriendProfile[];
    }
  | {
      ok: false;
      error: string;
    };

function inferCategory(text: string): TopicCategory {
  const lower = text.toLowerCase();
  if (/(viag|jap|voo|hotel|lisboa|roteiro|mala|praia|alentejo|vanlife)/.test(lower)) {
    return 'Viagens & Mudança';
  }
  if (/(saas|startup|carreira|freelance|negócio|negocio|empreend|cv|entrevista|produtiv)/.test(lower)) {
    return 'Carreira & Empreendedorismo';
  }
  if (/(maratona|hyrox|treino|corrida|ginásio|ginasio|proteína|proteina|fitness|corr|yoga)/.test(lower)) {
    return 'Fitness & Bem-Estar';
  }
  if (/(casa|imóvel|imovel|crédito|credito|invest|finanç|financ|arquitetura|decor|apartamento)/.test(lower)) {
    return 'Finanças & Imobiliário';
  }
  if (/(café|cafe|receita|cerâmica|ceramica|restaurante|cozinha|estilo|atelier|vinho)/.test(lower)) {
    return 'Gastronomia & Lifestyle';
  }
  if (/(ai|ia|automação|automacao|código|codigo|tech|app|software|modelo|gadget)/.test(lower)) {
    return 'Tecnologia & IA';
  }
  return 'Gastronomia & Lifestyle';
}

function normalizeInteractionType(raw: unknown): InteractionType {
  if (typeof raw !== 'string') return 'like';
  const v = raw.trim().toLowerCase();
  if (ALL_SIGNAL_TYPES.includes(v as InteractionType)) return v as InteractionType;
  if (v.includes('share') || v.includes('partilha') || v.includes('dm')) return 'dm_share';
  if (v.includes('save') || v.includes('guard')) return 'save';
  if (v.includes('replay') || v.includes('repeat')) return 'replay';
  if (v.includes('comment') || v.includes('coment')) return 'comment';
  return 'like';
}

function normalizeCategory(raw: unknown, titleFallback: string): TopicCategory {
  if (typeof raw === 'string' && ALL_CATEGORIES.includes(raw as TopicCategory)) {
    return raw as TopicCategory;
  }
  return inferCategory(`${String(raw ?? '')} ${titleFallback}`);
}

function makeFriendId(handle: string): string {
  return `friend_${handle.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() || 'unknown'}`;
}

function makeAvatarFallbackDataUrl(name: string): string {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'IG';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" fill="#E0E7FF"/><text x="64" y="72" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="600" fill="#3730A3">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function parseInstagramDataInput(rawInput: string): ParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'O campo de importação está vazio. Cole um ficheiro JSON de exportação do Instagram ou linhas CSV válidas.',
    };
  }

  // Try JSON first
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {
        ok: false,
        error: 'JSON inválido. Verifique a formatação e tente novamente.',
      };
    }

    const interactions: ReelInteraction[] = [];
    const friendMap = new Map<string, FriendProfile>();

    const registerFriend = (handleRaw: string, nameRaw?: string): FriendProfile => {
      const cleanHandle = handleRaw.startsWith('@') ? handleRaw : `@${handleRaw}`;
      const id = makeFriendId(cleanHandle);
      const existing = friendMap.get(id);
      if (existing) return existing;
      const displayName = nameRaw?.trim() || cleanHandle.replace('@', '');
      const created: FriendProfile = {
        id,
        name: displayName,
        handle: cleanHandle,
        avatarUrl: makeAvatarFallbackDataUrl(displayName),
        relationshipLabel: 'Importado do Instagram',
      };
      friendMap.set(id, created);
      return created;
    };

    // Format 1: Array of Reel interactions
    if (Array.isArray(parsed)) {
      parsed.forEach((row, index) => {
        if (!row || typeof row !== 'object') return;
        const r = row as Record<string, unknown>;
        const handle = String(r.friendHandle ?? r.handle ?? r.username ?? r.author ?? '').trim();
        const title = String(r.reelTitle ?? r.title ?? r.caption ?? '').trim();
        if (!handle || !title) return;

        const friend = registerFriend(handle, typeof r.friendName === 'string' ? r.friendName : undefined);
        const watchPct = Number(r.watchCompletionPct ?? r.watch_pct ?? 85);
        const replayCount = Number(r.replayCount ?? 1);
        const tsRaw = r.timestamp ? new Date(String(r.timestamp)) : new Date();

        interactions.push({
          id: String(r.id ?? `imp_${Date.now()}_${index}`),
          friendId: friend.id,
          friendHandle: friend.handle,
          friendName: friend.name,
          reelId: String(r.reelId ?? `reel_${index + 1}`),
          reelTitle: title,
          creatorHandle: String(r.creatorHandle ?? '@creator'),
          category: normalizeCategory(r.category, title),
          interactionType: normalizeInteractionType(r.interactionType ?? r.type),
          watchCompletionPct: Number.isFinite(watchPct) ? Math.max(10, Math.min(100, watchPct)) : 85,
          replayCount: Number.isFinite(replayCount) ? Math.max(1, replayCount) : 1,
          commentText: typeof r.commentText === 'string' ? r.commentText : undefined,
          timestamp: Number.isNaN(tsRaw.getTime()) ? new Date().toISOString() : tsRaw.toISOString(),
          durationSeconds: Number(r.durationSeconds ?? 28) || 28,
        });
      });
    } else if (parsed && typeof parsed === 'object') {
      // Format 2: Official Meta Instagram Export JSON (likes_media_likes / saved_saved_media / comments_reels_comments)
      const obj = parsed as Record<string, unknown>;
      const collections: Array<{ key: string; type: InteractionType }> = [
        { key: 'likes_media_likes', type: 'like' },
        { key: 'saved_saved_media', type: 'save' },
        { key: 'comments_reels_comments', type: 'comment' },
        { key: 'interactions', type: 'dm_share' },
      ];

      for (const col of collections) {
        const arr = obj[col.key];
        if (!Array.isArray(arr)) continue;

        arr.forEach((entry, idx) => {
          if (!entry || typeof entry !== 'object') return;
          const e = entry as Record<string, unknown>;
          const stringList = Array.isArray(e.string_list_data)
            ? (e.string_list_data as Array<Record<string, unknown>>)
            : [];
          const firstItem = stringList[0] ?? {};

          const handle = String(
            e.friendHandle ?? e.username ?? e.title ?? firstItem.value ?? '@amigo_instagram'
          ).trim();
          const title = String(
            e.reelTitle ?? e.caption ?? firstItem.value ?? e.title ?? 'Reel do Instagram'
          ).trim();

          const tsSeconds = Number(firstItem.timestamp);
          const timestamp = Number.isFinite(tsSeconds)
            ? new Date(tsSeconds * 1000).toISOString()
            : typeof e.timestamp === 'string'
              ? e.timestamp
              : new Date().toISOString();

          const friend = registerFriend(handle, typeof e.friendName === 'string' ? e.friendName : undefined);
          interactions.push({
            id: `meta_${col.key}_${idx}_${Date.now()}`,
            friendId: friend.id,
            friendHandle: friend.handle,
            friendName: friend.name,
            reelId: `reel_meta_${idx}`,
            reelTitle: title,
            creatorHandle: String(e.title ?? '@creator'),
            category: normalizeCategory(e.category, title),
            interactionType: e.interactionType
              ? normalizeInteractionType(e.interactionType)
              : col.type,
            watchCompletionPct: col.type === 'save' ? 96 : 82,
            replayCount: col.type === 'save' ? 2 : 1,
            timestamp,
            durationSeconds: 30,
          });
        });
      }
    }

    if (interactions.length === 0) {
      return {
        ok: false,
        error:
          'Nenhuma interação válida encontrada no JSON. Inclua campos como "friendHandle" e "reelTitle" ou um formato oficial de exportação do Instagram.',
      };
    }

    return {
      ok: true,
      interactions,
      friendsDiscovered: Array.from(friendMap.values()),
    };
  }

  // Format 3: CSV (friend_handle,friend_name,reel_title,category,interaction_type,watch_pct,timestamp)
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { ok: false, error: 'Nenhuma linha encontrada para importar.' };
  }

  const interactions: ReelInteraction[] = [];
  const friendMap = new Map<string, FriendProfile>();

  lines.forEach((line, idx) => {
    if (idx === 0 && line.toLowerCase().includes('friend_handle')) return;
    const parts = line.split(',').map((p) => p.trim());
    if (parts.length < 3 || !parts[0] || !parts[2]) return;

    const handleRaw = parts[0];
    const cleanHandle = handleRaw.startsWith('@') ? handleRaw : `@${handleRaw}`;
    const friendId = makeFriendId(cleanHandle);
    const friendName = parts[1] || cleanHandle.replace('@', '');

    if (!friendMap.has(friendId)) {
      friendMap.set(friendId, {
        id: friendId,
        name: friendName,
        handle: cleanHandle,
        avatarUrl: makeAvatarFallbackDataUrl(friendName),
        relationshipLabel: 'Importado via CSV',
      });
    }

    const title = parts[2];
    const category = normalizeCategory(parts[3], title);
    const interactionType = normalizeInteractionType(parts[4] ?? 'like');
    const watchPct = Number(parts[5] ?? 85);
    const tsDate = parts[6] ? new Date(parts[6]) : new Date();

    interactions.push({
      id: `csv_${Date.now()}_${idx}`,
      friendId,
      friendHandle: cleanHandle,
      friendName,
      reelId: `reel_csv_${idx}`,
      reelTitle: title,
      creatorHandle: '@creator',
      category,
      interactionType,
      watchCompletionPct: Number.isFinite(watchPct) ? Math.max(10, Math.min(100, watchPct)) : 85,
      replayCount: interactionType === 'replay' ? 3 : 1,
      timestamp: Number.isNaN(tsDate.getTime()) ? new Date().toISOString() : tsDate.toISOString(),
      durationSeconds: 30,
    });
  });

  if (interactions.length === 0) {
    return {
      ok: false,
      error:
        'Formato CSV inválido. Use: friend_handle,friend_name,reel_title,category,interaction_type,watch_pct',
    };
  }

  return {
    ok: true,
    interactions,
    friendsDiscovered: Array.from(friendMap.values()),
  };
}
