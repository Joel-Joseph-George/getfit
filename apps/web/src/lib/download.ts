/** Saves a file through the browser's own download. */
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Not at once: Safari starts reading the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
