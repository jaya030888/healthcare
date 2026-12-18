import { getMockInstagramPage } from '../data/mockInstagram.js';

const DEFAULT_API_VERSION = 'v22.0';
const DEFAULT_LIMIT = 12;
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_CACHE_TTL_SECONDS = 600;
const TOKEN_REFRESH_THRESHOLD_DAYS = 7;

export class InstagramApiError extends Error {
    constructor(message, statusCode = 502, code = 'INSTAGRAM_API_ERROR') {
        super(message);
        this.name = 'InstagramApiError';
        this.statusCode = statusCode;
        this.code = code;
    }
}

/**
 * Normalize a single raw Instagram Graph API media object into a safe frontend shape.
 * Returns null if the post has no renderable media URL.
 */
export function normalizeMediaItem(item) {
    if (!item || typeof item !== 'object') return null;

    const mediaType = item.media_type || 'IMAGE';
    const rawChildren = Array.isArray(item.children?.data) ? item.children.data : [];
    const children = rawChildren
        .map((child) => {
            const childUrl = child.media_type === 'VIDEO'
                ? (child.thumbnail_url || child.media_url || '')
                : (child.media_url || child.thumbnail_url || '');
            if (!childUrl) return null;
            return {
                id: child.id || '',
                mediaType: child.media_type || 'IMAGE',
                url: childUrl
            };
        })
        .filter(Boolean);

    let displayUrl = '';
    if (mediaType === 'VIDEO') {
        displayUrl = item.thumbnail_url || item.media_url || '';
    } else if (mediaType === 'CAROUSEL_ALBUM') {
        displayUrl = item.media_url || children[0]?.url || item.thumbnail_url || '';
    } else {
        displayUrl = item.media_url || item.thumbnail_url || '';
    }

    if (!displayUrl) {
        return null;
    }

    return {
        id: String(item.id || ''),
        caption: typeof item.caption === 'string' ? item.caption.trim() : '',
        mediaType,
        displayUrl,
        mediaUrl: item.media_url || displayUrl,
        thumbnailUrl: item.thumbnail_url || null,
        permalink: item.permalink || 'https://www.instagram.com/amiti_aws/',
        timestamp: item.timestamp || null,
        children
    };
}

