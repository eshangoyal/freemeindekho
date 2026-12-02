"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Player from "@/components/Player";
import type { Channel } from "@/lib/m3u";

type Data = {
  updated: string;
  proxy: boolean;
  countries: { code: string; name: string; flag: string }[];
  categories: { id: string; name: string }[];
  channels: Channel[];
};

type Tab = "home" | "all" | "favorites" | "recent";
type Route = { tab: Tab; cat: string; q: string; page: number };

const PER_PAGE = 48;
const SHELF_SIZE = 14;
const MAX_SHELVES = 8;
const SHELF_ORDER = [
  "news", "entertainment", "movies", "sports", "music", "kids", "series", "documentary",
  "general", "comedy", "lifestyle", "business", "education", "science", "cooking", "travel",
];
const UNRELIABLE = new Set(["Geo-blocked", "Not 24/7"]);
const keyOf = (c: Channel) => `${c.id}|${c.u}`;

/* ---------- URL state (so Back/Forward and shared links work) ---------- */

function readRoute(): Route {
  const p = new URLSearchParams(location.search);
  const tab = (p.get("tab") as Tab) || "home";
  return {
    tab: ["home", "all", "favorites", "recent"].includes(tab) ? tab : "home",
    cat: p.get("cat") || "",
    q: p.get("q") || "",
    page: Math.max(1, parseInt(p.get("page") || "1", 10) || 1),
  };
}

function routeUrl(r: Route): string {
  const p = new URLSearchParams();
  if (r.tab !== "home") p.set("tab", r.tab);
  if (r.cat) p.set("cat", r.cat);
  if (r.q) p.set("q", r.q);
  if (r.page > 1) p.set("page", String(r.page));
  const s = p.toString();
  return s ? `?${s}` : location.pathname;
}

function useRoute() {
  const [route, setRoute] = useState<Route>({ tab: "home", cat: "", q: "", page: 1 });
  useEffect(() => {
    setRoute(readRoute());
    const onPop = () => setRoute(readRoute());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback((next: Partial<Route>, opts: { replace?: boolean; scroll?: boolean } = {}) => {
    setRoute((prev) => {
      const r = { ...prev, ...next };
      history[opts.replace ? "replaceState" : "pushState"](null, "", routeUrl(r));
      return r;
    });
    if (opts.scroll !== false) window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  return [route, go] as const;
}

function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) setValue(JSON.parse(raw));
    } catch {}
    loaded.current = true;
  }, [key]);
  useEffect(() => {
    if (loaded.current) localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue] as const;
}

/* ---------- small pieces ---------- */

function Logo({ c }: { c: Channel }) {
  const [broken, setBroken] = useState(false);
  const initials = c.n
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return c.l && !broken ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={c.l} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
  ) : (
    <span className="initials">{initials}</span>
  );
}

function Card({
  c, active, fav, sub, onPlay, onFav,
}: {
  c: Channel; active: boolean; fav: boolean; sub: string; onPlay: () => void; onFav: () => void;
}) {
  return (
    <div
      className={`card ${active ? "active" : ""}`}
      onClick={onPlay}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onPlay()}
      title={`${c.n}${sub ? ` · ${sub}` : ""}`}
    >
      <div className="thumb">
        <Logo c={c} />
        {active && <span className="live">LIVE</span>}
        <button
          className={`fav ${fav ? "on" : ""}`}
          aria-label={fav ? "Remove from favorites" : "Add to favorites"}
          onClick={(e) => {
            e.stopPropagation();
            onFav();
          }}
        >
          {fav ? "★" : "☆"}
        </button>
      </div>
      <div className="name">{c.n}</div>
      <div className="sub">{sub}</div>
    </div>
  );
}

