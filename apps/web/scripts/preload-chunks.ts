import type { HtmlTagDescriptor, Plugin } from "vite";

interface Chunk {
  type: string;
  fileName: string;
  isEntry?: boolean;
  moduleIds?: string[];
  /** File names of the chunks it imports up front. */
  imports?: string[];
}
type Bundle = Record<string, Chunk>;

/**
 * `modulepreload` tags for the chunks holding these source files, and every
 * chunk they import. The entry is left out: the page already loads it.
 */
export function preloadTags(bundle: Bundle, sources: readonly string[]): HtmlTagDescriptor[] {
  const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
  const wanted = new Set<Chunk>();
  const visit = (chunk: Chunk | undefined) => {
    if (!chunk || chunk.isEntry || wanted.has(chunk)) return;
    wanted.add(chunk);
    for (const name of chunk.imports ?? []) visit(chunks.find((c) => c.fileName === name));
  };
  for (const source of sources) {
    const chunk = chunks.find((c) => c.moduleIds?.some((id) => id.endsWith(`/${source}`)));
    // A renamed file would silently bring the slow load back.
    if (!chunk) throw new Error(`No built chunk contains ${source}`);
    visit(chunk);
  }
  return [...wanted].map((c) => ({
    tag: "link",
    attrs: { rel: "modulepreload", crossorigin: true, href: `/${c.fileName}` },
    injectTo: "head",
  }));
}

/**
 * Fetches code that on-demand pages need together with the main script, instead
 * of after it. Use it for big shared files only (the on-device database): on a
 * slow phone, preloading the pages' small files too made Gym slower, not faster.
 */
export function preloadChunks(sources: readonly string[]): Plugin {
  return {
    name: "gritleaf:preload-chunks",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (_html, { bundle }) => preloadTags((bundle ?? {}) as Bundle, sources),
    },
  };
}
