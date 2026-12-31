import {
  ACCOUNT_GROUPS,
  FALLBACK_GITHUB_SNAPSHOT,
  LEDGER_ENTRIES_2026
} from "./data/ledger-2026.mjs";
import {
  computeMonthlySeries,
  computeTrialBalance,
  createCustomEntry,
  entriesToCsv,
  filterEntries,
  summarizeGitHubActivity
} from "./ledger-engine.mjs";

const STORAGE_KEY = "fy2026_personal_ledger_custom_entries_v1";

const state = {
  activeTab: "trial-balance",
  customEntries: loadCustomEntries(),
  filters: {
    quarter: "ALL",
    month: "ALL",
    category: "ALL",
    status: "ALL",
    query: ""
  }
};

function loadCustomEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomEntries() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.customEntries));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

function getAllEntries() {
  return [...LEDGER_ENTRIES_2026, ...state.customEntries].sort((a, b) =>
    a.date.localeCompare(b.date) || a.id.localeCompare(b.id)
  );
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function statusBadgeClass(status) {
  if (status === "Write-Off") return "badge badge-writeoff";
  if (status === "Published") return "badge badge-published";
  return "badge badge-shipped";
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    const active = btn.dataset.tab === tabId;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".panel").forEach((panel) => {
    panel.classList.toggle("is-active", panel.id === `panel-${tabId}`);
  });
}

