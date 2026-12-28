/**
 * Amiti Social Welfare Society — Permanent Instagram Gallery Archive Loader
 * Loads up to 30 archived posts (newest first) from data/instagram-posts.json
 * and renders them into the existing polaroid gallery.
 */
(function () {
    const ARCHIVE_URL = 'data/instagram-posts.json';
    const MAX_CAPTION_LENGTH = 90;
    const HOME_PREVIEW_COUNT = 4;
    const MAX_GALLERY_POSTS = 30;

    function formatCaption(caption) {
        if (!caption || typeof caption !== 'string') {
            return 'Amiti Social Welfare Society';
        }
        const cleaned = caption.replace(/\s+/g, ' ').trim();
        if (!cleaned) return 'Amiti Social Welfare Society';
        if (cleaned.length <= MAX_CAPTION_LENGTH) return cleaned;
        return `${cleaned.slice(0, MAX_CAPTION_LENGTH - 1).trimEnd()}…`;
    }

    function setStatus(type, message) {
        const statusEl = document.getElementById('instagram-gallery-status');
        if (!statusEl) return;
        if (!message) {
            statusEl.hidden = true;
            statusEl.textContent = '';
            statusEl.className = 'instagram-gallery-status';
            return;
        }
        statusEl.hidden = false;
        statusEl.className = `instagram-gallery-status is-${type}`;
        statusEl.textContent = message;
    }

    function createPolaroidCard(post, { allowRemove = true } = {}) {
        const imageUrl = post?.mediaUrl || post?.sourceMediaUrl;
        if (!imageUrl) return null;

        const captionText = formatCaption(post.caption);
        const card = document.createElement('a');
        card.className = 'gallery-item gallery-item-link';
        card.href = post.permalink || 'https://www.instagram.com/amiti_aws/';
        card.target = '_blank';
        card.rel = 'noopener noreferrer';
        card.setAttribute('aria-label', `${captionText} (opens Instagram in a new tab)`);

        const mediaWrap = document.createElement('div');
        mediaWrap.className = 'gallery-media-wrap';

        const img = document.createElement('img');
        img.src = imageUrl;
        img.alt = captionText;
        img.loading = 'lazy';
        img.decoding = 'async';
        img.addEventListener('error', () => {
            if (post.sourceMediaUrl && img.src !== post.sourceMediaUrl) {
                img.src = post.sourceMediaUrl;
            } else if (allowRemove) {
                card.remove();
            }
        });
        mediaWrap.appendChild(img);

        const captionEl = document.createElement('div');
        captionEl.className = 'gallery-caption';
        captionEl.textContent = captionText;

        card.appendChild(mediaWrap);
        card.appendChild(captionEl);
        return card;
    }

    async function loadInstagramArchive() {
        const fullGrid = document.getElementById('full-instagram-gallery');
        const homeGrid = document.getElementById('home-instagram-gallery');
        const staticAnchor = fullGrid ? fullGrid.firstChild : null;

        setStatus('loading', 'Loading latest Instagram posts…');

        try {
            const response = await fetch(ARCHIVE_URL, {
                method: 'GET',
                headers: { Accept: 'application/json' }
            });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const data = await response.json();
            const posts = (Array.isArray(data?.posts) ? data.posts : []).slice(0, MAX_GALLERY_POSTS);

            if (posts.length === 0) {
                setStatus('empty', 'No archived Instagram posts yet. Showing field highlights.');
                return;
            }

            if (fullGrid) {
                const fragment = document.createDocumentFragment();
                posts.forEach((post) => {
                    const card = createPolaroidCard(post);
                    if (card) fragment.appendChild(card);
                });
                fullGrid.insertBefore(fragment, staticAnchor);
            }

            if (homeGrid && posts.length >= HOME_PREVIEW_COUNT) {
                homeGrid.innerHTML = '';
                const backupQueue = posts.slice(HOME_PREVIEW_COUNT);
                posts.slice(0, HOME_PREVIEW_COUNT).forEach((post) => {
                    const card = createPolaroidCard(post, { allowRemove: false });
                    if (!card) return;
                    const img = card.querySelector('img');
                    if (img) {
                        img.addEventListener('error', () => {
                            if (post.sourceMediaUrl && img.src !== post.sourceMediaUrl) {
                                img.src = post.sourceMediaUrl;
                                return;
                            }
                            const nextPost = backupQueue.shift();
                            const nextUrl = nextPost ? (nextPost.mediaUrl || nextPost.sourceMediaUrl) : '';
                            if (nextPost && nextUrl) {
                                card.href = nextPost.permalink || 'https://www.instagram.com/amiti_aws/';
                                img.src = nextUrl;
                                img.alt = formatCaption(nextPost.caption);
                                const capEl = card.querySelector('.gallery-caption');
                                if (capEl) capEl.textContent = formatCaption(nextPost.caption);
                            } else {
                                img.src = 'asset/school_camp.webp';
                            }
                        });
                    }
                    homeGrid.appendChild(card);
                });
            }

            setStatus('none', '');
        } catch (err) {
            console.warn('[Instagram Archive] Could not load archived posts:', err?.message || err);
            setStatus('error', 'Live Instagram archive is currently unavailable. Showing archived field photos.');
        }
    }

    document.addEventListener('DOMContentLoaded', loadInstagramArchive);
})();