export function createInstagramService(options = {}) {
    const cache = new Map();
    const fetchImpl = options.fetchImpl || globalThis.fetch;

    let runtimeToken = options.accessToken ?? process.env.INSTAGRAM_ACCESS_TOKEN ?? '';
    let tokenExpiresAt = options.tokenExpiresAt ?? null;

    const getConfig = () => ({
        apiVersion: options.apiVersion || process.env.INSTAGRAM_API_VERSION || DEFAULT_API_VERSION,
        useMockData: (options.useMockData ?? process.env.USE_MOCK_DATA ?? 'true') === 'true',
        cacheTtlMs: (Number(options.cacheTtlSeconds ?? process.env.CACHE_TTL_SECONDS) || DEFAULT_CACHE_TTL_SECONDS) * 1000,
        timeoutMs: Number(options.timeoutMs ?? process.env.REQUEST_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
        autoRefreshToken: (options.autoRefreshToken ?? process.env.AUTO_REFRESH_TOKEN ?? 'false') === 'true',
        limit: Number(options.limit) || DEFAULT_LIMIT
    });

    async function fetchWithTimeout(url, timeoutMs) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            return await fetchImpl(url, {
                method: 'GET',
                headers: { Accept: 'application/json' },
                signal: controller.signal
            });
        } catch (err) {
            if (err?.name === 'AbortError') {
                throw new InstagramApiError('Instagram API request timed out.', 504, 'INSTAGRAM_TIMEOUT');
            }
            throw new InstagramApiError('Unable to reach Instagram API.', 502, 'INSTAGRAM_NETWORK_ERROR');
        } finally {
            clearTimeout(timer);
        }
    }

    async function maybeRefreshLongLivedToken(config) {
        if (!config.autoRefreshToken || !runtimeToken || !tokenExpiresAt) {
            return;
        }
        const msRemaining = tokenExpiresAt - Date.now();
        const thresholdMs = TOKEN_REFRESH_THRESHOLD_DAYS * 24 * 60 * 60 * 1000;
        if (msRemaining > thresholdMs) {
            return;
        }

        const refreshUrl = new URL('https://graph.instagram.com/refresh_access_token');
        refreshUrl.searchParams.set('grant_type', 'ig_refresh_token');
        refreshUrl.searchParams.set('access_token', runtimeToken);

        try {
            const res = await fetchWithTimeout(refreshUrl.toString(), config.timeoutMs);
            if (!res.ok) return;
            const data = await res.json();
            if (data?.access_token) {
                runtimeToken = data.access_token;
                if (data.expires_in) {
                    tokenExpiresAt = Date.now() + Number(data.expires_in) * 1000;
                }
            }
        } catch {
            // Non-fatal: keep existing token until it actually expires
        }
    }

    async function getMedia({ after = null } = {}) {
        const config = getConfig();
        const cacheKey = `${config.useMockData ? 'mock' : 'live'}:${after || 'initial'}`;
        const cached = cache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
            return cached.value;
        }

        let rawPayload;

        if (config.useMockData) {
            rawPayload = getMockInstagramPage({ after, limit: config.limit });
        } else {
            if (!runtimeToken) {
                throw new InstagramApiError(
                    'Instagram integration is not yet authorised by the account owner.',
                    503,
                    'INSTAGRAM_NOT_CONFIGURED'
                );
            }

            await maybeRefreshLongLivedToken(config);

            const fields = [
                'id',
                'caption',
                'media_type',
                'media_url',
                'permalink',
                'thumbnail_url',
                'timestamp',
                'children{id,media_type,media_url,thumbnail_url}'
            ].join(',');

            const endpoint = new URL(`https://graph.instagram.com/${config.apiVersion}/me/media`);
            endpoint.searchParams.set('fields', fields);
            endpoint.searchParams.set('limit', String(config.limit));
            endpoint.searchParams.set('access_token', runtimeToken);
            if (after) {
                endpoint.searchParams.set('after', String(after));
            }

            const response = await fetchWithTimeout(endpoint.toString(), config.timeoutMs);
            const body = await response.json().catch(() => ({}));

            if (!response.ok || body?.error) {
                const apiErr = body?.error || {};
                const code = apiErr.code === 190 ? 'INSTAGRAM_TOKEN_EXPIRED' : 'INSTAGRAM_API_ERROR';
                const status = apiErr.code === 190 ? 401 : (response.status >= 400 ? response.status : 502);
                const safeMessage = apiErr.code === 190
                    ? 'Instagram access token is invalid or expired. Re-authorisation is required.'
                    : 'Failed to retrieve posts from Instagram.';
                throw new InstagramApiError(safeMessage, status, code);
            }

            rawPayload = body;
        }

        const rawItems = Array.isArray(rawPayload?.data) ? rawPayload.data : [];
        const posts = rawItems.map(normalizeMediaItem).filter(Boolean);
        const nextCursor = rawPayload?.paging?.cursors?.after || null;
        const hasMore = Boolean(nextCursor && posts.length > 0 && (rawPayload?.paging?.next || config.useMockData));

        const result = {
            posts,
            nextCursor: hasMore ? nextCursor : null,
            hasMore
        };

        cache.set(cacheKey, {
            value: result,
            expiresAt: Date.now() + config.cacheTtlMs
        });

        return result;
    }

    function clearCache() {
        cache.clear();
    }

    function getStatus() {
        const config = getConfig();
        return {
            ok: true,
            mode: config.useMockData ? 'mock' : 'live',
            configured: Boolean(runtimeToken),
            apiVersion: config.apiVersion
        };
    }

    return {
        getMedia,
        clearCache,
        getStatus
    };
}