function renderSummaryAndTrialBalance(entries) {
  const tb = computeTrialBalance(entries);

  document.getElementById("kpi-entries").textContent = String(tb.entryCount);
  document.getElementById("kpi-artifacts").textContent = `${tb.publicArtifacts} shipped / published`;
  document.getElementById("kpi-hours").textContent = tb.totalDebits.toFixed(2);
  document.getElementById("kpi-writeoff").textContent = `${tb.writeOffRatioPct.toFixed(1)}%`;
  document.getElementById("kpi-writeoff-hours").textContent = `${tb.writeOffHours.toFixed(2)} hrs expensed`;
  document.getElementById("kpi-variance").textContent = tb.variance.toFixed(2);

  const badge = document.getElementById("header-balance-badge");
  if (tb.balanced) {
    badge.textContent = `TRIAL BALANCE: BALANCED (${tb.variance.toFixed(2)} VARIANCE)`;
    badge.classList.remove("is-error");
  } else {
    badge.textContent = `VARIANCE ALERT: ${tb.variance.toFixed(2)}`;
    badge.classList.add("is-error");
  }

  const tbody = document.getElementById("trial-balance-rows");
  tbody.innerHTML = tb.groups
    .map(
      (grp) => `
      <tr class="tb-clickable" data-category="${grp.code}">
        <td>
          <span class="entry-title mono">${grp.code} · ${escapeHtml(grp.name)}</span>
          <span class="entry-sub">${escapeHtml(grp.description)}</span>
        </td>
        <td class="num mono">${grp.entries}</td>
        <td class="num mono">${grp.hours.toFixed(2)}</td>
        <td class="num mono">${grp.sharePct.toFixed(1)}%</td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("tr.tb-clickable").forEach((row) => {
    row.addEventListener("click", () => {
      state.filters.category = row.dataset.category;
      document.getElementById("filter-category").value = state.filters.category;
      renderGeneralLedger(getAllEntries());
      switchTab("general-ledger");
    });
  });

  document.getElementById("tb-total-entries").textContent = String(tb.entryCount);
  document.getElementById("tb-total-debits").textContent = tb.totalDebits.toFixed(2);
  document.getElementById("tb-total-credits-count").textContent = String(tb.entryCount);
  document.getElementById("tb-total-credits").textContent = tb.totalCredits.toFixed(2);
}

function renderMonthlyChart(entries) {
  const { series, maxHours } = computeMonthlySeries(entries);
  const scaleMax = Math.max(maxHours, 10);
  const svgW = 540;
  const svgH = 235;
  const padTop = 20;
  const padBottom = 34;
  const padLeft = 14;
  const padRight = 14;
  const plotH = svgH - padTop - padBottom;
  const slotW = (svgW - padLeft - padRight) / 12;
  const barW = Math.floor(slotW * 0.58);

  const barsSvg = series
    .map((m, i) => {
      const xSlot = padLeft + i * slotW;
      const xBar = xSlot + (slotW - barW) / 2;
      const shippedH = (m.shippedHours / scaleMax) * plotH;
      const writeOffH = (m.writeOffHours / scaleMax) * plotH;
      const yWriteOff = padTop + plotH - writeOffH;
      const yShipped = yWriteOff - shippedH;
      const labelY = padTop + plotH + 18;
      const totalLabelY = Math.max(12, yShipped - 5);

      return `
        <g class="month-bar-group" data-month="${m.month}" tabindex="0" role="button" aria-label="${m.label}: ${m.totalHours} hours">
          <rect class="bar-bg" x="${xSlot + 2}" y="${padTop}" width="${slotW - 4}" height="${plotH}" rx="3" fill="transparent"></rect>
          ${m.shippedHours > 0 ? `<rect x="${xBar}" y="${yShipped.toFixed(1)}" width="${barW}" height="${shippedH.toFixed(1)}" rx="2" fill="#1b4d3e"></rect>` : ""}
          ${m.writeOffHours > 0 ? `<rect x="${xBar}" y="${yWriteOff.toFixed(1)}" width="${barW}" height="${writeOffH.toFixed(1)}" rx="2" fill="#9b2c2c"></rect>` : ""}
          ${m.totalHours > 0 ? `<text x="${xSlot + slotW / 2}" y="${totalLabelY.toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" fill="#596068">${Math.round(m.totalHours)}</text>` : ""}
          <text x="${xSlot + slotW / 2}" y="${labelY}" text-anchor="middle" font-family="Inter, sans-serif" font-size="11" font-weight="600" fill="#171c20">${m.label}</text>
        </g>`;
    })
    .join("");

  const wrap = document.getElementById("monthly-chart-wrap");
  wrap.innerHTML = `
    <svg viewBox="0 0 ${svgW} ${svgH}" style="width:100%;height:auto;display:block" role="img" aria-label="Monthly 2026 hours chart">
      <line x1="${padLeft}" y1="${padTop + plotH}" x2="${svgW - padRight}" y2="${padTop + plotH}" stroke="#bfb49d" stroke-width="1" />
      ${barsSvg}
    </svg>`;

  wrap.querySelectorAll(".month-bar-group").forEach((el) => {
    const pickMonth = () => {
      state.filters.month = el.dataset.month;
      document.getElementById("filter-month").value = state.filters.month;
      renderGeneralLedger(getAllEntries());
      switchTab("general-ledger");
    };
    el.addEventListener("click", pickMonth);
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        pickMonth();
      }
    });
  });
}

function renderGeneralLedger(entries) {
  const filtered = filterEntries(entries, state.filters);
  document.getElementById("ledger-count-label").textContent =
    `Showing ${filtered.length} of ${entries.length} vouchers`;

  const tbody = document.getElementById("general-ledger-rows");
  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="small-muted">No journal vouchers match the current filters.</td>
      </tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map(
      (entry) => `
      <tr data-entry-id="${escapeHtml(entry.id)}">
        <td class="mono">${escapeHtml(entry.id)}</td>
        <td class="mono">${escapeHtml(entry.date)}</td>
        <td>
          <span class="entry-title">${escapeHtml(entry.title)}</span>
          <span class="entry-sub mono">Dr ${escapeHtml(entry.debitAccount)}</span>
        </td>
        <td><span class="${statusBadgeClass(entry.status)}">${escapeHtml(entry.status)}</span></td>
        <td class="num mono">${Number(entry.hours).toFixed(2)}</td>
        <td class="no-print">
          <button type="button" class="btn btn-secondary btn-small btn-open-voucher" data-entry-id="${escapeHtml(entry.id)}">Voucher</button>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("tr[data-entry-id]").forEach((row) => {
    row.addEventListener("click", () => openVoucherModal(row.dataset.entryId));
  });
}

function renderWriteOffs(entries) {
  const writeOffs = entries.filter(
    (entry) => entry.status === "Write-Off" || entry.category === "4000"
  );
  const totalHrs = writeOffs.reduce((acc, e) => acc + Number(e.hours || 0), 0);
  document.getElementById("writeoff-summary-badge").textContent =
    `${writeOffs.length} entries · ${totalHrs.toFixed(2)} hrs`;

  const container = document.getElementById("writeoff-cards");
  container.innerHTML = writeOffs
    .map(
      (entry) => `
      <article class="writeoff-card">
        <div class="writeoff-card-head mono">
          <span>${escapeHtml(entry.id)} · ${escapeHtml(entry.date)}</span>
          <span>${Number(entry.hours).toFixed(2)} hrs</span>
        </div>
        <h3>${escapeHtml(entry.title)}</h3>
        <p>${escapeHtml(entry.auditNote)}</p>
        <p class="lesson-box"><strong>2027 Rule:</strong> ${escapeHtml(entry.lesson)}</p>
      </article>`
    )
    .join("");
}

function renderCustomList() {
  const list = document.getElementById("custom-entries-list");
  document.getElementById("custom-count").textContent = String(state.customEntries.length);

  if (state.customEntries.length === 0) {
    list.innerHTML = `<li class="small-muted">No custom entries added yet. Use the form on the left to post one.</li>`;
    return;
  }

  list.innerHTML = state.customEntries
    .map(
      (entry) => `
      <li>
        <div>
          <strong class="mono">${escapeHtml(entry.id)}</strong> · ${escapeHtml(entry.title)}
          <div class="small-muted mono">${escapeHtml(entry.date)} · ${Number(entry.hours).toFixed(2)} hrs · ${escapeHtml(ACCOUNT_GROUPS[entry.category]?.shortName || entry.category)}</div>
        </div>
        <button type="button" class="btn btn-secondary btn-small btn-del-custom" data-id="${escapeHtml(entry.id)}">Remove</button>
      </li>`
    )
    .join("");

  list.querySelectorAll(".btn-del-custom").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.customEntries = state.customEntries.filter((e) => e.id !== btn.dataset.id);
      saveCustomEntries();
      renderAll();
    });
  });
}

