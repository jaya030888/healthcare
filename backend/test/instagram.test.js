import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createInstagramService, normalizeMediaItem, InstagramApiError } from '../services/instagramService.js';
import { createApp } from '../server.js';

function startTestServer(app) {
    return new Promise((resolve) => {
        const server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
        });
    });
}

describe('normalizeMediaItem', () => {
    it('normalizes IMAGE posts and handles missing caption', () => {
        const item = normalizeMediaItem({
            id: '123',
            media_type: 'IMAGE',
            media_url: 'https://cdn.example.com/photo.jpg',
            permalink: 'https://www.instagram.com/p/abc/'
        });
        assert.equal(item.id, '123');
        assert.equal(item.caption, '');
        assert.equal(item.displayUrl, 'https://cdn.example.com/photo.jpg');
        assert.equal(item.mediaType, 'IMAGE');
    });

    it('uses thumbnail_url for VIDEO posts', () => {
        const item = normalizeMediaItem({
            id: '456',
            media_type: 'VIDEO',
            media_url: 'https://cdn.example.com/video.mp4',
            thumbnail_url: 'https://cdn.example.com/thumb.jpg',
            permalink: 'https://www.instagram.com/reel/xyz/'
        });
        assert.equal(item.displayUrl, 'https://cdn.example.com/thumb.jpg');
        assert.equal(item.mediaType, 'VIDEO');
    });

    it('extracts children for CAROUSEL_ALBUM and falls back to first child URL', () => {
        const item = normalizeMediaItem({
            id: '789',
            media_type: 'CAROUSEL_ALBUM',
            permalink: 'https://www.instagram.com/p/car/',
            children: {
                data: [
                    { id: 'c1', media_type: 'IMAGE', media_url: 'https://cdn.example.com/c1.jpg' },
                    { id: 'c2', media_type: 'VIDEO', thumbnail_url: 'https://cdn.example.com/c2.jpg' }
                ]
            }
        });
        assert.equal(item.displayUrl, 'https://cdn.example.com/c1.jpg');
        assert.equal(item.children.length, 2);
        assert.equal(item.children[1].url, 'https://cdn.example.com/c2.jpg');
    });

    it('returns null when media_url and thumbnail_url are both missing', () => {
        const item = normalizeMediaItem({
            id: '999',
            media_type: 'IMAGE',
            permalink: 'https://www.instagram.com/p/missing/'
        });
        assert.equal(item, null);
    });
});

describe('instagramService', () => {
    it('returns paginated mock data (12 posts + cursor, then remaining 3)', async () => {
        const service = createInstagramService({ useMockData: 'true' });
        const page1 = await service.getMedia();
        assert.equal(page1.posts.length, 12);
        assert.equal(page1.hasMore, true);
        assert.equal(page1.nextCursor, '12');

        const page2 = await service.getMedia({ after: page1.nextCursor });
        assert.equal(page2.posts.length, 3);
        assert.equal(page2.hasMore, false);
        assert.equal(page2.nextCursor, null);
    });

    it('throws 503 when live mode is enabled without access token', async () => {
        const service = createInstagramService({ useMockData: 'false', accessToken: '' });
        await assert.rejects(
            () => service.getMedia(),
            (err) => err instanceof InstagramApiError && err.statusCode === 503
        );
    });

    it('handles expired token (Meta error code 190) without leaking token', async () => {
        const secretToken = 'IG_SUPER_SECRET_TOKEN_12345';
        const mockFetch = async () => ({
            ok: false,
            status: 400,
            json: async () => ({
                error: { message: 'Error validating access token', code: 190 }
            })
        });

        const service = createInstagramService({
            useMockData: 'false',
            accessToken: secretToken,
            fetchImpl: mockFetch
        });

        await assert.rejects(
            () => service.getMedia(),
            (err) => {
                assert.equal(err.statusCode, 401);
                assert.equal(err.code, 'INSTAGRAM_TOKEN_EXPIRED');
                assert.equal(err.message.includes(secretToken), false);
                return true;
            }
        );
    });

    it('handles empty Instagram feed gracefully', async () => {
        const mockFetch = async () => ({
            ok: true,
            status: 200,
            json: async () => ({ data: [], paging: {} })
        });

        const service = createInstagramService({
            useMockData: 'false',
            accessToken: 'valid_token',
            fetchImpl: mockFetch
        });

        const res = await service.getMedia();
        assert.deepEqual(res, { posts: [], nextCursor: null, hasMore: false });
    });

    it('caches live responses within TTL', async () => {
        let calls = 0;
        const mockFetch = async () => {
            calls += 1;
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    data: [{ id: '1', media_type: 'IMAGE', media_url: 'https://cdn.example.com/1.jpg' }],
                    paging: {}
                })
            };
        };

        const service = createInstagramService({
            useMockData: 'false',
            accessToken: 'valid_token',
            cacheTtlSeconds: 60,
            fetchImpl: mockFetch
        });

        await service.getMedia();
        await service.getMedia();
        assert.equal(calls, 1);
    });
});

describe('HTTP /api/instagram endpoint', () => {
    it('serves GET /api/instagram and restricts disallowed CORS origins', async () => {
        const service = createInstagramService({ useMockData: 'true' });
        const app = createApp({ instagramService: service });
        const { server, baseUrl } = await startTestServer(app);

        try {
            const res = await fetch(`${baseUrl}/api/instagram`, {
                headers: { Origin: 'https://amitihealthcare.org' }
            });
            assert.equal(res.status, 200);
            assert.equal(res.headers.get('access-control-allow-origin'), 'https://amitihealthcare.org');
            const json = await res.json();
            assert.equal(json.posts.length, 12);
            assert.equal(json.hasMore, true);
            assert.equal(JSON.stringify(json).includes('INSTAGRAM_ACCESS_TOKEN'), false);

            const badOriginRes = await fetch(`${baseUrl}/api/instagram`, {
                headers: { Origin: 'https://evil-site.example' }
            });
            assert.equal(badOriginRes.status, 403);
        } finally {
            server.close();
        }
    });
});
