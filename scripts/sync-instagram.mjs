import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_MAX_POSTS = 30;
const DEFAULT_FEED_ID = 'ByWjtCcNXfmIv1wQXYTP';
const DEFAULT_ARCHIVE_PATH = path.resolve(__dirname, '..', 'data', 'instagram-posts.json');
const DEFAULT_CLOUDINARY_FOLDER = 'amiti-instagram';
const REQUEST_TIMEOUT_MS = 12000;

/**
 * Pick the best renderable image/thumbnail URL from a Behold post object.
 */
export function selectSourceImageUrl(post) {
    if (!post || typeof post !== 'object') return '';
    if (post.mediaType === 'VIDEO') {
        return post.thumbnailUrl || post.sizes?.large?.mediaUrl || post.sizes?.medium?.mediaUrl || post.mediaUrl || '';
    }
    return post.sizes?.large?.mediaUrl || post.sizes?.medium?.mediaUrl || post.mediaUrl || post.thumbnailUrl || '';
}

/**
 * Normalize a Behold JSON post into our permanent archive format.
 */
export function normalizeBeholdPost(post, archivedAt = new Date().toISOString()) {
    if (!post || !post.id) return null;
    const sourceMediaUrl = selectSourceImageUrl(post);
    if (!sourceMediaUrl) return null;

    const rawCaption = typeof post.prunedCaption === 'string' && post.prunedCaption.trim()
        ? post.prunedCaption
        : (typeof post.caption === 'string' ? post.caption : '');

    return {
        instagramPostId: String(post.id),
        caption: rawCaption.replace(/\s+/g, ' ').trim(),
        mediaType: post.mediaType || 'IMAGE',
        mediaUrl: sourceMediaUrl,
        cloudinaryPublicId: null,
        sourceMediaUrl,
        permalink: post.permalink || 'https://www.instagram.com/amiti_aws/',
        publishedAt: post.timestamp || archivedAt,
        archivedAt
    };
}

/**
 * Generate a Cloudinary SHA-1 signature for authenticated API calls.
 */
export function signCloudinaryParams(params, apiSecret) {
    const sorted = Object.keys(params)
        .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
        .sort()
        .map((k) => `${k}=${params[k]}`)
        .join('&');
    return crypto.createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex');
}

/**
 * Upload an image URL to Cloudinary inside the configured folder.
 */