function renderGitHubSummary(summary, sourceLabel) {
  document.getElementById("github-source-tag").textContent = sourceLabel;

  document.getElementById("github-kpis").innerHTML = `
    <article class="kpi-card">
      <span class="kpi-label">GitHub Account</span>
      <strong class="kpi-value mono">@${escapeHtml(summary.username)}</strong>
      <span class="kpi-meta">Public profile audit</span>
    </article>
    <article class="kpi-card">
      <span class="kpi-label">Public Repos</span>
      <strong class="kpi-value mono">${summary.publicRepoCount}</strong>
      <span class="kpi-meta">${summary.updatedIn2026} active in 2026</span>
    </article>
    <article class="kpi-card">
      <span class="kpi-label">Recent Push Events</span>
      <strong class="kpi-value mono">${summary.recentPushEvents}</strong>
      <span class="kpi-meta">Public API window</span>
    </article>
    <article class="kpi-card">
      <span class="kpi-label">Total Stars</span>
      <strong class="kpi-value mono">${summary.totalStars}</strong>
      <span class="kpi-meta">Across listed repos</span>
    </article>`;

  document.getElementById("github-languages").innerHTML =
    summary.topLanguages.length > 0
      ? summary.topLanguages
          .map(
            (lang) =>
              `<span class="lang-pill">${escapeHtml(lang.name)}: ${lang.count}</span>`
          )
          .join("")
      : `<span class="small-muted">No primary language metadata returned.</span>`;

  document.getElementById("github-repo-list").innerHTML =
    summary.highlightedRepos.length > 0
      ? summary.highlightedRepos
          .map(
            (repo) => `
            <article class="repo-card">
              <a href="${escapeHtml(repo.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(repo.name)}</a>
              <p>${escapeHtml(repo.description)}</p>
              <div class="repo-meta mono">
                <span>${escapeHtml(repo.language)}</span>
                <span>Updated ${escapeHtml(repo.updatedAt)}</span>
                <span>Stars: ${repo.stars}</span>
              </div>
            </article>`
          )
          .join("")
      : `<p class="small-muted">No public repositories found for this username.</p>`;
}

