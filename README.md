# Amiti Social Welfare Society — Website & Permanent Instagram Archive

Official website for **Amiti Social Welfare Society** (`https://amitihealthcare.org`), featuring an automated **30-post rolling Instagram Gallery Archive**:

`Instagram (@amiti_aws) → Behold JSON Feed → GitHub Actions → Cloudinary → data/instagram-posts.json → Website`

---

## 1. Architecture Overview

- **Zero Dedicated Backend / Zero Database:** Runs on GitHub Pages + GitHub Actions + Cloudinary's free tier.
- **Daily Sync (`.github/workflows/instagram-sync.yml`):** Runs once per day (`02:00 UTC`) and supports manual runs via `workflow_dispatch`.
- **Strict 30-Post Rolling Limit:**
  1. Fetches the Behold JSON feed and deduplicates by `instagramPostId`.
  2. Uploads new images to Cloudinary folder `amiti-instagram` (`amiti-instagram/ig_<id>`).
  3. Sorts newest first (`publishedAt DESC`) and keeps only the **30 most recent posts**.
  4. Saves `data/instagram-posts.json` first, then safely deletes any pruned posts (>30) from Cloudinary (`image/destroy`), never deleting retained or unrelated assets.
- **Frontend (`js/instagram.js`):** Loads up to 30 posts from `data/instagram-posts.json` (newest first), renders native polaroid cards with lazy loading, includes loading/empty/error states, and keeps archived static field photos as fallback.

---

## 2. Folder Structure

```text
healthcare/
├── .github/workflows/
│   ├── static.yml                  # Deploys site to GitHub Pages
│   └── instagram-sync.yml          # Daily Behold → Cloudinary → 30-post JSON archive sync
├── data/
│   └── instagram-posts.json        # Permanent 30-post Instagram archive (newest first)
├── scripts/
│   ├── sync-instagram.mjs          # Zero-dependency Node.js sync & Cloudinary uploader/pruner
│   └── sync-instagram.test.js      # Automated unit tests (node:test)
├── js/
│   └── instagram.js                # Frontend archive loader & status states
├── index.html
├── style.css
├── script.js
├── privacy.html
├── asset/
└── docs/
```

---

## 3. GitHub Secrets Required

In your GitHub repository (**Settings → Secrets and variables → Actions → New repository secret**), configure:

| Secret Name | Value |
| --- | --- |
| `BEHOLD_FEED_URL` | `https://feeds.behold.so/ByWjtCcNXfmIv1wQXYTP` *(for `@amiti_aws`; or your chosen Behold JSON URL)* |
| `CLOUDINARY_CLOUD_NAME` | `uxvnhrzz` |
| `CLOUDINARY_API_KEY` | `331453615735242` |
| `CLOUDINARY_API_SECRET` | *(copy from Cloudinary Dashboard → View API Keys)* |

---

## 4. Manual Workflow Execution & Local Testing

- **Run manually on GitHub:** Open **Actions → Instagram Gallery Sync → Run workflow**.
- **Run unit tests locally:**
  ```powershell
  node --test scripts/sync-instagram.test.js
  ```
- **Run sync locally:**
  ```powershell
  node scripts/sync-instagram.mjs
  ```

---

## 5. Behold Free Plan Limitations

- Behold's free JSON feed returns only the **6 most recent posts** and refreshes on Behold's schedule (typically once per day on the Free plan).
- Historical posts older than the latest 6 prior to starting this archive cannot be retrieved from Behold's free feed. Going forward, up to 30 posts are retained in Cloudinary and `data/instagram-posts.json` (provided no more than 6 posts are published between syncs).
