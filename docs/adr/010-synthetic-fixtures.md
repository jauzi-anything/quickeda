# ADR-010: Synthetic fixtures with computed ground truth

- **Status:** Accepted
- **Context:** The test plan uses the Maven Roasters dataset as its oracle. Whether it may be redistributed in a public repository is unclear (PRD Q8). CI still needs realistic data with known defects.
- **Decision:** `scripts/make-synthetic-fixtures.mjs` generates, from a fixed seed:
  - a coffee shop dataset (17,162 rows), shaped like the Maven data, with planted defects: repeated rows with new IDs, trailing spaces, products with two prices, and missing ID numbers. The generator counts each defect directly from the generated rows and writes the counts to `syn-coffee.expected.json`;
  - the small fixtures from TEST-PLAN 2.2 (`SYN-*`);
  - with `--big`, a 154k-row and a 100 MB file for the benchmarks. These go to `fixtures-private/` and are not committed.

  The Maven oracle tests stay in `packages/core/test/integration/maven.test.ts` and run when `MAVEN_DIR` is set.
- **Consequences:** CI is self-contained and the public sample dataset is safe to publish. The Maven oracle results still have to be produced locally before writing the case study.
