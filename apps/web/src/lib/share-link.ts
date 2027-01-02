/**
 * Opens the phone's share sheet, or copies the link where there's none.
 * Resolves to whether it was copied, so the page can say so.
 */
export async function shareLink(title: string, url: string): Promise<boolean> {
  if (!navigator.share) {
    await navigator.clipboard.writeText(url);
    return true;
  }
  await navigator.share({ title, url }).catch((cause: unknown) => {
    // Closing the share sheet isn't a failure.
    if (!(cause instanceof DOMException && cause.name === "AbortError")) throw cause;
  });
  return false;
}
