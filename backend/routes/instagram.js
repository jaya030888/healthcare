import crypto from 'node:crypto';
import { Router } from 'express';
import { InstagramApiError } from '../services/instagramService.js';

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export function createInstagramRouter(instagramService, options = {}) {
    const router = Router();
    const pendingStates = new Map();
    const fetchImpl = options.fetchImpl || globalThis.fetch;

    function pruneExpiredStates() {
        const now = Date.now();
        for (const [state, expiresAt] of pendingStates.entries()) {
            if (expiresAt <= now) {
                pendingStates.delete(state);
            }
        }
    }

    // GET /api/instagram?after=<cursor>
    router.get('/', async (req, res) => {
        const rawAfter = typeof req.query.after === 'string' ? req.query.after.trim() : '';
        const after = rawAfter || null;

        try {
            const payload = await instagramService.getMedia({ after });
            res.json(payload);
        } catch (err) {
            if (err instanceof InstagramApiError) {
                return res.status(err.statusCode).json({
                    error: err.message,
                    code: err.code,
                    posts: [],
                    nextCursor: null,
                    hasMore: false
                });
            }
            console.error('[Instagram Route] Unexpected error:', err?.message || 'Unknown error');
            return res.status(500).json({
                error: 'Unable to load Instagram feed right now.',
                code: 'INTERNAL_ERROR',
                posts: [],
                nextCursor: null,
                hasMore: false
            });
        }
    });

    // GET /api/instagram/health
    router.get('/health', (_req, res) => {
        res.json(instagramService.getStatus());
    });

    // GET /api/instagram/auth/url - Generates Instagram Login OAuth URL with CSRF state
    router.get('/auth/url', (_req, res) => {
        const appId = process.env.INSTAGRAM_APP_ID;
        const redirectUri = process.env.INSTAGRAM_REDIRECT_URI;

        if (!appId || !redirectUri) {
            return res.status(503).json({
                error: 'INSTAGRAM_APP_ID and INSTAGRAM_REDIRECT_URI must be configured in environment variables.'
            });
        }

        pruneExpiredStates();
        const state = crypto.randomBytes(24).toString('hex');
        pendingStates.set(state, Date.now() + OAUTH_STATE_TTL_MS);

        const authUrl = new URL('https://www.instagram.com/oauth/authorize');
        authUrl.searchParams.set('enable_fb_login', '0');
        authUrl.searchParams.set('force_authentication', '1');
        authUrl.searchParams.set('client_id', appId);
        authUrl.searchParams.set('redirect_uri', redirectUri);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', 'instagram_business_basic');
        authUrl.searchParams.set('state', state);

        return res.json({ url: authUrl.toString() });
    });

    // GET /api/instagram/auth/callback - Validates state and exchanges code for short-lived + long-lived token
    router.get('/auth/callback', async (req, res) => {
        const { code, state, error, error_description: errorDescription } = req.query;

        if (error) {
            return res.status(400).send(`Authorisation declined: ${String(errorDescription || error)}`);
        }

        pruneExpiredStates();
        if (!state || !pendingStates.has(String(state))) {
            return res.status(400).send('Invalid or expired OAuth state parameter.');
        }
        pendingStates.delete(String(state));

        if (!code) {
            return res.status(400).send('Missing authorisation code.');
        }

        const appId = process.env.INSTAGRAM_APP_ID;
        const appSecret = process.env.INSTAGRAM_APP_SECRET;
        const redirectUri = process.env.INSTAGRAM_REDIRECT_URI;

        if (!appId || !appSecret || !redirectUri) {
            return res.status(503).send('Server OAuth credentials are not configured.');
        }

        try {
            const form = new URLSearchParams({
                client_id: appId,
                client_secret: appSecret,
                grant_type: 'authorization_code',
                redirect_uri: redirectUri,
                code: String(code)
            });

            const tokenRes = await fetchImpl('https://api.instagram.com/oauth/access_token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: form.toString()
            });

            const shortData = await tokenRes.json().catch(() => ({}));
            if (!tokenRes.ok || !shortData.access_token) {
                return res.status(502).send('Failed to exchange authorisation code for access token.');
            }

            const exchangeUrl = new URL('https://graph.instagram.com/access_token');
            exchangeUrl.searchParams.set('grant_type', 'ig_exchange_token');
            exchangeUrl.searchParams.set('client_secret', appSecret);
            exchangeUrl.searchParams.set('access_token', shortData.access_token);

            const longRes = await fetchImpl(exchangeUrl.toString());
            const longData = await longRes.json().catch(() => ({}));
            if (!longRes.ok || !longData.access_token) {
                return res.status(502).send('Failed to exchange for long-lived Instagram access token.');
            }

            // Never log or expose the token in HTML/JSON over untrusted channels in production;
            // display instructions for the administrator completing setup.
            return res.status(200).send(
                'Instagram account authorised successfully. Copy the long-lived token from your Meta/server setup into INSTAGRAM_ACCESS_TOKEN and set USE_MOCK_DATA=false.'
            );
        } catch {
            return res.status(502).send('Error communicating with Meta OAuth endpoints.');
        }
    });

    return router;
}
