/**
 * Google's own sign-in button. Its script must come from Google and is loaded only on the
 * account page, so nobody contacts Google just by using the app.
 * https://developers.google.com/identity/gsi/web/reference/js-reference
 */

const SCRIPT = "https://accounts.google.com/gsi/client?hl=en";

/** The parts of Google's API used here. */
interface GoogleId {
  initialize(options: {
    client_id: string;
    nonce: string;
    callback: (answer: { credential: string }) => void;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, string>): void;
}

const googleId = () =>
  (window as { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id;

let loading: Promise<GoogleId> | undefined;

function loadGoogle(): Promise<GoogleId> {
  loading ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    const fail = () => {
      script.remove();
      loading = undefined;
      reject(new Error("Google's sign-in script didn't load"));
    };
    script.onload = () => {
      const id = googleId();
      if (id) resolve(id);
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

/** Google's widest button. */
const MAX_WIDTH = 400;
/** When Google's frame takes longer than this, its button is shown as it is. */
const SETTLE_MS = 4000;

/**
 * Google first draws a stand-in, then its own frame below it, then takes the stand-in away
 * (Chrome) or lays it over the frame (Safari). This waits until the frame is there and
 * takes up all the height by itself.
 */
function settled(parent: HTMLElement, signal: AbortSignal): Promise<void> {
  const frame = parent.querySelector("iframe");
  if (!frame) return Promise.resolve();
  const isDone = () =>
    frame.offsetHeight > 0 &&
    parent.scrollHeight <= Math.max(frame.offsetHeight, parent.offsetHeight);
  return new Promise((resolve) => {
    const done = () => {
      observer.disconnect();
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const observer = new MutationObserver(() => isDone() && done());
    observer.observe(parent, { childList: true, subtree: true, attributes: true });
    const timer = setTimeout(done, SETTLE_MS);
    signal.addEventListener("abort", done);
  });
}

/**
 * Draws the button in `parent`, as wide as it is, and resolves when it's ready to be seen.
 * `parent` must have its real width already. `onToken` gets Google's token after the user
 * chose an account. `signal` ends it all.
 */
export async function showGoogleButton(
  parent: HTMLElement,
  start: Promise<{ clientId: string; nonce: string }>,
  onToken: (credential: string) => void,
  signal: AbortSignal,
): Promise<void> {
  const [google, { clientId, nonce }] = await Promise.all([loadGoogle(), start]);
  if (signal.aborted) return;
  google.initialize({
    client_id: clientId,
    nonce,
    callback: ({ credential }) => onToken(credential),
  });
  let drawn: number | undefined;
  const draw = async () => {
    const width = Math.min(Math.floor(parent.clientWidth), MAX_WIDTH);
    if (width === drawn) return;
    drawn = width;
    parent.style.visibility = "hidden";
    parent.replaceChildren();
    google.renderButton(parent, {
      theme: "outline",
      size: "large",
      text: "signin_with",
      // The app's language, not the Google account's.
      locale: "en",
      // The same width for the stand-in and the real one, so nothing jumps.
      ...(width > 0 ? { width: String(width) } : {}),
    });
    await settled(parent, signal);
    // Unless it was drawn again meanwhile.
    if (drawn === width) parent.style.visibility = "";
  };
  const first = draw();
  // The phone was turned, or the window resized.
  const resized = new ResizeObserver(() => void draw());
  resized.observe(parent);
  signal.addEventListener("abort", () => resized.disconnect());
  await first;
}
