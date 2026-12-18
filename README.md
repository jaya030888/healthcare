# Amiti Social Welfare Society — Website & Instagram API Integration

Official website for **Amiti Social Welfare Society** (`https://amitihealthcare.org`), including a custom **Node.js + Express** backend that integrates the official **Meta Instagram API with Instagram Login** into the existing *"Moments from the Field"* and *"Stories from the Field"* gallery sections.

---

## 1. Architecture Overview

- **Frontend (Static HTML / CSS / Vanilla JS):**
  - Hosted on GitHub Pages via `.github/workflows/static.yml`.
  - Preserves the existing site design, typography, polaroid gallery styling, and responsive grid.
  - `js/instagram.js` fetches posts from the backend endpoint (`GET /api/instagram`) without ever handling or exposing Instagram access tokens.
  - If the backend is unavailable or not yet authorised, the existing static field photos remain visible as a graceful fallback.
- **Backend (Node.js + Express):**
  - Located in `backend/` and deployable independently (e.g., on Render).
  - Proxies requests to `https://graph.instagram.com/<INSTAGRAM_API_VERSION>/me/media` using the `instagram_business_basic` permission.
  - Handles `IMAGE`, `VIDEO` (using `thumbnail_url`), and `CAROUSEL_ALBUM` (including `children` media), cursor-based pagination (`after`), in-memory caching, request timeouts, CORS restrictions, and token expiry/refresh.
  - Includes a mock dataset (`backend/data/mockInstagram.js`) so the gallery can be developed and tested before the Instagram account owner completes authorisation.

---

## 2. Folder Structure

```text
healthcare/
├── index.html                  # Existing SPA (gallery hooks & instagram-api-url meta tag)
├── style.css                   # Existing styles + Instagram gallery card/status/load-more styles
├── script.js                   # Existing site interactions
├── js/
│   └── instagram.js            # Frontend Instagram gallery loader & pagination
├── asset/                      # Static images & logos
├── docs/                       # Compliance & report PDFs
├── backend/
│   ├── server.js               # Express entry point & CORS/security setup
│   ├── routes/
│   │   └── instagram.js        # /api/instagram, /health, and OAuth /auth/* routes
│   ├── services/
│   │   └── instagramService.js # Meta Graph API client, normalization, caching & token refresh
│   ├── data/
│   │   └── mockInstagram.js    # Mock Instagram feed (15 posts) for pre-authorisation dev
│   ├── test/
│   │   └── instagram.test.js   # Automated unit & HTTP tests (node:test)
│   ├── .env.example            # Environment variable template (no real secrets)
│   ├── .gitignore
│   └── package.json
└── README.md
```

---

## 3. Local Setup Instructions

### Start the Backend

```powershell
cd backend
copy .env.example .env
npm install
npm start
```

By default, `.env.example` sets `USE_MOCK_DATA=true`, so `http://localhost:3001/api/instagram` immediately serves 12 mock posts with cursor pagination (`?after=12`).

### Start the Frontend

From the `healthcare/` directory:

```powershell
python -m http.server 8000
```

Open `http://localhost:8000`. When running on `localhost` or `127.0.0.1`, `js/instagram.js` automatically connects to `http://localhost:3001/api/instagram`.

### Run Backend Tests

```powershell
cd backend
npm test
```

---

## 4. Environment Variable Reference (`backend/.env`)

| Variable | Description | Example |
| --- | --- | --- |
| `PORT` | Port for the Express server | `3001` |
| `NODE_ENV` | `development` or `production` | `production` |
| `INSTAGRAM_API_VERSION` | Meta Graph API version | `v22.0` |
| `INSTAGRAM_ACCESS_TOKEN` | Long-lived Instagram User Access Token (keep secret) | *(empty until authorised)* |
| `INSTAGRAM_APP_ID` | Meta App ID (for OAuth flow) | *(empty until setup)* |
| `INSTAGRAM_APP_SECRET` | Meta App Secret (for OAuth flow, keep secret) | *(empty until setup)* |
| `INSTAGRAM_REDIRECT_URI` | OAuth callback URL | `https://your-backend.onrender.com/api/instagram/auth/callback` |
| `USE_MOCK_DATA` | `true` for mock feed, `false` for live Instagram API | `false` |
| `AUTO_REFRESH_TOKEN` | `true` to auto-refresh long-lived tokens before expiry | `true` |
| `ALLOWED_ORIGINS` | Comma-separated CORS origins | `https://amitihealthcare.org,https://www.amitihealthcare.org` |
| `CACHE_TTL_SECONDS` | In-memory cache lifetime in seconds | `600` |
| `REQUEST_TIMEOUT_MS` | Timeout for upstream Meta API requests (ms) | `8000` |

---

## 5. Meta Developer Configuration & Instagram Account Authorisation

Because Amiti Healthcare's Instagram account owner has not yet authorised the app, follow these steps when ready to go live:

