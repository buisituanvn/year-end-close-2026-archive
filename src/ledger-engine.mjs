import { ACCOUNT_GROUPS, TIME_EQUITY_ACCOUNT } from "./data/ledger-2026.mjs";

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

export function validateDoubleEntry(entries) {
  const issues = [];
  let totalDebits = 0;
  let totalCredits = 0;

  for (const entry of entries) {
    const hrs = Number(entry.hours);
    if (!Number.isFinite(hrs) || hrs <= 0) {
      issues.push(`${entry.id || "UNKNOWN"}: hours must be a positive number`);
      continue;
    }
    if (!entry.debitAccount || !entry.creditAccount) {
      issues.push(`${entry.id || "UNKNOWN"}: missing debit or credit account`);
      continue;
    }
    if (entry.debitAccount === entry.creditAccount) {
      issues.push(`${entry.id || "UNKNOWN"}: debit and credit accounts must differ`);
      continue;
    }
    totalDebits += hrs;
    totalCredits += hrs;
  }

  const roundedDebits = Number(totalDebits.toFixed(2));
  const roundedCredits = Number(totalCredits.toFixed(2));
  const variance = Number((roundedDebits - roundedCredits).toFixed(2));

  return {
    entryCount: entries.length,
    totalDebits: roundedDebits,
    totalCredits: roundedCredits,
    variance,
    balanced: variance === 0 && issues.length === 0,
    issues
  };
}

export function computeTrialBalance(entries) {
  const validation = validateDoubleEntry(entries);
  const groupTotals = {};

  for (const code of Object.keys(ACCOUNT_GROUPS)) {
    groupTotals[code] = {
      ...ACCOUNT_GROUPS[code],
      entries: 0,
      hours: 0,
      sharePct: 0
    };
  }

  let shippedHours = 0;
  let writeOffHours = 0;
  let publicArtifacts = 0;

  for (const entry of entries) {
    const hrs = Number(entry.hours) || 0;
    const grp = groupTotals[entry.category];
    if (grp) {
      grp.entries += 1;
      grp.hours = Number((grp.hours + hrs).toFixed(2));
    }
    if (entry.status === "Write-Off" || entry.category === "4000") {
      writeOffHours += hrs;
    } else {
      shippedHours += hrs;
      publicArtifacts += 1;
    }
  }

  const totalHours = validation.totalDebits;
  for (const grp of Object.values(groupTotals)) {
    grp.sharePct = totalHours > 0 ? Number(((grp.hours / totalHours) * 100).toFixed(1)) : 0;
  }

  return {
    ...validation,
    shippedHours: Number(shippedHours.toFixed(2)),
    writeOffHours: Number(writeOffHours.toFixed(2)),
    writeOffRatioPct: totalHours > 0 ? Number(((writeOffHours / totalHours) * 100).toFixed(1)) : 0,
    publicArtifacts,
    groups: Object.values(groupTotals)
  };
}

export function computeMonthlySeries(entries) {
  const series = MONTH_LABELS.map((label, idx) => ({
    month: idx + 1,
    label,
    shippedHours: 0,
    writeOffHours: 0,
    totalHours: 0,
    count: 0
  }));

  for (const entry of entries) {
    const m = Number(entry.month);
    if (m < 1 || m > 12) continue;
    const bucket = series[m - 1];
    const hrs = Number(entry.hours) || 0;
    bucket.count += 1;
    bucket.totalHours = Number((bucket.totalHours + hrs).toFixed(2));
    if (entry.status === "Write-Off" || entry.category === "4000") {
      bucket.writeOffHours = Number((bucket.writeOffHours + hrs).toFixed(2));
    } else {
      bucket.shippedHours = Number((bucket.shippedHours + hrs).toFixed(2));
    }
  }

  const maxHours = series.reduce((acc, item) => Math.max(acc, item.totalHours), 0);
  return { series, maxHours };
}

