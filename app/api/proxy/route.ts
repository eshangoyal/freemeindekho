import { proxyEnabled, proxyPath, sign, verify } from "@/lib/sign";

// Relays a stream the browser can't play directly: plain-http streams on an
// https page, streams without CORS headers, and streams that need a referrer
// or user-agent. Only URLs signed by this app are fetched. HLS manifests are
// rewritten so their segments and sub-playlists also go through here.
export const runtime = "nodejs";
export const maxDuration = 30;

// Blocks loopback, private, link-local and metadata addresses, every IPv6
// literal, and *.local / *.internal names. (Names that resolve to private IPs
// aren't resolved here; Vercel functions don't sit on a private network.)
const PRIVATE_HOST =
  /^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.|127\.|10\.|192\.168\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|172\.(1[6-9]|2\d|3[01])\.|\[)/i;

// Media and playlist types passed through as-is; everything else is relabelled.
const ALLOWED_TYPE =
  /^(video\/|audio\/|application\/(vnd\.apple\.mpegurl|x-mpegurl|mpegurl|octet-stream|mp4|dash\+xml|pgp-keys|binary)|binary\/octet-stream|text\/plain)/i;

const SAFE_HEADERS = {
  "access-control-allow-origin": "*",
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; sandbox",
  "referrer-policy": "no-referrer",
};

function blocked(u: URL): boolean {
  return !/^https?:$/.test(u.protocol) || PRIVATE_HOST.test(u.hostname) || /^\d+$/.test(u.hostname);
}

function isManifest(contentType: string, url: string): boolean {
  return /mpegurl/i.test(contentType) || /\.m3u8?($|\?)/i.test(new URL(url).pathname + new URL(url).search);
}

async function rewrite(text: string, base: string, ref: string, ua: string): Promise<string> {
  const lines = text.split(/\r?\n/);
  const out = await Promise.all(
    lines.map(async (line) => {
      const t = line.trim();
      if (!t) return line;
      if (t.startsWith("#")) {
        if (!t.includes('URI="')) return line;
        const parts = t.split(/URI="([^"]*)"/);
        for (let i = 1; i < parts.length; i += 2) {
          const abs = new URL(parts[i], base).href;
          parts[i] = `URI="${proxyPath(abs, ref, ua, await sign(abs, ref, ua))}"`;
        }
        return parts.join("");
      }
      const abs = new URL(t, base).href;
      return proxyPath(abs, ref, ua, await sign(abs, ref, ua));
    })
  );
  return out.join("\n");
}

export async function GET(req: Request) {
  if (!proxyEnabled()) return new Response("Proxy disabled", { status: 404, headers: SAFE_HEADERS });

  const q = new URL(req.url).searchParams;
  const url = q.get("u") || "";
  const ref = q.get("r") || "";
  const ua = q.get("a") || "";
  const sig = q.get("s") || "";

  if (url.length > 4096 || ref.length > 1024 || ua.length > 1024) {
    return new Response("Too long", { status: 414, headers: SAFE_HEADERS });
  }
  if (!(await verify(sig, url, ref, ua))) return new Response("Bad signature", { status: 403, headers: SAFE_HEADERS });

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return new Response("Bad url", { status: 400, headers: SAFE_HEADERS });
  }
  if (blocked(target)) return new Response("Blocked", { status: 400, headers: SAFE_HEADERS });

  const headers: Record<string, string> = {
    "user-agent": ua || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
  };
  if (ref) {
    headers.referer = ref;
    try {
      headers.origin = new URL(ref).origin;
    } catch {}
  }
  const range = req.headers.get("range");
  if (range) headers.range = range;

  // Follow redirects by hand so every hop gets the same address check.
  let upstream: Response | null = null;
  let current = target;
  try {
    for (let hop = 0; hop < 5; hop++) {
      const res = await fetch(current.href, { headers, redirect: "manual", signal: AbortSignal.timeout(15000) });
      const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!loc) {
        upstream = res;
        break;
      }
      current = new URL(loc, current);
      if (blocked(current)) return new Response("Blocked", { status: 400, headers: SAFE_HEADERS });
    }
  } catch {
    return new Response("Upstream unreachable", { status: 502, headers: SAFE_HEADERS });
  }
  if (!upstream) return new Response("Too many redirects", { status: 502, headers: SAFE_HEADERS });
  if (!upstream.ok && upstream.status !== 206) {
    return new Response(`Upstream ${upstream.status}`, { status: upstream.status === 404 ? 404 : 502, headers: SAFE_HEADERS });
  }

  const ct = upstream.headers.get("content-type") || "";
  const finalUrl = current.href;

  if (isManifest(ct, finalUrl) || /^text\/plain/i.test(ct)) {
    const text = await upstream.text();
    if (text.trimStart().startsWith("#EXTM3U")) {
      return new Response(await rewrite(text, finalUrl, ref, ua), {
        headers: { ...SAFE_HEADERS, "content-type": "application/vnd.apple.mpegurl", "cache-control": "no-cache" },
      });
    }
    return new Response(text, { headers: { ...SAFE_HEADERS, "content-type": "text/plain; charset=utf-8" } });
  }

  // Anything that isn't a media type (including servers that mislabel video
  // segments as text/html or image/*) is relabelled as opaque binary, so the
  // browser can never render it as a page on this origin.
  const passHeaders = new Headers(SAFE_HEADERS);
  passHeaders.set("content-type", ct && ALLOWED_TYPE.test(ct) ? ct : "application/octet-stream");
  for (const h of ["content-length", "content-range", "accept-ranges"]) {
    const v = upstream.headers.get(h);
    if (v) passHeaders.set(h, v);
  }
  passHeaders.set("cache-control", "public, max-age=30");
  return new Response(upstream.body, { status: upstream.status, headers: passHeaders });
}
