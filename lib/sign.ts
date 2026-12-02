// HMAC signing so the stream proxy only fetches URLs this app handed out
// (playlist entries, and the URLs inside manifests it has already proxied).
// Uses Web Crypto, so it runs in both the Node and Edge runtimes.

let keyPromise: Promise<CryptoKey> | null = null;

export function proxyEnabled(): boolean {
  return !!process.env.PROXY_SECRET;
}

function getKey(): Promise<CryptoKey> {
  if (!keyPromise) {
    const secret = process.env.PROXY_SECRET;
    if (!secret) throw new Error("PROXY_SECRET is not set");
    keyPromise = crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
  }
  return keyPromise;
}

function b64url(buf: ArrayBuffer): string {
  let s = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Signature over url + referrer + user-agent, truncated to 128 bits. */
export async function sign(url: string, ref = "", ua = ""): Promise<string> {
  const key = await getKey();
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${url}\n${ref}\n${ua}`));
  return b64url(mac).slice(0, 22);
}

export async function verify(sig: string, url: string, ref = "", ua = ""): Promise<boolean> {
  if (!sig || sig.length !== 22) return false;
  const expected = await sign(url, ref, ua);
  let diff = 0;
  for (let i = 0; i < 22; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

export function proxyPath(url: string, ref: string, ua: string, sig: string): string {
  const p = new URLSearchParams({ u: url });
  if (ref) p.set("r", ref);
  if (ua) p.set("a", ua);
  p.set("s", sig);
  return `/api/proxy?${p.toString()}`;
}