export function filterEntries(entries, filters = {}) {
  const {
    quarter = "ALL",
    month = "ALL",
    category = "ALL",
    status = "ALL",
    query = ""
  } = filters;

  const q = String(query || "").trim().toLowerCase();

  return entries.filter((entry) => {
    if (quarter !== "ALL" && entry.quarter !== quarter) return false;
    if (month !== "ALL" && Number(entry.month) !== Number(month)) return false;
    if (category !== "ALL" && entry.category !== category) return false;
    if (status !== "ALL" && entry.status !== status) return false;
    if (q) {
      const haystack = [
        entry.id,
        entry.title,
        entry.debitAccount,
        entry.artifact,
        entry.auditNote,
        entry.lesson
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function createCustomEntry(input, existingCount = 0) {
  const title = String(input.title || "").trim();
  const date = String(input.date || "2026-12-31").trim();
  const category = ACCOUNT_GROUPS[input.category] ? input.category : "1000";
  const hours = Number(input.hours);
  const artifact = String(input.artifact || "").trim() || "Personal 2026 milestone";
  const auditNote = String(input.auditNote || "").trim() || "Logged directly into the 2026 Year-End Close Archive.";
  const lesson = String(input.lesson || "").trim() || "Recorded to keep the 2026 closing ledger complete.";

  if (title.length < 3) {
    throw new Error("Title must be at least 3 characters.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Date must use YYYY-MM-DD format.");
  }
  if (!Number.isFinite(hours) || hours <= 0 || hours > 2000) {
    throw new Error("Hours must be a number between 0.5 and 2000.");
  }

  const month = Number(date.slice(5, 7));
  if (month < 1 || month > 12) {
    throw new Error("Month must be between 01 and 12.");
  }
  const quarter = `Q${Math.ceil(month / 3)}`;
  const seq = String(existingCount + 1).padStart(3, "0");
  const isWriteOff = category === "4000";
  const defaultDebitMap = {
    "1000": "1090 · Custom Engineering Entry",
    "2000": "2090 · Custom Finance Entry",
    "3000": "3090 · Custom Writing Entry",
    "4000": "4090 · Custom Write-Off Entry"
  };

  return {
    id: `JE-2026-USR-${seq}`,
    date,
    month,
    quarter,
    title,
    category,
    status: isWriteOff ? "Write-Off" : "Shipped",
    debitAccount: String(input.debitAccount || "").trim() || defaultDebitMap[category],
    creditAccount: TIME_EQUITY_ACCOUNT,
    hours: Number(hours.toFixed(2)),
    artifact,
    evidenceUrl: null,
    auditNote,
    lesson,
    isCustom: true
  };
}

export function summarizeGitHubActivity(username, repos = [], events = []) {
  const cleanUser = String(username || "").trim() || "unknown";
  const safeRepos = Array.isArray(repos) ? repos : [];
  const safeEvents = Array.isArray(events) ? events : [];

  const languageCounts = {};
  let totalStars = 0;
  let updatedIn2026 = 0;

  for (const repo of safeRepos) {
    if (repo.language) {
      languageCounts[repo.language] = (languageCounts[repo.language] || 0) + 1;
    }
    totalStars += Number(repo.stargazers_count || 0);
    if (String(repo.updated_at || "").startsWith("2026")) {
      updatedIn2026 += 1;
    }
  }

  const topLanguages = Object.entries(languageCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const pushEventsCount = safeEvents.filter((ev) => ev && ev.type === "PushEvent").length;

  const highlightedRepos = [...safeRepos]
    .sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")))
    .slice(0, 6)
    .map((repo) => ({
      name: repo.name,
      description: repo.description || "No repository description provided.",
      language: repo.language || "Plain Text",
      stars: Number(repo.stargazers_count || 0),
      updatedAt: String(repo.updated_at || "").slice(0, 10) || "n/a",
      url: repo.html_url || `https://github.com/${cleanUser}/${repo.name}`
    }));

  return {
    username: cleanUser,
    publicRepoCount: safeRepos.length,
    updatedIn2026,
    totalStars,
    recentPushEvents: pushEventsCount,
    topLanguages,
    highlightedRepos
  };
}

function escapeCsvCell(value) {
  let text = String(value ?? "");
  // Guard against spreadsheet formula injection when opened in Excel
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function entriesToCsv(entries) {
  const headers = [
    "Journal_ID",
    "Date",
    "Quarter",
    "Category_Code",
    "Status",
    "Title",
    "Debit_Account",
    "Credit_Account",
    "Debit_Hours",
    "Credit_Hours",
    "Artifact",
    "Audit_Note",
    "Lesson"
  ];

  const rows = [headers.join(",")];
  for (const e of entries) {
    const row = [
      e.id,
      e.date,
      e.quarter,
      e.category,
      e.status,
      e.title,
      e.debitAccount,
      e.creditAccount,
      Number(e.hours).toFixed(2),
      Number(e.hours).toFixed(2),
      e.artifact,
      e.auditNote,
      e.lesson
    ].map(escapeCsvCell);
    rows.push(row.join(","));
  }

  return rows.join("\r\n");
}
