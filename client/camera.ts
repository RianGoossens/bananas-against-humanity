// Phones with little memory can close the page while the camera app is open. The photo is then lost
// and the page loads again. We notice that and offer the photo gallery instead of the camera.
const OPEN = "bananas-camera-open";
const BROKEN = "bananas-camera-broken";

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, on: boolean) => {
  try { if (on) localStorage.setItem(key, "1"); else localStorage.removeItem(key); } catch {}
};

let lost = read(OPEN) === "1";
if (lost) write(BROKEN, true);
write(OPEN, false);

/** Remembered, so the player does not run into it again next turn. */
export const cameraBroken = read(BROKEN) === "1" || lost;

/** True once, when the page was closed under the camera just now: go back to where the player was. */
export function takeCameraLost() {
  const was = lost;
  lost = false;
  return was;
}

export const cameraOpened = () => write(OPEN, true);
export const cameraClosed = () => write(OPEN, false);

// Coming back to a living page, or leaving it on purpose, means that nothing went wrong.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") cameraClosed(); });
window.addEventListener("pagehide", cameraClosed);
