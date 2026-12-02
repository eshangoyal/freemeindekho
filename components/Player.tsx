"use client";

import { useEffect, useRef, useState } from "react";
import type Hls from "hls.js";
import type { Channel } from "@/lib/m3u";

type Status = "loading" | "playing" | "error";

function proxied(c: Channel): string | null {
  if (!c.s) return null;
  const p = new URLSearchParams({ u: c.u });
  if (c.r) p.set("r", c.r);
  if (c.a) p.set("a", c.a);
  p.set("s", c.s);
  return `/api/proxy?${p.toString()}`;
}

/** Streams that can't work straight from the browser start on the proxy. */
function needsProxy(c: Channel): boolean {
  const mixed = typeof location !== "undefined" && location.protocol === "https:" && c.u.startsWith("http:");
  return mixed || !!c.r || !!c.a;
}

export default function Player({ channel, onNext }: { channel: Channel; onNext: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [via, setVia] = useState<"direct" | "proxy">("direct");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let hls: Hls | null = null;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const proxyUrl = proxied(channel);
    const attempts: { src: string; via: "direct" | "proxy" }[] = [];
    if (needsProxy(channel)) {
      if (proxyUrl) attempts.push({ src: proxyUrl, via: "proxy" });
    } else {
      attempts.push({ src: channel.u, via: "direct" });
      if (proxyUrl) attempts.push({ src: proxyUrl, via: "proxy" });
    }

    const cleanup = () => {
      clearTimeout(timer);
      hls?.destroy();
      hls = null;
      video.removeAttribute("src");
      video.load();
    };

    const tryNext = async (i: number) => {
      cleanup();
      if (cancelled) return;
      if (i >= attempts.length) {
        setStatus("error");
        return;
      }
      const { src, via } = attempts[i];
      setVia(via);
      setStatus("loading");
      let failed = false;
      const fail = () => {
        if (failed || cancelled) return;
        failed = true;
        tryNext(i + 1);
      };
      timer = setTimeout(fail, 15000);
      const started = () => {
        clearTimeout(timer);
        if (!cancelled) setStatus("playing");
      };
      video.onplaying = started;

      const HlsLib = (await import("hls.js")).default;
      if (cancelled) return;
      const isHls = /\.m3u8?(\?|$)/i.test(channel.u) || via === "proxy" || !/\.(mp4|webm|mkv|ts)(\?|$)/i.test(channel.u);

      if (isHls && HlsLib.isSupported()) {
        hls = new HlsLib({ enableWorker: true, lowLatencyMode: true, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 1 });
        hls.on(HlsLib.Events.ERROR, (_e, data) => {
          if (data.fatal) fail();
        });
        hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
          video.play().catch(() => {
            video.muted = true;
            video.play().catch(() => {});
          });
        });
        hls.loadSource(src);
        hls.attachMedia(video);
      } else {
        video.onerror = fail;
        video.src = src;
        video.play().catch(() => {
          video.muted = true;
          video.play().catch(() => {});
        });
      }
    };

    tryNext(0);
    return () => {
      cancelled = true;
      video.onplaying = null;
      video.onerror = null;
      cleanup();
    };
  }, [channel]);

  return (
    <div className="player">
      <video ref={videoRef} controls playsInline autoPlay />
      {status === "loading" && (
        <div className="overlay">
          <div className="spinner" />
          <span>Tuning in{via === "proxy" ? " via relay" : ""}…</span>
        </div>
      )}
      {status === "error" && (
        <div className="overlay">
          <strong>This channel isn&apos;t responding</strong>
          <span className="muted">It may be offline, geo-blocked, or not 24/7.</span>
          <button className="btn primary" onClick={onNext}>
            Try next channel →
          </button>
        </div>
      )}
    </div>
  );
}