function Shelf({
  title, count, onSeeAll, children,
}: {
  title: string; count?: number; onSeeAll?: () => void; children: React.ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.85, behavior: "smooth" });
  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>
          {title}
          {count !== undefined && <span className="shelf-count">{count}</span>}
        </h2>
        <div className="shelf-tools">
          <button className="arrow" onClick={() => scroll(-1)} aria-label="Scroll left">‹</button>
          <button className="arrow" onClick={() => scroll(1)} aria-label="Scroll right">›</button>
          {onSeeAll && (
            <button className="see-all" onClick={onSeeAll}>
              See all →
            </button>
          )}
        </div>
      </div>
      <div className="shelf-row" ref={row}>
        {children}
      </div>
    </section>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  const nums: (number | "…")[] = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 1) nums.push(p);
    else if (nums[nums.length - 1] !== "…") nums.push("…");
  }
  return (
    <nav className="pager" aria-label="Pages">
      <button className="btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ← Prev
      </button>
      <div className="pages">
        {nums.map((n, i) =>
          n === "…" ? (
            <span key={`e${i}`} className="ellipsis">…</span>
          ) : (
            <button key={n} className={n === page ? "pg on" : "pg"} onClick={() => onPage(n)} aria-current={n === page}>
              {n}
            </button>
          )
        )}
      </div>
      <button className="btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next →
      </button>
    </nav>
  );
}

/* ---------- page ---------- */

