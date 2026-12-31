import test from "node:test";
import assert from "node:assert/strict";
import { LEDGER_ENTRIES_2026 } from "../src/data/ledger-2026.mjs";
import {
  computeMonthlySeries,
  computeTrialBalance,
  createCustomEntry,
  entriesToCsv,
  filterEntries,
  summarizeGitHubActivity,
  validateDoubleEntry
} from "../src/ledger-engine.mjs";

test("2026 baseline ledger balances with zero variance and zero issues", () => {
  const result = validateDoubleEntry(LEDGER_ENTRIES_2026);
  assert.equal(result.balanced, true);
  assert.equal(result.variance, 0);
  assert.equal(result.issues.length, 0);
  assert.equal(result.entryCount, 16);
  assert.equal(result.totalDebits, result.totalCredits);
  assert.ok(result.totalDebits > 200);
});

test("validateDoubleEntry rejects non-positive hours and identical accounts", () => {
  const bad = validateDoubleEntry([
    { id: "BAD-1", hours: 0, debitAccount: "1000", creditAccount: "9000" },
    { id: "BAD-2", hours: 5, debitAccount: "1000", creditAccount: "1000" }
  ]);
  assert.equal(bad.balanced, false);
  assert.equal(bad.issues.length, 2);
});

test("computeTrialBalance separates shipped hours from write-off hours accurately", () => {
  const tb = computeTrialBalance(LEDGER_ENTRIES_2026);
  assert.equal(tb.balanced, true);
  assert.equal(Number((tb.shippedHours + tb.writeOffHours).toFixed(2)), tb.totalDebits);
  assert.equal(tb.groups.length, 4);
  const sumGroups = tb.groups.reduce((acc, g) => acc + g.hours, 0);
  assert.equal(Number(sumGroups.toFixed(2)), tb.totalDebits);
  assert.ok(tb.writeOffHours > 0);
});

test("computeMonthlySeries covers all 12 months and sums to total hours", () => {
  const { series, maxHours } = computeMonthlySeries(LEDGER_ENTRIES_2026);
  assert.equal(series.length, 12);
  assert.ok(maxHours > 0);
  const total = series.reduce((acc, m) => acc + m.totalHours, 0);
  const tb = computeTrialBalance(LEDGER_ENTRIES_2026);
  assert.equal(Number(total.toFixed(2)), tb.totalDebits);
});

test("filterEntries handles quarter, category, status, and text search", () => {
  const q4WriteOffs = filterEntries(LEDGER_ENTRIES_2026, {
    quarter: "Q4",
    status: "Write-Off"
  });
  assert.equal(q4WriteOffs.length, 3);

  const sqliteHits = filterEntries(LEDGER_ENTRIES_2026, { query: "sqlite" });
  assert.equal(sqliteHits.length, 1);
  assert.equal(sqliteHits[0].id, "JE-2026-014");
});

test("createCustomEntry creates balanced voucher and rejects bad input", () => {
  const custom = createCustomEntry(
    {
      date: "2026-08-14",
      hours: "7.5",
      category: "4000",
      title: "Abandoned noisy scraper idea",
      artifact: "Notes",
      auditNote: "Stopped early after checking ToS.",
      lesson: "Check platform terms first."
    },
    2
  );
  assert.equal(custom.id, "JE-2026-USR-003");
  assert.equal(custom.quarter, "Q3");
  assert.equal(custom.status, "Write-Off");
  assert.equal(custom.hours, 7.5);

  const combined = validateDoubleEntry([...LEDGER_ENTRIES_2026, custom]);
  assert.equal(combined.balanced, true);
  assert.equal(combined.variance, 0);

  assert.throws(() => createCustomEntry({ title: "Hi", date: "2026-01-01", hours: 2 }));
  assert.throws(() => createCustomEntry({ title: "Valid", date: "2026-13-01", hours: 2 }));
  assert.throws(() => createCustomEntry({ title: "Valid", date: "2026-01-01", hours: -3 }));
});

test("entriesToCsv escapes commas, quotes, and leading Excel formula characters", () => {
  const csv = entriesToCsv([
    {
      id: "JE-TEST",
      date: "2026-12-31",
      quarter: "Q4",
      category: "1000",
      status: "Shipped",
      title: "=SUM(A1:A2), \"quoted\"",
      debitAccount: "+1010",
      creditAccount: "9000",
      hours: 3,
      artifact: "-demo",
      auditNote: "@note",
      lesson: "clean"
    }
  ]);
  const lines = csv.split("\r\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[1].includes("\"'=SUM(A1:A2), \"\"quoted\"\"\""));
  assert.ok(lines[1].includes("'+1010"));
  assert.ok(lines[1].includes("'-demo"));
  assert.ok(lines[1].includes("'@note"));
});

test("summarizeGitHubActivity sorts repos and counts 2026 updates and languages", () => {
  const summary = summarizeGitHubActivity(
    "buisituanvn",
    [
      { name: "old-repo", language: "JavaScript", stargazers_count: 2, updated_at: "2025-04-01T00:00:00Z" },
      { name: "new-repo", language: "Python", stargazers_count: 5, updated_at: "2026-12-24T00:00:00Z" },
      { name: "second-py", language: "Python", stargazers_count: 1, updated_at: "2026-12-10T00:00:00Z" }
    ],
    [{ type: "PushEvent" }, { type: "WatchEvent" }, { type: "PushEvent" }]
  );
  assert.equal(summary.publicRepoCount, 3);
  assert.equal(summary.updatedIn2026, 2);
  assert.equal(summary.totalStars, 8);
  assert.equal(summary.recentPushEvents, 2);
  assert.equal(summary.topLanguages[0].name, "Python");
  assert.equal(summary.topLanguages[0].count, 2);
  assert.equal(summary.highlightedRepos[0].name, "new-repo");
});
