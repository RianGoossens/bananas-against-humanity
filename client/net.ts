import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, ServerMessage, ToyMessage, View } from "../shared/types.ts";

const KEY = "bananas-token";
// Private browsing can block storage; the game still works until a reload.
let memoryToken: string | null = null;
export const getToken = () => {
  try { return localStorage.getItem(KEY) ?? memoryToken; } catch { return memoryToken; }
};
const setToken = (t: string) => {
  memoryToken = t;
  try { localStorage.setItem(KEY, t); } catch {}
};

export function useGame(host: boolean) {
  const [view, setView] = useState<View | null>(null);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mutes, setMutes] = useState(0);
  /** Called directly: play comes too fast for React state. */
  const toys = useRef<((m: ToyMessage) => void) | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const onWelcome = useRef<(() => void) | null>(null);

  useEffect(() => {
    let stopped = false;
    let lastSeen = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      clearTimeout(retry);
      if (stopped) return;
      const old = socket.current;
      if (old) { old.onclose = old.onmessage = old.onopen = null; old.close(); }
      const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
      socket.current = ws;
      lastSeen = Date.now();
      ws.onopen = () => {
        ws.send(JSON.stringify({ t: "hello", token: host ? null : getToken(), host } satisfies ClientMessage));
        setOnline(true);
      };
      ws.onmessage = (e) => {
        lastSeen = Date.now();
        const m = JSON.parse(e.data) as ServerMessage;
        if (m.t === "state") setView(m.view);
        else if (m.t === "fun" || m.t === "draw" || m.t === "chat") toys.current?.(m);
        else if (m.t === "mute") setMutes((n) => n + 1);
        else if (m.t === "error") {
          onWelcome.current = null;
          setError(m.msg);
        }
        else if (m.t === "welcome") {
          setToken(m.token);
          onWelcome.current?.();
          onWelcome.current = null;
        }
      };
      ws.onclose = () => {
        setOnline(false);
        retry = setTimeout(connect, 1000);
      };
    };
    // Phones freeze sockets while locked without closing them, so check actively.
    const check = () => {
      const ws = socket.current;
      if (Date.now() - lastSeen > 12_000) { setOnline(false); connect(); }
      else if (ws?.readyState === WebSocket.OPEN) ws.send('{"t":"ping"}');
    };
    const wake = () => { if (document.visibilityState === "visible") check(); };
    const timer = setInterval(check, 4000);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", connect);
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", connect);
      socket.current?.close();
    };
  }, [host]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const send = useCallback((m: ClientMessage) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(m));
    else setError("Even geen verbinding. Probeer het zo nog eens.");
  }, []);
  const join = useCallback((name: string, then: () => void) => {
    onWelcome.current = then;
    send({ t: "join", name, token: getToken() });
  }, [send]);

  return { view, online, error, mutes, toys, setError, send, join };
}
export type GameClient = ReturnType<typeof useGame>;

/** Sends the JPEG the game uses, then the untouched original in the background. */
export async function uploadImage(path: "/api/photo" | "/api/avatar", blob: Blob, original: File) {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", body: blob, headers: { "x-token": getToken() ?? "", "Content-Type": "image/jpeg" }, signal: AbortSignal.timeout?.(45_000) });
  } catch {
    throw new Error("Versturen lukte niet. Probeer het nog eens.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error ?? "Versturen lukte niet. Probeer het nog eens.");
  void sendOriginal(json.original, original);
}

async function sendOriginal(url: string, file: File) {
  const ext = file.name.split(".").pop() ?? "";
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(`${url}&ext=${encodeURIComponent(ext)}`, { method: "POST", body: file, headers: { "x-token": getToken() ?? "" } });
      if (res.ok || res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
  }
}

/** Resizes on the phone and converts to JPEG (also handles HEIC on iPhones). */
export async function toJpeg(file: File, max: number, square = false): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    // Safari sometimes refuses to decode() a large photo that it can draw.
    await img.decode().catch(() => { if (!img.complete || !img.naturalWidth) throw new Error(); });
    const w = img.naturalWidth, h = img.naturalHeight;
    const side = Math.min(w, h);
    const [sw, sh] = square ? [side, side] : [w, h];
    const scale = Math.min(1, max / Math.max(sw, sh));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
    if (!blob) throw new Error();
    return blob;
  } catch {
    throw new Error("Deze foto kan niet geopend worden. Kies een andere.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