async function fetchLiveGitHub(username) {
  const statusEl = document.getElementById("github-status-msg");
  const cleanUser = String(username || "").trim();
  if (!/^[a-zA-Z0-9-]{1,39}$/.test(cleanUser)) {
    statusEl.textContent = "Please enter a valid GitHub username (letters, numbers, hyphens).";
    return;
  }

  statusEl.textContent = `Querying public GitHub API for @${cleanUser}...`;
  try {
    const [repoRes, eventRes] = await Promise.all([
      fetch(`https://api.github.com/users/${encodeURIComponent(cleanUser)}/repos?sort=updated&per_page=30`),
      fetch(`https://api.github.com/users/${encodeURIComponent(cleanUser)}/events/public?per_page=30`)
    ]);

    if (!repoRes.ok) {
      throw new Error(`GitHub API returned HTTP ${repoRes.status}`);
    }

    const repos = await repoRes.json();
    const events = eventRes.ok ? await eventRes.json() : [];
    const summary = summarizeGitHubActivity(cleanUser, repos, events);
    renderGitHubSummary(summary, `Source: Live GitHub API (${new Date().toISOString().slice(0, 10)})`);
    statusEl.textContent = `Synced ${summary.publicRepoCount} public repositories for @${cleanUser}.`;
  } catch (err) {
    if (cleanUser.toLowerCase() === FALLBACK_GITHUB_SNAPSHOT.username) {
      const fallbackSummary = summarizeGitHubActivity(
        FALLBACK_GITHUB_SNAPSHOT.username,
        FALLBACK_GITHUB_SNAPSHOT.repos,
        []
      );
      renderGitHubSummary(
        fallbackSummary,
        `Source: Cached Snapshot (${FALLBACK_GITHUB_SNAPSHOT.capturedAt})`
      );
      statusEl.textContent = `Live API unavailable (${err.message}). Showing verified cached snapshot for @${cleanUser}.`;
    } else {
      statusEl.textContent = `Could not load @${cleanUser} (${err.message}). GitHub unauthenticated rate limit is 60 req/hr.`;
    }
  }
}

function openVoucherModal(entryId) {
  const entry = getAllEntries().find((e) => e.id === entryId);
  if (!entry) return;

  document.getElementById("modal-voucher-id").textContent = entry.id;
  document.getElementById("modal-title").textContent = entry.title;
  document.getElementById("modal-date").textContent = `${entry.date} (${entry.quarter})`;
  document.getElementById("modal-status").textContent = entry.status;
  document.getElementById("modal-debit").textContent = entry.debitAccount;
  document.getElementById("modal-credit").textContent = entry.creditAccount;
  document.getElementById("modal-hours").textContent =
    `Dr ${Number(entry.hours).toFixed(2)} hrs / Cr ${Number(entry.hours).toFixed(2)} hrs`;
  document.getElementById("modal-artifact").textContent = entry.artifact;
  document.getElementById("modal-note").textContent = entry.auditNote;
  document.getElementById("modal-lesson").textContent = entry.lesson;

  const linkWrap = document.getElementById("modal-link-wrap");
  const linkEl = document.getElementById("modal-link");
  if (entry.evidenceUrl) {
    linkEl.href = entry.evidenceUrl;
    linkWrap.hidden = false;
  } else {
    linkWrap.hidden = true;
  }

  document.getElementById("voucher-modal").hidden = false;
}

function closeVoucherModal() {
  document.getElementById("voucher-modal").hidden = true;
}

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportCsv() {
  const csv = entriesToCsv(getAllEntries());
  triggerDownload("fy2026-personal-general-ledger.csv", csv, "text/csv;charset=utf-8");
}

function exportJson() {
  const entries = getAllEntries();
  const payload = {
    statement: "FY2026-CLOSE",
    trialBalance: computeTrialBalance(entries),
    entries
  };
  triggerDownload(
    "fy2026-personal-general-ledger.json",
    JSON.stringify(payload, null, 2),
    "application/json;charset=utf-8"
  );
}

