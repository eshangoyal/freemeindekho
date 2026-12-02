import { parseM3U } from "@/lib/m3u";
import { proxyEnabled, sign } from "@/lib/sign";

// Pulls the live playlist from the iptv-org/iptv repo, so new channels show up
// without a redeploy. Vercel's CDN caches the result for 6 hours.
export const dynamic = "force-dynamic";

const BASE = "https://iptv-org.github.io";
const HIDDEN_CATEGORIES = new Set(["xxx"]);

type Country = { name: string; code: string; flag: string };
type Category = { id: string; name: string };

export async function GET() {
  const get = (path: string) =>
    fetch(`${BASE}${path}`, { cache: "no-store", signal: AbortSignal.timeout(20000) }).then((r) => {
      if (!r.ok) throw new Error(`${path} ${r.status}`);
      return r;
    });
  let m3u: string, countries: Country[], categories: Category[];
  try {
    [m3u, countries, categories] = await Promise.all([
      get("/iptv/index.m3u").then((r) => r.text()),
      get("/api/countries.json").then((r) => r.json()),
      get("/api/categories.json").then((r) => r.json()),
    ]);
  } catch {
    return new Response(JSON.stringify({ error: "Channel list is temporarily unavailable" }), {
      status: 502,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }

  const proxy = proxyEnabled();
  const channels = parseM3U(m3u).filter((c) => !c.g.some((g) => HIDDEN_CATEGORIES.has(g)));
  if (proxy) {
    await Promise.all(channels.map(async (c) => (c.s = await sign(c.u, c.r, c.a))));
  }

  const usedCountries = new Set(channels.map((c) => c.c).filter(Boolean));
  const usedCategories = new Set(channels.flatMap((c) => c.g));

  const body = {
    updated: new Date().toISOString(),
    proxy,
    countries: countries
      .filter((c) => usedCountries.has(c.code))
      .map((c) => ({ code: c.code, name: c.name, flag: c.flag })),
    categories: categories
      .filter((c) => usedCategories.has(c.id) && !HIDDEN_CATEGORIES.has(c.id))
      .map((c) => ({ id: c.id, name: c.name })),
    channels,
  };

  return new Response(JSON.stringify(body), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, s-maxage=21600, stale-while-revalidate=86400",
    },
  });
}