export async function uploadToCloudinary(sourceUrl, postId, config, fetchImpl = globalThis.fetch) {
    const { cloudName, apiKey, apiSecret, folder = DEFAULT_CLOUDINARY_FOLDER } = config;
    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = `${folder}/ig_${postId}`;

    const signature = signCloudinaryParams({
        overwrite: 'false',
        public_id: publicId,
        timestamp
    }, apiSecret);

    const form = new FormData();
    form.append('file', sourceUrl);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('public_id', publicId);
    form.append('overwrite', 'false');
    form.append('signature', signature);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const res = await fetchImpl(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
            method: 'POST',
            body: form,
            signal: controller.signal
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.secure_url) {
            throw new Error(data?.error?.message || `Cloudinary HTTP ${res.status}`);
        }
        return {
            secureUrl: data.secure_url,
            publicId: data.public_id || publicId
        };
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Delete a single Cloudinary asset by public_id (authenticated destroy API).
 */
export async function deleteFromCloudinary(publicId, config, fetchImpl = globalThis.fetch) {
    const { cloudName, apiKey, apiSecret, folder = DEFAULT_CLOUDINARY_FOLDER } = config;
    if (!publicId || !publicId.startsWith(`${folder}/`)) {
        throw new Error(`Refusing to delete asset outside folder "${folder}": ${publicId}`);
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams({
        invalidate: 'true',
        public_id: publicId,
        timestamp
    }, apiSecret);

    const form = new FormData();
    form.append('public_id', publicId);
    form.append('invalidate', 'true');
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const res = await fetchImpl(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
            method: 'POST',
            body: form,
            signal: controller.signal
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || (data.result !== 'ok' && data.result !== 'not found')) {
            throw new Error(data?.error?.message || `Cloudinary destroy HTTP ${res.status}`);
        }
        return data.result;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Merge incoming Behold posts into the existing archive, enforce maxPosts (newest first),
 * and return both retained posts and safe deletion candidates.
 */
export async function mergeArchivePosts(existingPosts, incomingPosts, options = {}) {
    const {
        cloudinary = null,
        uploadFn = uploadToCloudinary,
        archivedAt = new Date().toISOString(),
        maxPosts = DEFAULT_MAX_POSTS
    } = options;

    const hasCloudinary = Boolean(cloudinary?.cloudName && cloudinary?.apiKey && cloudinary?.apiSecret);
    const byId = new Map();

    for (const existing of existingPosts) {
        if (existing?.instagramPostId) {
            byId.set(String(existing.instagramPostId), { ...existing });
        }
    }

    let addedCount = 0;
    let uploadedCount = 0;

    for (const rawPost of incomingPosts) {
        const normalized = normalizeBeholdPost(rawPost, archivedAt);
        if (!normalized) continue;

        const existing = byId.get(normalized.instagramPostId);
        if (!existing) {
            if (hasCloudinary) {
                try {
                    const uploaded = await uploadFn(normalized.sourceMediaUrl, normalized.instagramPostId, cloudinary);
                    normalized.mediaUrl = uploaded.secureUrl;
                    normalized.cloudinaryPublicId = uploaded.publicId;
                    uploadedCount += 1;
                } catch (err) {
                    console.warn(`[Sync] Cloudinary upload failed for ${normalized.instagramPostId}: ${err.message}`);
                }
            }
            byId.set(normalized.instagramPostId, normalized);
            addedCount += 1;
        } else if (!existing.cloudinaryPublicId && hasCloudinary) {
            try {
                const uploaded = await uploadFn(normalized.sourceMediaUrl, existing.instagramPostId, cloudinary);
                existing.mediaUrl = uploaded.secureUrl;
                existing.cloudinaryPublicId = uploaded.publicId;
                uploadedCount += 1;
            } catch (err) {
                console.warn(`[Sync] Cloudinary backfill failed for ${existing.instagramPostId}: ${err.message}`);
            }
        }
    }

    const sorted = Array.from(byId.values()).sort(
        (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );

    const retained = sorted.slice(0, maxPosts);
    const dropped = sorted.slice(maxPosts);

    const retainedPublicIds = new Set(
        retained.map((p) => p.cloudinaryPublicId).filter(Boolean)
    );
    const folderPrefix = `${cloudinary?.folder || DEFAULT_CLOUDINARY_FOLDER}/`;
    const publicIdsToDelete = dropped
        .map((p) => p.cloudinaryPublicId)
        .filter((pid) => pid && pid.startsWith(folderPrefix) && !retainedPublicIds.has(pid));

    return {
        posts: retained,
        removedPosts: dropped,
        publicIdsToDelete: Array.from(new Set(publicIdsToDelete)),
        addedCount,
        uploadedCount
    };
}

/**
 * Safely delete dropped Cloudinary assets only after the archive has been persisted.
 */
export async function cleanupDroppedAssets(publicIdsToDelete, cloudinary, deleteFn = deleteFromCloudinary) {
    if (!publicIdsToDelete.length) return { deletedCount: 0, failedCount: 0 };
    if (!cloudinary?.cloudName || !cloudinary?.apiKey || !cloudinary?.apiSecret) {
        return { deletedCount: 0, failedCount: 0 };
    }

    let deletedCount = 0;
    let failedCount = 0;
    for (const publicId of publicIdsToDelete) {
        try {
            await deleteFn(publicId, cloudinary);
            deletedCount += 1;
        } catch (err) {
            failedCount += 1;
            console.warn(`[Sync] Failed to delete Cloudinary asset ${publicId}: ${err.message}`);
        }
    }
    return { deletedCount, failedCount };
}

export function resolveBeholdFeedUrl() {
    const rawUrl = (process.env.BEHOLD_FEED_URL || '').trim();
    if (rawUrl) return rawUrl;
    const feedId = (process.env.BEHOLD_FEED_ID || DEFAULT_FEED_ID).trim();
    return `https://feeds.behold.so/${feedId}`;
}

export async function runSync() {
    const feedUrl = resolveBeholdFeedUrl();
    const archivePath = process.env.ARCHIVE_PATH || DEFAULT_ARCHIVE_PATH;
    const maxPosts = Number(process.env.MAX_POSTS) || DEFAULT_MAX_POSTS;
    const cloudinary = {
        cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
        apiKey: process.env.CLOUDINARY_API_KEY || '',
        apiSecret: process.env.CLOUDINARY_API_SECRET || '',
        folder: process.env.CLOUDINARY_FOLDER || DEFAULT_CLOUDINARY_FOLDER
    };

    let existingArchive = { lastSyncedAt: null, username: 'amiti_aws', posts: [] };
    try {
        const raw = await fs.readFile(archivePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.posts)) {
            existingArchive = parsed;
        }
    } catch {
        // Archive doesn't exist yet; start fresh
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let beholdData;
    try {
        const res = await fetch(feedUrl, {
            headers: { Accept: 'application/json' },
            signal: controller.signal
        });
        if (!res.ok) {
            throw new Error(`Behold feed returned HTTP ${res.status}`);
        }
        beholdData = await res.json();
    } finally {
        clearTimeout(timer);
    }

    const incomingPosts = Array.isArray(beholdData?.posts) ? beholdData.posts : [];
    const nowIso = new Date().toISOString();
    const {
        posts,
        removedPosts,
        publicIdsToDelete,
        addedCount,
        uploadedCount
    } = await mergeArchivePosts(existingArchive.posts, incomingPosts, {
        cloudinary,
        archivedAt: nowIso,
        maxPosts
    });

    const updatedArchive = {
        lastSyncedAt: nowIso,
        username: beholdData?.username || existingArchive.username || 'amiti_aws',
        totalPosts: posts.length,
        posts
    };

    // Save the new archive BEFORE deleting any old Cloudinary assets
    await fs.mkdir(path.dirname(archivePath), { recursive: true });
    await fs.writeFile(archivePath, `${JSON.stringify(updatedArchive, null, 2)}\n`, 'utf8');

    const { deletedCount, failedCount } = await cleanupDroppedAssets(publicIdsToDelete, cloudinary);

    console.log(
        `Sync complete: ${posts.length} posts retained (${addedCount} new, ${uploadedCount} uploaded, ${removedPosts.length} pruned, ${deletedCount} Cloudinary deleted, ${failedCount} delete failures).`
    );
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
    runSync().catch((err) => {
        console.error('[Sync] Fatal error:', err.message);
        process.exit(1);
    });
}
