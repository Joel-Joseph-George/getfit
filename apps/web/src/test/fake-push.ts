import { vi } from "vitest";

/** A browser that can get pushes, and the server's side of it. */
export function fakePush({ permission = "default" as NotificationPermission } = {}) {
  const state = {
    permission,
    /** What the user will answer. */
    answer: "granted" as NotificationPermission,
    key: "AQID",
    /** The server's answer to a change. */
    status: 200,
    subscription: undefined as undefined | { endpoint: string; key: string },
    asked: [] as { method: string; body?: { endpoint: string; minutes?: number[] } }[],
  };
  let made = 0;
  const current = () => {
    const s = state.subscription;
    return s
      ? {
          endpoint: s.endpoint,
          options: {
            applicationServerKey: Uint8Array.from(atob(s.key), (c) => c.charCodeAt(0)).buffer,
          },
          unsubscribe: async () => {
            state.subscription = undefined;
            return true;
          },
        }
      : null;
  };
  const registration = {
    pushManager: {
      getSubscription: async () => current(),
      subscribe: async (o: { applicationServerKey: string }) => {
        state.subscription = {
          endpoint: `https://push.example/${++made}`,
          key: o.applicationServerKey,
        };
        return current();
      },
    },
  };
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", {
    get permission() {
      return state.permission;
    },
    requestPermission: async () => (state.permission = state.answer),
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { ready: Promise.resolve(registration), getRegistration: async () => registration },
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url !== "/api/push") throw new Error(`Nothing answers ${url}`);
    const method = init.method!;
    const body = init.body ? { body: JSON.parse(init.body as string) as { endpoint: string } } : {};
    state.asked.push({ method, ...body });
    if (method === "GET") return new Response(JSON.stringify({ key: state.key }));
    return new Response("{}", { status: state.status });
  });
  return state;
}

export function removeFakePush() {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
}
