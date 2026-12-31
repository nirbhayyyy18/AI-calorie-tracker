# Deployment Guide — Vercel Hobby + Google Cloud `e2-micro` VM

Single GitHub repository: `ai-calorie-tracker/` (`frontend/`, `backend/`, `docs/`).

---

## Pre-Deployment Security Checklist

1. **Rotate credentials** if any key was ever pasted into chat/logs:
   - Supabase Database Password (`DATABASE_URL`)
   - Supabase Secret Key (`SUPABASE_SERVICE_ROLE_KEY`)
   - Google Gemini API Key (`GEMINI_API_KEY`)
2. Confirm `.env` and `.env.local` are **NOT** tracked by Git (`git status`).
3. Ensure `meal-photos` bucket in Supabase Storage remains **Private** (`public: false`).

---

## 1. Backend Deployment — Google Cloud Compute Engine (`e2-micro` Free Tier)

### Free-Tier Limits to Verify First
- Allowed regions: `us-west1`, `us-central1`, or `us-east1`
- Machine type: `e2-micro` (non-preemptible)
- Disk: `<= 30 GB` Standard Persistent Disk (`pd-standard`)
- Outbound transfer: `1 GB/month` from North America free (set a **GCP Budget Alert**!)

### Steps on the VM (Ubuntu 22.04/24.04)
```bash
# 1. Install Node.js 22 LTS + PM2 + Caddy (automatic HTTPS)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git caddy
sudo npm install -g pm2

# 2. Clone the repo & build backend
git clone https://github.com/<your-username>/ai-calorie-tracker.git
cd ai-calorie-tracker/backend
npm ci
npm run build

# 3. Create production .env (never commit)
cp .env.example .env
nano .env
# Set NODE_ENV=production, PORT=4000, WEB_ORIGIN=https://<your-vercel-app>.vercel.app,
# DATABASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY

# 4. Start persistently with PM2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

### HTTPS Reverse Proxy with Caddy
```text
# /etc/caddy/Caddyfile
api.yourdomain.com {
  reverse_proxy localhost:4000
}
```
```bash
sudo systemctl reload caddy
```
Probe: `https://api.yourdomain.com/api/v1/health`

---

## 2. Frontend Deployment — Vercel Hobby

1. Push the single `ai-calorie-tracker` repository to GitHub.
2. In Vercel → **Add New Project** → import `ai-calorie-tracker`.
3. Set **Root Directory** to `frontend`.
4. Add Environment Variables:
   - `NEXT_PUBLIC_API_BASE_URL` = `https://api.yourdomain.com`
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = your publishable/anon key
   - `NEXT_PUBLIC_DEFAULT_TIMEZONE` = `Asia/Kolkata`
5. **NEVER** add `GEMINI_API_KEY` or `SUPABASE_SERVICE_ROLE_KEY` to Vercel frontend env vars!
6. Deploy, then copy the Vercel URL back into `backend/.env` as `WEB_ORIGIN` and run `pm2 restart ai-calorie-tracker-api --update-env`.
7. In Supabase Dashboard → **Authentication → URL Configuration**, add your Vercel URL to **Site URL** and **Redirect URLs**.
