import { useCallback, useState } from "react";

/**
 * Runs a write started by a tap and shows when it fails (full storage, a closed
 * database), instead of losing the error. `run` resolves to whether it worked.
 */
export function useAction() {
  const [error, setError] = useState<string>();
  const [running, setRunning] = useState(0);
  const run = useCallback(async (action: () => Promise<unknown>, message: string) => {
    setRunning((n) => n + 1);
    setError(undefined);
    try {
      await action();
      return true;
    } catch (cause) {
      console.error(message, cause);
      setError(message);
      return false;
    } finally {
      setRunning((n) => n - 1);
    }
  }, []);
  return { run, error, setError, busy: running > 0 };
}

/** An error the user should know about; nothing when there isn't one. */
export function ErrorText({ children }: { children?: string | undefined }) {
  return children ? (
    <p role="alert" className="m-0 border-l-4 border-text pl-3 font-semibold">
      {children}
    </p>
  ) : null;
}
