import { hasStoredCatalog } from "./catalog-loader.ts";
import { getDb } from "./db.ts";
import { loadCatalogOnce, type CatalogSource } from "./use-catalog.ts";

/**
 * Downloads the food and exercise library before it's needed (#41). The first page
 * doesn't use it, so someone who installed the app and then lost their connection, in a
 * basement gym say, could not search for anything. Only for the first download: later
 * ones happen when a screen that shows the library opens.
 */
export async function getLibraryAhead(
  source: CatalogSource = { db: getDb() },
  online: boolean = navigator.onLine,
): Promise<void> {
  if (!online || (await hasStoredCatalog(source.db))) return;
  // A failure is logged there and forgotten: the next start, or screen, tries again.
  await loadCatalogOnce(source);
}
