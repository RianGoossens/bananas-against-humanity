import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, Remote, ServerMessage, ToyMessage, View } from "../shared/types.ts";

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
  /** What the leader can operate on this big screen. */
  const remote = useRef<Partial<Record<Remote, () => void>>>({});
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
        else if (m.t === "remote") remote.current[m.what]?.();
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

  return { view, online, error, mutes, toys, remote, setError, send, join };
}
export type GameClient = ReturnType<typeof useGame>;

/** Sends the JPEG the game uses, then the untouched original in the background. False when the server already had this photo. */
export async function uploadImage(path: "/api/photos" | "/api/avatar", blob: Blob, original: File, tries = 1): Promise<boolean> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", body: blob, headers: { "x-token": getToken() ?? "", "Content-Type": "image/jpeg" }, signal: AbortSignal.timeout?.(45_000) });
  } catch {
    if (tries <= 1) throw new Error("Versturen lukte niet. Probeer het nog eens.");
    await new Promise((r) => setTimeout(r, 2000));
    await uploadImage(path, blob, original, tries - 1);
    return true; // the first try may have arrived after all
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error ?? "Versturen lukte niet. Probeer het nog eens.");
  if (!json.original) return false;
  originals = originals.then(() => sendOriginal(json.original, original));
  return true;
}
/** One at a time, so a pile of photos does not fill up the Wi-Fi. */
let originals = Promise.resolve();

/** Sends chosen photos one by one, also while the game moves on to another screen. */
export function useUploads() {
  /** Stays on screen until the next try: a short message is easily missed. */
  const [problem, setProblem] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const queue = useRef(Promise.resolve());
  const add = useCallback((files: File[]) => {
    setProblem(null);
    setLeft((n) => n + files.length);
    for (const file of files)
      queue.current = queue.current.then(async () => {
        try {
          if (!(await uploadImage("/api/photos", await toJpeg(file, 2048), file, 3))) setProblem("Die foto had je al. Kies een andere.");
        } catch (e) {
          setProblem((e as Error).message);
        }
        setLeft((n) => n - 1);
      });
  }, []);
  return { left, problem, add };
}
export type Uploads = ReturnType<typeof useUploads>;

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
    // And one photo that never opens must not hold up the rest.
    await Promise.race([
      img.decode().catch(() => { if (!img.complete || !img.naturalWidth) throw new Error(); }),
      new Promise((_, reject) => setTimeout(() => reject(new Error()), 30_000)),
    ]);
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