export default function Home() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [route, go] = useRoute();
  const [country, setCountry] = useStored<string>("fmd.country", "");
  const [hideUnreliable, setHideUnreliable] = useStored<boolean>("fmd.hideUnreliable", true);
  const [favorites, setFavorites] = useStored<string[]>("fmd.favorites", []);
  const [recent, setRecent] = useStored<string[]>("fmd.recent", []);
  const [current, setCurrent] = useState<Channel | null>(null);
  const queue = useRef<Channel[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    setError(false);
    fetch("/api/channels")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Data) => {
        setData(d);
        if (!localStorage.getItem("fmd.country")) {
          const region = navigator.language.split("-")[1]?.toUpperCase();
          if (region && d.countries.some((c) => c.code === region)) setCountry(region);
        }
      })
      .catch(() => setError(true));
  }, [setCountry]);
  useEffect(load, [load]);

  const byKey = useMemo(() => new Map(data?.channels.map((c) => [keyOf(c), c]) ?? []), [data]);
  const countryMap = useMemo(() => new Map(data?.countries.map((c) => [c.code, c]) ?? []), [data]);
  const categoryMap = useMemo(() => new Map(data?.categories.map((c) => [c.id, c.name]) ?? []), [data]);
  const favSet = useMemo(() => new Set(favorites), [favorites]);
  const catName = (id: string) => categoryMap.get(id) ?? id;

  /** Channels in the chosen country, minus unreliable ones if hidden. */
  const pool = useMemo(() => {
    if (!data) return [];
    return data.channels.filter(
      (c) => (!country || c.c === country) && (!hideUnreliable || !c.t?.some((t) => UNRELIABLE.has(t)))
    );
  }, [data, country, hideUnreliable]);

  const recentList = useMemo(() => recent.map((k) => byKey.get(k)).filter(Boolean) as Channel[], [recent, byKey]);
  const favList = useMemo(() => favorites.map((k) => byKey.get(k)).filter(Boolean) as Channel[], [favorites, byKey]);

  const shelves = useMemo(() => {
    const groups = new Map<string, Channel[]>();
    for (const c of pool) for (const g of c.g) (groups.get(g) ?? groups.set(g, []).get(g)!).push(c);
    const rank = (id: string) => {
      const i = SHELF_ORDER.indexOf(id);
      return i === -1 ? 100 : i;
    };
    return [...groups.entries()]
      .map(([id, list]) => [id, [...list].sort((a, b) => Number(!a.l) - Number(!b.l))] as [string, Channel[]])
      .filter(([, list]) => list.length >= 3)
      .sort((a, b) => rank(a[0]) - rank(b[0]) || b[1].length - a[1].length)
      .slice(0, MAX_SHELVES);
  }, [pool]);

  const gridMode = route.tab !== "home" || !!route.cat || !!route.q;

  const gridList = useMemo(() => {
    let base: Channel[];
    if (route.tab === "favorites") base = favList;
    else if (route.tab === "recent") base = recentList;
    else base = route.cat ? pool.filter((c) => c.g.includes(route.cat)) : pool;
    const q = route.q.trim().toLowerCase();
    if (q) base = base.filter((c) => c.n.toLowerCase().includes(q));
    return base;
  }, [route, pool, favList, recentList]);

  const pages = Math.max(1, Math.ceil(gridList.length / PER_PAGE));
  const page = Math.min(route.page, pages);
  const pageItems = gridList.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const play = useCallback(
    (c: Channel, list: Channel[]) => {
      queue.current = list;
      setCurrent(c);
      const k = keyOf(c);
      setRecent((r) => [k, ...r.filter((x) => x !== k)].slice(0, 30));
      requestAnimationFrame(() => playerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    },
    [setRecent]
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      const list = queue.current.length ? queue.current : pool;
      if (!list.length) return;
      const i = current ? list.findIndex((c) => keyOf(c) === keyOf(current)) : -1;
      play(list[(i + dir + list.length) % list.length], list);
    },
    [current, pool, play]
  );

  const toggleFav = (c: Channel) => {
    const k = keyOf(c);
    setFavorites((f) => (f.includes(k) ? f.filter((x) => x !== k) : [k, ...f]));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      const typing = tag === "INPUT" || tag === "SELECT";
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "Escape" && typing) {
        go({ q: "", page: 1 }, { replace: true, scroll: false });
        (e.target as HTMLElement).blur();
      } else if (!typing && current && (e.key === "n" || e.key === "]")) step(1);
      else if (!typing && current && (e.key === "p" || e.key === "[")) step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, step, go]);

  const flag = (c: Channel) => (c.c ? countryMap.get(c.c)?.flag ?? "" : "");
  const subFor = (c: Channel, showCat = true) =>
    [flag(c), showCat && c.g[0] ? catName(c.g[0]) : "", c.q].filter(Boolean).join(" · ");
  const renderCard = (c: Channel, list: Channel[], showCat = true) => {
    const k = keyOf(c);
    return (
      <Card
        key={k}
        c={c}
        active={!!current && keyOf(current) === k}
        fav={favSet.has(k)}
        sub={subFor(c, showCat)}
        onPlay={() => play(c, list)}
        onFav={() => toggleFav(c)}
      />
    );
  };

  const countryName = country ? countryMap.get(country)?.name : "";
  const gridTitle =
    route.tab === "favorites"
      ? "Your favorites"
      : route.tab === "recent"
      ? "Recently watched"
      : route.q
      ? `Results for “${route.q}”`
      : route.cat
      ? catName(route.cat)
      : "All channels";
  const curCountry = current?.c ? countryMap.get(current.c) : undefined;

  return (
    <main>
      <header className="top">
        <button className="brand" onClick={() => go({ tab: "home", cat: "", q: "", page: 1 })} aria-label="FreeMeinDekho home">
          <span className="dot" />
          <span>
            FreeMein<span className="accent">Dekho</span>
          </span>
        </button>
        <div className="search">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path
              fill="currentColor"
              d="M10 2a8 8 0 0 1 6.32 12.9l5.39 5.4-1.41 1.4-5.4-5.39A8 8 0 1 1 10 2Zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z"
            />
          </svg>
          <input
            ref={searchRef}
            value={route.q}
            onChange={(e) =>
              go({ q: e.target.value, page: 1, tab: route.tab === "home" ? "all" : route.tab }, { replace: true, scroll: false })
            }
            placeholder={data ? `Search ${pool.length.toLocaleString()} channels…` : "Loading channels…"}
            aria-label="Search channels"
          />
          {route.q && (
            <button className="clear" onClick={() => go({ q: "", page: 1 }, { replace: true, scroll: false })} aria-label="Clear search">
              ✕
            </button>
          )}
        </div>
      </header>

      {current && (
        <section className="stage" ref={playerRef}>
          <Player channel={current} onNext={() => step(1)} />
          <div className="now">
            <div className="now-logo">
              <Logo c={current} />
            </div>
            <div className="now-text">
              <h1>{current.n}</h1>
              <div className="meta">
                {curCountry && (
                  <span>
                    {curCountry.flag} {curCountry.name}
                  </span>
                )}
                {current.q && <span className="pill">{current.q}</span>}
                {current.g.map((g) => (
                  <span className="pill" key={g}>
                    {catName(g)}
                  </span>
                ))}
                {current.t?.map((t) => (
                  <span className="pill warn" key={t}>
                    {t}
                  </span>
                ))}
              </div>
            </div>
            <div className="now-actions">
              <button className="btn" onClick={() => step(-1)} title="Previous (p)">
                ← Prev
              </button>
              <button className="btn" onClick={() => step(1)} title="Next (n)">
                Next →
              </button>
              <button
                className={`btn star ${favSet.has(keyOf(current)) ? "on" : ""}`}
                onClick={() => toggleFav(current)}
                title="Favorite"
              >
                {favSet.has(keyOf(current)) ? "★" : "☆"}
              </button>
              <button className="btn ghost" onClick={() => setCurrent(null)} title="Close player">
                ✕
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="toolbar">
        <div className="tabs" role="tablist">
          {(
            [
              ["home", "Home"],
              ["favorites", `Favorites${favorites.length ? ` · ${favorites.length}` : ""}`],
              ["recent", "Recent"],
            ] as [Tab, string][]
          ).map(([t, label]) => {
            const on = t === "home" ? route.tab === "home" || route.tab === "all" : route.tab === t;
            return (
              <button
                key={t}
                role="tab"
                aria-selected={on}
                className={on ? "on" : ""}
                onClick={() => go({ tab: t, cat: "", q: "", page: 1 })}
              >
                {label}
              </button>
            );
          })}
        </div>
        {data && (
          <select
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              go({ page: 1 }, { replace: true, scroll: false });
            }}
            aria-label="Country"
          >
            <option value="">🌍 All countries</option>
            {data.countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {c.name}
              </option>
            ))}
          </select>
        )}
        <label className="toggle" title="Hides channels marked Geo-blocked or Not 24/7">
          <input type="checkbox" checked={hideUnreliable} onChange={(e) => setHideUnreliable(e.target.checked)} />
          <span className="switch" />
          Hide unreliable
        </label>
      </section>

      {error && (
        <div className="empty">
          Couldn&apos;t load the channel list.{" "}
          <button className="btn" onClick={load}>
            Retry
          </button>
        </div>
      )}

      {!data && !error && (
        <section className="shelf">
          <div className="shelf-head">
            <h2 className="skeleton-text" />
          </div>
          <div className="shelf-row">
            {Array.from({ length: 8 }).map((_, i) => (
              <div className="card skeleton" key={i}>
                <div className="thumb" />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ---------- HOME: shelves ---------- */}
      {data && !gridMode && (
        <>
          {recentList.length > 0 && (
            <Shelf title="Continue watching" onSeeAll={() => go({ tab: "recent", page: 1 })}>
              {recentList.slice(0, SHELF_SIZE).map((c) => renderCard(c, recentList))}
            </Shelf>
          )}
          {favList.length > 0 && (
            <Shelf title="Your favorites" onSeeAll={() => go({ tab: "favorites", page: 1 })}>
              {favList.slice(0, SHELF_SIZE).map((c) => renderCard(c, favList))}
            </Shelf>
          )}
          {shelves.map(([id, list]) => (
            <Shelf
              key={id}
              title={`${catName(id)}${countryName ? ` in ${countryName}` : ""}`}
              count={list.length}
              onSeeAll={() => go({ tab: "all", cat: id, page: 1 })}
            >
              {list.slice(0, SHELF_SIZE).map((c) => renderCard(c, list, false))}
            </Shelf>
          ))}
          {pool.length === 0 ? (
            <div className="empty">
              No channels here with the current filters.
              <div style={{ marginTop: 14 }}>
                <button className="btn primary" onClick={() => (hideUnreliable ? setHideUnreliable(false) : setCountry(""))}>
                  {hideUnreliable ? "Show unreliable channels too" : "Show all countries"}
                </button>
              </div>
            </div>
          ) : (
            <section className="more">
              <h2>More categories</h2>
              <div className="chips">
                {data.categories
                  .filter((cat) => pool.some((c) => c.g.includes(cat.id)))
                  .map((cat) => (
                    <button key={cat.id} className="chip" onClick={() => go({ tab: "all", cat: cat.id, page: 1 })}>
                      {cat.name}
                    </button>
                  ))}
              </div>
              <button className="btn primary wide" onClick={() => go({ tab: "all", page: 1 })}>
                Browse all {pool.length.toLocaleString()} channels{countryName ? ` in ${countryName}` : ""} →
              </button>
            </section>
          )}
        </>
      )}

      {/* ---------- GRID: paged list ---------- */}
      {data && gridMode && (
        <section>
          <div className="grid-head">
            <button className="back" onClick={() => go({ tab: "home", cat: "", q: "", page: 1 })}>
              ← Home
            </button>
            <h2>{gridTitle}</h2>
            <span className="muted">
              {gridList.length.toLocaleString()} channel{gridList.length === 1 ? "" : "s"}
              {route.tab === "all" && countryName ? ` · ${countryName}` : ""}
              {pages > 1 ? ` · page ${page} of ${pages}` : ""}
            </span>
          </div>

          {route.tab === "all" && (
            <div className="chips">
              <button className={!route.cat ? "chip on" : "chip"} onClick={() => go({ cat: "", page: 1 }, { scroll: false })}>
                All
              </button>
              {data.categories
                .filter((cat) => pool.some((c) => c.g.includes(cat.id)))
                .map((cat) => (
                  <button
                    key={cat.id}
                    className={route.cat === cat.id ? "chip on" : "chip"}
                    onClick={() => go({ cat: cat.id, page: 1 }, { scroll: false })}
                  >
                    {cat.name}
                  </button>
                ))}
            </div>
          )}

          {gridList.length === 0 ? (
            <div className="empty">
              {route.tab === "favorites"
                ? "No favorites yet. Tap ☆ on any channel to save it here."
                : route.tab === "recent"
                ? "Channels you watch will show up here."
                : "No channels match."}
              {route.tab === "all" && (country || route.cat || hideUnreliable) && (
                <div style={{ marginTop: 14 }}>
                  <button
                    className="btn primary"
                    onClick={() => {
                      setCountry("");
                      setHideUnreliable(false);
                      go({ cat: "", page: 1 }, { replace: true, scroll: false });
                    }}
                  >
                    Search everything
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid">{pageItems.map((c) => renderCard(c, gridList))}</div>
              <Pager page={page} pages={pages} onPage={(p) => go({ page: p })} />
            </>
          )}
        </section>
      )}

      <footer>
        <div className="foot-brand">
          <span>
            <span className="dot" />
            <span>
              FreeMein<span className="accent">Dekho</span>
            </span>
          </span>
          <span className="made">
            Made with <span className="heart">♥</span> by Eshan
          </span>
        </div>
        <div className="credit">
          <p>
            Channel list from{" "}
            <a href="https://github.com/iptv-org/iptv" target="_blank" rel="noreferrer">
              iptv-org/iptv
            </a>
            , a community-maintained collection of publicly available TV channels from around the world. Huge thanks to
            the{" "}
            <a href="https://github.com/iptv-org" target="_blank" rel="noreferrer">
              iptv-org
            </a>{" "}
            contributors. Data via the{" "}
            <a href="https://iptv-org.github.io/" target="_blank" rel="noreferrer">
              iptv-org API
            </a>
            , released under the{" "}
            <a href="https://github.com/iptv-org/iptv/blob/master/LICENSE" target="_blank" rel="noreferrer">
              Unlicense
            </a>
            .
          </p>
          <p className="muted small">
            FreeMeinDekho does not host any streams. It only plays links published in that list; channels can be offline
            or geo-blocked.
          </p>
        </div>
        <span
          className="keys-help"
          tabIndex={0}
          title="Keyboard: / search · n next channel · p previous channel · Esc clear search"
          aria-label="Keyboard shortcuts: slash to search, n next channel, p previous channel, Escape to clear search"
        >
          ?
        </span>
      </footer>
    </main>
  );
}
