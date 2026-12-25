// Phones with little memory can close the page while the camera app is open. The photo is then lost
// and the page loads again. We notice that and offer the photo gallery instead of the camera.
const OPEN = "bananas-camera-open";
const BROKEN = "bananas-camera-broken";

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null) => {
  try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch {}
};

let lost = read(OPEN);
if (lost) write(BROKEN, "1");
write(OPEN, null);

/** Remembered, so the player does not run into it again next turn. */
export const cameraBroken = read(BROKEN) === "1" || !!lost;

/** True once, when the page was closed during a selfie just now: go back to the form with the name. */
export function takeSelfieLost() {
  const was = lost === "user";
  lost = null;
  return was;
}

export const cameraOpened = (side: "user" | "environment") => write(OPEN, side);
export const cameraClosed = () => write(OPEN, null);

// Coming back to a living page, or leaving it on purpose, means that nothing went wrong.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") cameraClosed(); });
window.addEventListener("pagehide", cameraClosed);
