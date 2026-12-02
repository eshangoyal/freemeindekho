# FreeMeinDekho — free live TV in the browser

A small Next.js app that streams the ~11,000 public channels listed in
[iptv-org/iptv](https://github.com/iptv-org/iptv).

- Home page with rows per category (News, Movies, Sports…), "See all" opens a paged grid
- Pick a country, hide unreliable (geo-blocked / not 24/7) channels, or search by name
- Favorites and recently watched (saved in the browser)
- HLS playback with hls.js, with prev/next and auto-fallback to a relay
- Made by Eshan. Channel data from iptv-org/iptv (Unlicense)
- Keyboard: `/` search, `n` / `p` next / previous channel, `Esc` clear search
- Works on phones

## How it works

| Path | What it does |
| --- | --- |
| `app/api/channels` | Fetches `index.m3u` plus the countries and categories lists from iptv-org, parses them, and returns compact JSON. Vercel's CDN caches it for 6 h, so new channels appear without a redeploy. |
| `app/api/proxy` | Relay for streams a browser can't play directly: plain `http://` streams on an https site, streams without CORS, and streams that need a referrer or user-agent. It only fetches URLs signed with `PROXY_SECRET`, and rewrites HLS manifests so their segments are signed too. Private/internal addresses are blocked (on every redirect hop), and responses are sandboxed so nothing relayed can run as a page on this site. |
| `components/Player.tsx` | Tries the direct URL first, then the relay, then shows "Try next channel". |

The adult category is hidden.

## Run locally

```bash
npm install
echo "PROXY_SECRET=$(openssl rand -hex 32)" > .env.local
npm run dev
```

## Deploy to Vercel

```bash
npx vercel login
npx vercel link --yes
openssl rand -hex 32 | npx vercel env add PROXY_SECRET production
npx vercel deploy --prod
```

Without `PROXY_SECRET` the app still works, but http-only and referrer-locked
channels won't play.

## Security

- `PROXY_SECRET` lives only in `.env.local` (git-ignored) and Vercel env vars; it never reaches the browser.
- The whole site sends a strict CSP, `X-Frame-Options: DENY`, `nosniff` and HSTS (see `next.config.mjs`).
- Tip: turn on Vercel **Spend Management** and a **Firewall rate limit** on `/api/proxy` so nobody can run up your bandwidth.

**Bandwidth note:** relayed streams pass through Vercel and count toward your
plan's data transfer (Hobby includes 100 GB/month). Direct streams don't.
