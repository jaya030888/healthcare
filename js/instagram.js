/**
 * Amiti Social Welfare Society — Instagram Gallery Integration (Behold JSON Feed)
 * Fetches posts from Behold's public JSON endpoint and renders them using the
 * website's native polaroid .gallery-item cards (with no third-party branding).
 */
(function () {
    const BEHOLD_FEED_URL = 'https://feeds.behold.so/ByWjtCcNXfmIv1wQXYTP';
    const MAX_CAPTION_LENGTH = 90;
    const HOME_PREVIEW_COUNT = 4;

    function formatCaption(caption) {
        if (!caption || typeof caption !== 'string') {
            return 'Amiti Social Welfare Society';
        }
        const cleaned = caption.replace(/\s+/g, ' ').trim();
        if (!cleaned) return 'Amiti Social Welfare Society';
        if (cleaned.length <= MAX_CAPTION_LENGTH) return cleaned;
        return `${cleaned.slice(0, MAX_CAPTION_LENGTH - 1).trimEnd()}…`;
    }

    function getPostImageUrl(post) {
        if (!post || typeof post !== 'object') return '';
        if (post.mediaType === 'VIDEO') {
            return post.thumbnailUrl || post.sizes?.medium?.mediaUrl || post.sizes?.large?.mediaUrl || post.mediaUrl || '';
        }
        return post.sizes?.medium?.mediaUrl || post.sizes?.large?.mediaUrl || post.mediaUrl || post.thumbnailUrl || '';
    }

    function createPolaroidCard(post) {
        const imageUrl = getPostImageUrl(post);
        if (!imageUrl) return null;

        const captionText = formatCaption(post.prunedCaption || post.caption);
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
            card.remove();
        });
        mediaWrap.appendChild(img);

        if (post.mediaType === 'VIDEO') {
            const badge = document.createElement('span');
            badge.className = 'ig-media-badge';
            badge.textContent = 'Video';
            mediaWrap.appendChild(badge);
        }

        const captionEl = document.createElement('div');
        captionEl.className = 'gallery-caption';
        captionEl.textContent = captionText;

        card.appendChild(mediaWrap);
        card.appendChild(captionEl);
        return card;
    }

    async function loadBeholdFeed() {
        try {
            const response = await fetch(BEHOLD_FEED_URL, {
                method: 'GET',
                headers: { Accept: 'application/json' }
            });
            if (!response.ok) return;

            const data = await response.json();
            const posts = Array.isArray(data?.posts) ? data.posts : [];
            if (posts.length === 0) return;

            const fullGrid = document.getElementById('full-instagram-gallery');
            if (fullGrid) {
                const fragment = document.createDocumentFragment();
                posts.forEach((post) => {
                    const card = createPolaroidCard(post);
                    if (card) fragment.appendChild(card);
                });
                // Prepend live Instagram posts before archived field photos
                fullGrid.insertBefore(fragment, fullGrid.firstChild);
            }

            const homeGrid = document.getElementById('home-instagram-gallery');
            if (homeGrid && posts.length >= HOME_PREVIEW_COUNT) {
                homeGrid.innerHTML = '';
                posts.slice(0, HOME_PREVIEW_COUNT).forEach((post) => {
                    const card = createPolaroidCard(post);
                    if (card) homeGrid.appendChild(card);
                });
            }
        } catch (err) {
            console.warn('[Instagram Gallery] Could not load Behold feed:', err?.message || err);
        }
    }

    document.addEventListener('DOMContentLoaded', loadBeholdFeed);
})();