function renderAll() {
  const entries = getAllEntries();
  renderSummaryAndTrialBalance(entries);
  renderMonthlyChart(entries);
  renderGeneralLedger(entries);
  renderWriteOffs(entries);
  renderCustomList();
}

function bindEvents() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("filter-quarter").addEventListener("change", (ev) => {
    state.filters.quarter = ev.target.value;
    renderGeneralLedger(getAllEntries());
  });
  document.getElementById("filter-month").addEventListener("change", (ev) => {
    state.filters.month = ev.target.value;
    renderGeneralLedger(getAllEntries());
  });
  document.getElementById("filter-category").addEventListener("change", (ev) => {
    state.filters.category = ev.target.value;
    renderGeneralLedger(getAllEntries());
  });
  document.getElementById("filter-status").addEventListener("change", (ev) => {
    state.filters.status = ev.target.value;
    renderGeneralLedger(getAllEntries());
  });
  document.getElementById("filter-query").addEventListener("input", (ev) => {
    state.filters.query = ev.target.value;
    renderGeneralLedger(getAllEntries());
  });

  document.getElementById("btn-reset-filters").addEventListener("click", () => {
    state.filters = { quarter: "ALL", month: "ALL", category: "ALL", status: "ALL", query: "" };
    document.getElementById("filter-quarter").value = "ALL";
    document.getElementById("filter-month").value = "ALL";
    document.getElementById("filter-category").value = "ALL";
    document.getElementById("filter-status").value = "ALL";
    document.getElementById("filter-query").value = "";
    renderGeneralLedger(getAllEntries());
  });

  document.getElementById("github-sync-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const user = document.getElementById("github-username").value;
    fetchLiveGitHub(user);
  });

  document.getElementById("custom-entry-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const msgEl = document.getElementById("custom-form-msg");
    try {
      const created = createCustomEntry(
        {
          date: document.getElementById("custom-date").value,
          hours: document.getElementById("custom-hours").value,
          category: document.getElementById("custom-category").value,
          title: document.getElementById("custom-title").value,
          artifact: document.getElementById("custom-artifact").value,
          auditNote: document.getElementById("custom-note").value,
          lesson: document.getElementById("custom-lesson").value
        },
        state.customEntries.length
      );
      state.customEntries.push(created);
      saveCustomEntries();
      renderAll();
      ev.target.reset();
      document.getElementById("custom-date").value = "2026-12-31";
      document.getElementById("custom-hours").value = "6";
      msgEl.textContent = `Posted ${created.id} (${created.hours.toFixed(2)} hrs Dr / Cr). Trial Balance remains 0.00 variance.`;
    } catch (err) {
      msgEl.textContent = err.message;
    }
  });

  document.getElementById("btn-clear-custom").addEventListener("click", () => {
    state.customEntries = [];
    saveCustomEntries();
    renderAll();
    document.getElementById("custom-form-msg").textContent = "Cleared all custom browser entries.";
  });

  document.getElementById("btn-export-csv").addEventListener("click", exportCsv);
  document.getElementById("btn-export-csv-panel").addEventListener("click", exportCsv);
  document.getElementById("btn-export-json-panel").addEventListener("click", exportJson);
  document.getElementById("btn-print").addEventListener("click", () => window.print());
  document.getElementById("btn-print-panel").addEventListener("click", () => window.print());

  document.getElementById("btn-close-modal").addEventListener("click", closeVoucherModal);
  document.getElementById("voucher-modal").addEventListener("click", (ev) => {
    if (ev.target.id === "voucher-modal") closeVoucherModal();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") closeVoucherModal();
  });
}

// Initial render
bindEvents();
renderAll();
renderGitHubSummary(
  summarizeGitHubActivity(
    FALLBACK_GITHUB_SNAPSHOT.username,
    FALLBACK_GITHUB_SNAPSHOT.repos,
    []
  ),
  `Source: Cached Snapshot (${FALLBACK_GITHUB_SNAPSHOT.capturedAt})`
);
