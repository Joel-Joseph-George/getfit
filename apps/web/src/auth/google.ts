/**
 * Google's own sign-in button. Its script must come from Google and is loaded only on the
 * account page, so nobody contacts Google just by using the app.
 * https://developers.google.com/identity/gsi/web/reference/js-reference
 */

const SCRIPT = "https://accounts.google.com/gsi/client";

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

/** Draws the button in `parent`. `onToken` gets Google's token after the user chose an account. */
export async function showGoogleButton(
  parent: HTMLElement,
  start: Promise<{ clientId: string; nonce: string }>,
  onToken: (credential: string) => void,
  isWanted: () => boolean,
): Promise<void> {
  const [google, { clientId, nonce }] = await Promise.all([loadGoogle(), start]);
  if (!isWanted()) return;
  google.initialize({
    client_id: clientId,
    nonce,
    callback: ({ credential }) => onToken(credential),
  });
  parent.replaceChildren();
  google.renderButton(parent, { theme: "outline", size: "large", text: "signin_with" });
}
