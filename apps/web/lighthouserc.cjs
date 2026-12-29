// Lighthouse CI: performance budget + accessibility/best-practice scores for the built shell.
// Lighthouse 12+ no longer has a PWA category, so "installable" and "opens offline" are
// checked in Playwright instead (e2e/shell.spec.ts › PWA), using Chrome's own
// installability check (the same one Lighthouse used).
module.exports = {
  ci: {
    collect: {
      // Production build (no test auth bypass), served the way users get it.
      startServerCommand: "pnpm exec vite preview",
      startServerReadyPattern: "localhost:4318",
      url: ["http://localhost:4318/food", "http://localhost:4318/gym"],
      numberOfRuns: 3,
      settings: {
        chromeFlags: "--no-sandbox --headless=new",
        // Really slow the page down. Lighthouse's default only estimates that from a fast run:
        // it said 0.75 s when a slow phone showed nothing for 3.9 s.
        throttlingMethod: "devtools",
      },
    },
    assert: {
      assertions: {
        // A mid-range phone on slow 4G.
        "categories:performance": ["error", { minScore: 0.9 }],
        "categories:accessibility": ["error", { minScore: 0.95 }],
        "categories:best-practices": ["error", { minScore: 0.9 }],
        "first-contentful-paint": ["error", { maxNumericValue: 2500 }],
        "largest-contentful-paint": ["error", { maxNumericValue: 2500 }],
        "total-blocking-time": ["error", { maxNumericValue: 200 }],
        "cumulative-layout-shift": ["error", { maxNumericValue: 0.1 }],
        // Transfer-size budget in bytes (compressed). The shell is ~110 kB of JS today;
        // feature work must justify going past these.
        "resource-summary:script:size": ["error", { maxNumericValue: 180_000 }],
        "resource-summary:stylesheet:size": ["error", { maxNumericValue: 20_000 }],
        "resource-summary:font:size": ["error", { maxNumericValue: 80_000 }],
        "resource-summary:total:size": ["error", { maxNumericValue: 350_000 }],
      },
    },
    // Reports stay on the CI runner (uploaded as an artifact), never a public server.
    upload: { target: "filesystem", outputDir: ".lighthouseci/reports" },
  },
};