### Step A: Meta Developer & App Setup
1. Log in to [Meta for Developers](https://developers.facebook.com/) and create a **Developer Account** if needed.
2. Click **Create App**, choose **Other** → **Business** (or the **Instagram** use case), and name it (e.g., `Amiti Healthcare Website Gallery`).
3. In the App Dashboard, add **Instagram** (**Instagram API with Instagram Login**).
4. Under **Instagram → API setup with Instagram login**:
   - Note your **Instagram App ID** (`INSTAGRAM_APP_ID`) and **Instagram App Secret** (`INSTAGRAM_APP_SECRET`).
   - Add your **OAuth Redirect URI** (`https://<your-backend-domain>/api/instagram/auth/callback`, and `http://localhost:3001/api/instagram/auth/callback` for local testing).
   - Ensure the **`instagram_business_basic`** permission is enabled.

### Step B: Account Owner Authorisation (No Password Sharing)
The Instagram account (`@amiti_aws`) must be an **Instagram Professional account** (Business or Creator).
1. **Option 1 — Meta App Dashboard Tester Token (Fastest for single-account setup):**
   - In Meta App Dashboard → **App Roles → Roles**, invite the Instagram account owner as an **Instagram Tester**.
   - The owner accepts the invite in their Instagram app (**Settings → Apps and websites → Tester invites**).
   - In the Meta Dashboard under **Instagram API with Instagram Login → Generate access tokens**, the owner clicks **Generate Token**, logs in directly with their Instagram credentials, and grants `instagram_business_basic`.
2. **Option 2 — Server-Side OAuth Flow (`/api/instagram/auth/url`):**
   - Configure `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, and `INSTAGRAM_REDIRECT_URI` on the backend.
   - Open `GET /api/instagram/auth/url` to get the Meta authorisation URL (protected by cryptographic `state` validation).
   - Have the account owner open that URL, log in to Instagram, and approve `instagram_business_basic`.
   - The callback (`/api/instagram/auth/callback`) exchanges the code for a **long-lived token** (valid 60 days).

### Step C: Configure & Enable Live Mode
1. Set `INSTAGRAM_ACCESS_TOKEN` in your backend host's environment variables (never commit it to Git).
2. Set `USE_MOCK_DATA=false` and `AUTO_REFRESH_TOKEN=true`.
3. Restart the backend and verify `GET /api/instagram/health` returns `{"ok":true,"mode":"live","configured":true,...}`.

### Step D: Long-Lived Token Refresh
- Long-lived Instagram tokens expire after **60 days**.
- With `AUTO_REFRESH_TOKEN=true`, `instagramService.js` refreshes the token via `https://graph.instagram.com/refresh_access_token` (`grant_type=ig_refresh_token`) when fewer than 7 days remain.
- Note: If a token expires completely without refresh (Meta error code `190`), the API returns HTTP `401` and the account owner must re-authorise.

---

## 6. Backend API Documentation

### `GET /api/instagram`
Fetches up to 12 posts from the authorised Instagram account (or mock dataset).

- **Query Parameters:**
  - `after` *(optional)*: Cursor string returned by the previous response's `nextCursor`.
- **Success Response (`200 OK`):**
  ```json
  {
    "posts": [
      {
        "id": "1789...",
        "caption": "Community health camp in Bhopal",
        "mediaType": "IMAGE",
        "displayUrl": "https://...",
        "mediaUrl": "https://...",
        "thumbnailUrl": null,
        "permalink": "https://www.instagram.com/p/...",
        "timestamp": "2026-12-10T10:30:00+05:30",
        "children": []
      }
    ],
    "nextCursor": "QVFIU...",
    "hasMore": true
  }
  ```
- **Error Response (`401` / `502` / `503` / `504`):**
  Returns `{ "error": "...", "code": "...", "posts": [], "nextCursor": null, "hasMore": false }`.

### `GET /api/instagram/health`
Returns `{ "ok": true, "mode": "mock" | "live", "configured": true | false, "apiVersion": "v22.0" }`.

---

## 7. Production Deployment (Render + GitHub Pages)

### Backend on Render
1. Create a new **Web Service** on [Render](https://render.com/) connected to your repository.
2. Set **Root Directory** to `backend`.
3. **Build Command:** `npm install`
4. **Start Command:** `npm start`
5. Add **Environment Variables**:
   - `NODE_ENV=production`
   - `INSTAGRAM_API_VERSION=v22.0`
   - `ALLOWED_ORIGINS=https://amitihealthcare.org,https://www.amitihealthcare.org`
   - `CACHE_TTL_SECONDS=600`
   - `USE_MOCK_DATA=false` *(keep `true` until token is added)*
   - `INSTAGRAM_ACCESS_TOKEN=<your-long-lived-token>`
   - `AUTO_REFRESH_TOKEN=true`
6. Deploy and copy your Render service URL (e.g., `https://amiti-instagram-api.onrender.com`).

### Frontend on GitHub Pages
1. Open `index.html` and update the meta tag:
   ```html
   <meta name="instagram-api-url" content="https://amiti-instagram-api.onrender.com/api/instagram">
   ```
2. Commit and push to `main` — `.github/workflows/static.yml` deploys the frontend automatically.

---

## 8. Troubleshooting

- **Gallery shows static photos instead of Instagram:** Verify `<meta name="instagram-api-url">` in `index.html` is set to your deployed backend URL, and check browser DevTools Console/Network for CORS or 503 messages.
- **CORS error in browser:** Ensure `ALLOWED_ORIGINS` on the backend includes the exact frontend origin (`https://amitihealthcare.org`).
- **401 `INSTAGRAM_TOKEN_EXPIRED`:** The 60-day token expired or was revoked. Re-authorise via Meta App Dashboard or `/api/instagram/auth/url` and update `INSTAGRAM_ACCESS_TOKEN`.
- **Missing video thumbnails:** Meta only provides `thumbnail_url` for certain `VIDEO`/Reels items; `normalizeMediaItem` falls back to `media_url` if available and skips items with no renderable URL.
