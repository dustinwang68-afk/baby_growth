import { api } from "./api/client";

export function isPushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

// pushManager.subscribe() needs the VAPID public key as a raw Uint8Array,
// not the base64url string the backend hands out.
function urlBase64ToUint8Array(base64url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export async function getCurrentSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

/**
 * Requests notification permission (if not already granted), subscribes
 * this browser to Web Push, and registers the subscription with the
 * backend. Throws a plain Error with a message meant to be shown as-is.
 */
export async function enablePush(): Promise<void> {
  if (!isPushSupported()) {
    throw new Error("当前浏览器不支持推送通知，换个浏览器或在手机上把本应用添加到主屏幕后再试");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("没有获得通知权限，无法开启提醒");
  }

  const { publicKey } = await api.get<{ publicKey: string }>("/api/push/public-key");

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      // Cast needed because lib.dom's PushSubscriptionOptionsInit expects
      // BufferSource, and TS's Uint8Array<ArrayBufferLike> (as returned by
      // `new Uint8Array(n)`) isn't structurally assignable to that in
      // current TS/lib.dom versions even though it works fine at runtime.
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    });
  }

  const json = subscription.toJSON();
  await api.post("/api/push/subscribe", {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
  });
}

export async function disablePush(): Promise<void> {
  const subscription = await getCurrentSubscription();
  if (!subscription) return;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();
  try {
    await api.delete<{ ok: true }>(`/api/push/subscribe?endpoint=${encodeURIComponent(endpoint)}`);
  } catch {
    // Best-effort: the local unsubscribe already stopped future pushes to
    // this device even if telling the server about it fails.
  }
}
