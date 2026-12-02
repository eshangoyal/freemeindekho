export type Channel = {
  /** stable id (tvg-id or name) */
  id: string;
  /** display name */
  n: string;
  /** logo url */
  l?: string;
  /** country code (upper case) */
  c?: string;
  /** category ids */
  g: string[];
  /** stream url */
  u: string;
  /** quality, e.g. 1080p */
  q?: string;
  /** notes, e.g. "Geo-blocked", "Not 24/7" */
  t?: string[];
  /** http referrer the stream needs */
  r?: string;
  /** user-agent the stream needs */
  a?: string;
  /** proxy signature */
  s?: string;
};

function attr(line: string, name: string): string | undefined {
  const m = line.match(new RegExp(`${name}="([^"]*)"`));
  return m && m[1] ? m[1] : undefined;
}

export function parseM3U(text: string): Channel[] {
  const out: Channel[] = [];
  const lines = text.split(/\r?\n/);
  let cur: Partial<Channel> | null = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF")) {
      const comma = line.lastIndexOf('",');
      let title = comma >= 0 ? line.slice(comma + 2) : line.slice(line.indexOf(",") + 1);
      const notes: string[] = [];
      title = title.replace(/\[([^\]]+)\]/g, (_, n) => {
        notes.push(...n.split(";").map((x: string) => x.trim()).filter(Boolean));
        return "";
      });
      let quality: string | undefined;
      title = title.replace(/\((\d{3,4}[pi])\)/, (_, q) => {
        quality = q;
        return "";
      });
      const tvgId = attr(line, "tvg-id");
      const cc = tvgId?.match(/\.([a-z]{2})(?:@|$)/i)?.[1]?.toUpperCase();
      const group = attr(line, "group-title") || "";
      cur = {
        id: tvgId || title.trim(),
        n: title.replace(/\s+/g, " ").trim(),
        l: attr(line, "tvg-logo"),
        c: cc === "UK" ? "GB" : cc,
        g: group
          .split(";")
          .map((x) => x.trim().toLowerCase())
          .filter((x) => x && x !== "undefined"),
        q: quality,
        t: notes.length ? notes : undefined,
      };
    } else if (line.startsWith("#EXTVLCOPT:") && cur) {
      const [k, ...v] = line.slice(11).split("=");
      const val = v.join("=").trim();
      if (k === "http-referrer") cur.r = val;
      if (k === "http-user-agent") cur.a = val;
    } else if (!line.startsWith("#") && cur) {
      if (/^https?:\/\//i.test(line)) {
        cur.u = line;
        out.push(cur as Channel);
      }
      cur = null;
    }
  }
  return out;
}
