import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeBeholdPost,
    mergeArchivePosts,
    cleanupDroppedAssets,
    signCloudinaryParams
} from './sync-instagram.mjs';

describe('normalizeBeholdPost', () => {
    it('normalizes CAROUSEL_ALBUM and VIDEO posts from Behold schema', () => {
        const album = normalizeBeholdPost({
            id: '18079284362781179',
            mediaType: 'CAROUSEL_ALBUM',
            prunedCaption: 'Winter Donation Drive',
            permalink: 'https://www.instagram.com/p/123/',
            timestamp: '2026-12-18T13:13:27+0000',
            sizes: { large: { mediaUrl: 'https://behold.pictures/album-large.jpg' } }
        }, '2026-12-18T15:00:00.000Z');

        assert.equal(album.instagramPostId, '18079284362781179');
        assert.equal(album.mediaUrl, 'https://behold.pictures/album-large.jpg');
        assert.equal(album.caption, 'Winter Donation Drive');

        const video = normalizeBeholdPost({
            id: '17964488568229036',
            mediaType: 'VIDEO',
            thumbnailUrl: 'https://behold.pictures/video-thumb.jpg',
            permalink: 'https://www.instagram.com/reel/456/',
            timestamp: '2026-12-10T10:00:00+0000'
        });

        assert.equal(video.mediaUrl, 'https://behold.pictures/video-thumb.jpg');
    });

    it('returns null when no renderable media URL exists', () => {
        assert.equal(normalizeBeholdPost({ id: '999', mediaType: 'IMAGE' }), null);
    });
});

describe('mergeArchivePosts (30-post cap, deduplication & safe deletion)', () => {
    it('enforces maximum 30 posts, deduplicates, and flags oldest Cloudinary asset for deletion', async () => {
        const existing = Array.from({ length: 30 }, (_, idx) => {
            const day = String(idx + 1).padStart(2, '0');
            return {
                instagramPostId: `post_${day}`,
                caption: `Post ${day}`,
                mediaType: 'IMAGE',
                mediaUrl: `https://res.cloudinary.com/demo/image/upload/amiti-instagram/ig_post_${day}.jpg`,
                cloudinaryPublicId: `amiti-instagram/ig_post_${day}`,
                sourceMediaUrl: `https://behold.pictures/post_${day}.jpg`,
                permalink: `https://www.instagram.com/p/post_${day}/`,
                publishedAt: `2026-11-${day}T10:00:00+0000`,
                archivedAt: '2026-12-01T00:00:00.000Z'
            };
        });

        const incoming = [
            // Newest post (31st overall)
            {
                id: 'post_new_31',
                mediaType: 'IMAGE',
                caption: 'Brand new post',
                permalink: 'https://www.instagram.com/p/post_new_31/',
                timestamp: '2026-12-18T12:00:00+0000',
                sizes: { large: { mediaUrl: 'https://behold.pictures/post_new_31.jpg' } }
            },
            // Duplicate of existing post_30
            {
                id: 'post_30',
                mediaType: 'IMAGE',
                caption: 'Post 30',
                permalink: 'https://www.instagram.com/p/post_30/',
                timestamp: '2026-11-30T10:00:00+0000',
                sizes: { large: { mediaUrl: 'https://behold.pictures/post_30.jpg' } }
            }
        ];

        const mockUpload = async (_url, postId) => ({
            secureUrl: `https://res.cloudinary.com/demo/image/upload/amiti-instagram/ig_${postId}.jpg`,
            publicId: `amiti-instagram/ig_${postId}`
        });

        const result = await mergeArchivePosts(existing, incoming, {
            cloudinary: { cloudName: 'demo', apiKey: 'k', apiSecret: 's', folder: 'amiti-instagram' },
            uploadFn: mockUpload,
            maxPosts: 30
        });

        assert.equal(result.posts.length, 30);
        assert.equal(result.addedCount, 1);
        assert.equal(result.uploadedCount, 1);
        assert.equal(result.posts[0].instagramPostId, 'post_new_31');
        assert.equal(result.posts[29].instagramPostId, 'post_02');
        assert.deepEqual(result.publicIdsToDelete, ['amiti-instagram/ig_post_01']);
    });

    it('never deletes an asset still referenced by a retained post or outside folder', async () => {
        const existing = [
            {
                instagramPostId: 'retained_1',
                mediaType: 'IMAGE',
                mediaUrl: 'https://res.cloudinary.com/demo/shared.jpg',
                cloudinaryPublicId: 'amiti-instagram/shared',
                publishedAt: '2026-12-10T10:00:00+0000'
            },
            {
                instagramPostId: 'dropped_shared',
                mediaType: 'IMAGE',
                mediaUrl: 'https://res.cloudinary.com/demo/shared.jpg',
                cloudinaryPublicId: 'amiti-instagram/shared',
                publishedAt: '2026-11-01T10:00:00+0000'
            },
            {
                instagramPostId: 'dropped_unrelated',
                mediaType: 'IMAGE',
                mediaUrl: 'https://res.cloudinary.com/demo/other.jpg',
                cloudinaryPublicId: 'other-folder/unrelated',
                publishedAt: '2026-10-01T10:00:00+0000'
            }
        ];

        const result = await mergeArchivePosts(existing, [], {
            cloudinary: { cloudName: 'demo', apiKey: 'k', apiSecret: 's', folder: 'amiti-instagram' },
            maxPosts: 1
        });

        assert.deepEqual(result.publicIdsToDelete, []);
    });

    it('falls back to sourceMediaUrl if Cloudinary upload fails', async () => {
        const result = await mergeArchivePosts([], [
            {
                id: 'fail_1',
                mediaType: 'IMAGE',
                permalink: 'https://www.instagram.com/p/fail_1/',
                timestamp: '2026-12-18T12:00:00+0000',
                sizes: { large: { mediaUrl: 'https://behold.pictures/fail_1.jpg' } }
            }
        ], {
            cloudinary: { cloudName: 'demo', apiKey: 'k', apiSecret: 's' },
            uploadFn: async () => { throw new Error('Network error'); }
        });

        assert.equal(result.posts.length, 1);
        assert.equal(result.posts[0].mediaUrl, 'https://behold.pictures/fail_1.jpg');
        assert.equal(result.posts[0].cloudinaryPublicId, null);
    });
});

describe('cleanupDroppedAssets', () => {
    it('handles failed Cloudinary deletions gracefully without throwing', async () => {
        const calls = [];
        const res = await cleanupDroppedAssets(
            ['amiti-instagram/ig_1', 'amiti-instagram/ig_2'],
            { cloudName: 'demo', apiKey: 'k', apiSecret: 's' },
            async (pid) => {
                calls.push(pid);
                if (pid.endsWith('1')) throw new Error('Simulated destroy error');
                return 'ok';
            }
        );

        assert.equal(calls.length, 2);
        assert.equal(res.deletedCount, 1);
        assert.equal(res.failedCount, 1);
    });
});

describe('signCloudinaryParams', () => {
    it('produces deterministic SHA-1 signature', () => {
        const sig = signCloudinaryParams({ timestamp: 1700000000, public_id: 'amiti/ig_1' }, 'secret');
        assert.equal(sig.length, 40);
    });
});
