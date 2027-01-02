import { useEffect, useState } from "react";

/**
 * Turns true once everything a page needs is `ready`, so the page shows whole instead of
 * growing while someone is about to tap. After `ms` it turns true anyway: the page can do
 * without a part that is slow or never comes.
 */
export function useSettled(ready: boolean, ms = 500): boolean {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setWaited(true), ms);
    return () => clearTimeout(timer);
  }, [ready, ms]);
  return ready || waited;
}
