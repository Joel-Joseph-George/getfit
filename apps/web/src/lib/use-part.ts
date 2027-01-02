import { useEffect, useState } from "react";

/**
 * A part of a page from its own file, or undefined until it's here. For parts that are on
 * screen from the start: React's `lazy` keeps its placeholder for at least 300 ms, also when
 * the part is there in 10. Pass undefined as long as the part isn't needed.
 * `load` must be the same function each time.
 */
export function usePart<T>(load: (() => Promise<T>) | undefined): T | undefined {
  // In an object, as a component is a function, and React would call it.
  const [loaded, setLoaded] = useState<{ part?: T; failed?: Error }>({});
  useEffect(() => {
    if (!load) return;
    let live = true;
    load().then(
      (part) => live && setLoaded({ part }),
      (cause: unknown) =>
        live && setLoaded({ failed: cause instanceof Error ? cause : new Error(String(cause)) }),
    );
    return () => {
      live = false;
    };
  }, [load]);
  // As `lazy` does: the page's error screen takes over.
  if (loaded.failed) throw loaded.failed;
  return loaded.part;
}
