/** Part of the first download, so a wrong address gets its answer at once. */
export function NotFoundPage() {
  return (
    <section className="page" aria-labelledby="page-title">
      <h1 id="page-title" className="page-title">
        Not found
      </h1>
      <div className="placeholder">
        <p>That page doesn't exist. Pick a section from the menu.</p>
      </div>
    </section>
  );
}
