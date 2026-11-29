(() => {
  "use strict";

  const data = window.ZENLINK_DATA;
  const root = document.documentElement;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const colors = {
    mint: "#7df3c6",
    mintDeep: "#34d399",
    cyan: "#60d8f6",
    violet: "#a78bfa",
    amber: "#fbbf24",
    danger: "#fb7185",
    grid: "rgba(255,255,255,0.06)",
    muted: "#94a3b8",
    faint: "#64748b",
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function fmt(value, digits = 1) {
    if (value === null || value === undefined || Number.isNaN(value)) return "—";
    return Number(value).toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  function summaryFor(protocol, scenario) {
    return data.summary.find((s) => s.protocol === protocol && s.scenario === scenario);
  }

  function scenarioOrder() {
    const present = new Set(data.summary.map((s) => s.scenario));
    return Object.keys(data.meta.scenarios).filter((s) => present.has(s));
  }

  function showDataError(message) {
    document.querySelectorAll(".chart-wrap").forEach((wrap) => {
      wrap.innerHTML = `<div class="data-error">${escapeHtml(message)}</div>`;
    });
    const note = document.getElementById("table-note");
    if (note) note.textContent = message;
  }

  if (!data) {
    showDataError("Benchmark data did not load. Run: python3 scripts/export_web_data.py");
    return;
  }

  if (typeof Chart === "undefined") {
    showDataError("Chart.js did not load. Check your network connection and reload.");
    const note = document.getElementById("table-note");
    if (note) note.textContent = "Chart.js did not load; table rendering is unavailable.";
    return;
  }

  /* ---------------------------------------------------------------- header */

  const toggle = document.querySelector(".menu-toggle");
  const links = document.getElementById("nav-links");
  if (toggle && links) {
    toggle.addEventListener("click", () => {
      const open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    links.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        links.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  const revealItems = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !reducedMotion) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -40px" });
    revealItems.forEach((item) => observer.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add("visible"));
  }

  const navAnchors = Array.from(document.querySelectorAll(".nav-links a"));
  const sections = navAnchors
    .map((a) => document.querySelector(a.getAttribute("href")))
    .filter(Boolean);
  if ("IntersectionObserver" in window && sections.length) {
    const navObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        navAnchors.forEach((a) => {
          a.classList.toggle("active", a.getAttribute("href") === `#${entry.target.id}`);
        });
      });
    }, { rootMargin: "-35% 0px -55%", threshold: 0 });
    sections.forEach((section) => navObserver.observe(section));
  }

  /* ------------------------------------------------------------- headline */

  function animateNumber(el, target, digits) {
    if (reducedMotion || !Number.isFinite(target)) {
      el.textContent = fmt(target, digits);
      return;
    }
    const start = performance.now();
    const duration = 900;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = fmt(target * eased, digits);
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  const peak = Math.max(...data.summary
    .filter((s) => s.protocol === "zenlink" && s.senderMbps.mean !== null)
    .map((s) => s.senderMbps.mean));
  const peakEl = document.querySelector('[data-kpi="peak"]');
  const verifiedEl = document.querySelector('[data-kpi="verified"]');
  if (peakEl) animateNumber(peakEl, peak, 1);
  if (verifiedEl) animateNumber(verifiedEl, data.meta.verifiedRows, 0);

  const hashEl = document.getElementById("csv-hash");
  if (hashEl) {
    hashEl.textContent = `sha256 ${data.meta.sourceSha256.slice(0, 12)}…`;
    hashEl.title = data.meta.sourceSha256;
  }

  // The terminal sample is the first real loopback run, not a fabricated one.
  const sample = data.rows.find((r) => r.protocol === "zenlink" && r.scenario === "loopback");
  if (sample) {
    const terminalFields = {
      duration_ms: ["sender_duration_ms", (v) => fmt(v, 0)],
      sender_mbps: ["sender_mbps", (v) => fmt(v, 6)],
      sender_packets: ["sender_packets", (v) => fmt(v, 0)],
      retransmissions: ["retransmissions", (v) => fmt(v, 0)],
      rtt_ms: ["rtt_ms", (v) => fmt(v, 0)],
      cwnd_bytes: ["cwnd_bytes", (v) => fmt(v, 0)],
    };
    document.querySelectorAll("[data-terminal]").forEach((el) => {
      const entry = terminalFields[el.dataset.terminal];
      if (!entry) return;
      const [field, format] = entry;
      if (sample[field] !== null && sample[field] !== undefined) {
        el.textContent = format(sample[field]);
      }
    });
  }

  /* ---------------------------------------------------------------- charts */

  Chart.defaults.color = colors.muted;
  Chart.defaults.font.family = '"JetBrains Mono", ui-monospace, monospace';
  Chart.defaults.font.size = 10;
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.responsive = true;
  Chart.defaults.plugins.legend.labels.boxWidth = 10;
  Chart.defaults.plugins.legend.labels.boxHeight = 10;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.padding = 18;

  const tooltipStyle = {
    backgroundColor: "rgba(8,13,21,0.96)",
    titleColor: "#eef4f7",
    bodyColor: "#cbd5e1",
    borderColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    padding: 12,
    cornerRadius: 10,
    displayColors: true,
    boxPadding: 5,
  };

  const axis = {
    grid: { color: colors.grid, drawTicks: false },
    border: { display: false },
    ticks: { padding: 10, maxRotation: 0 },
  };

  function gradient(chart, from, to, vertical = true) {
    const area = chart.chartArea;
    if (!area) return from;
    const g = vertical
      ? chart.ctx.createLinearGradient(0, area.bottom, 0, area.top)
      : chart.ctx.createLinearGradient(area.left, 0, area.right, 0);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    return g;
  }

  function baseOptions(extra = {}) {
    return Object.assign({
      interaction: { mode: "index", intersect: false },
      animation: reducedMotion ? false : { duration: 750, easing: "easeOutQuart" },
      plugins: Object.assign({ tooltip: tooltipStyle }, extra.plugins || {}),
      scales: {},
    }, extra);
  }

  const labels = scenarioOrder();
  const zenlink = labels.map((s) => summaryFor("zenlink", s));
  const tcp = labels.map((s) => summaryFor("tcp", s));

  // Throughput: sender + receiver, with TCP only where it was actually measured.
  new Chart(document.getElementById("throughputChart"), {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "ZenLink sender",
          data: zenlink.map((s) => s?.senderMbps.mean ?? null),
          backgroundColor: (c) => gradient(c.chart, "rgba(125,243,198,0.25)", colors.mint),
          borderRadius: 7,
          borderSkipped: false,
          maxBarThickness: 38,
        },
        {
          label: "ZenLink receiver",
          data: zenlink.map((s) => s?.receiverMbps.mean ?? null),
          backgroundColor: "rgba(96,216,246,0.34)",
          borderRadius: 7,
          borderSkipped: false,
          maxBarThickness: 38,
        },
        {
          label: "TCP sender",
          data: tcp.map((s) => s?.senderMbps.mean ?? null),
          backgroundColor: "rgba(167,139,250,0.42)",
          borderRadius: 7,
          borderSkipped: false,
          maxBarThickness: 38,
        },
      ],
    },
    options: baseOptions({
      scales: {
        x: Object.assign({}, axis),
        y: Object.assign({}, axis, {
          beginAtZero: true,
          title: { display: true, text: "Mbit/s", color: colors.faint, font: { size: 9 } },
          ticks: Object.assign({}, axis.ticks, {
            callback: (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v,
          }),
        }),
      },
      plugins: {
        tooltip: Object.assign({}, tooltipStyle, {
          callbacks: {
            afterBody: (items) => {
              const s = zenlink[items[0].dataIndex];
              if (!s) return "";
              return `min ${fmt(s.senderMbps.min)} / max ${fmt(s.senderMbps.max)} Mbit/s`;
            },
          },
        }),
      },
    }),
  });

  // Configured loss vs mean retransmissions.
  new Chart(document.getElementById("lossChart"), {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          type: "bar",
          label: "Configured loss (%)",
          data: zenlink.map((s) => s?.scenarioConfig.loss_pct ?? 0),
          backgroundColor: "rgba(251,191,36,0.55)",
          borderRadius: 6,
          yAxisID: "y",
          maxBarThickness: 30,
        },
        {
          type: "line",
          label: "Retransmissions",
          data: zenlink.map((s) => s?.retransmissions.mean ?? null),
          borderColor: colors.mint,
          backgroundColor: "rgba(125,243,198,0.10)",
          pointBackgroundColor: colors.mint,
          pointRadius: 4,
          pointHoverRadius: 6,
          tension: 0.34,
          fill: true,
          yAxisID: "y1",
        },
      ],
    },
    options: baseOptions({
      scales: {
        x: Object.assign({}, axis),
        y: Object.assign({}, axis, {
          beginAtZero: true,
          position: "left",
          title: { display: true, text: "loss %", color: colors.muted, font: { size: 9 } },
        }),
        y1: Object.assign({}, axis, {
          beginAtZero: true,
          position: "right",
          grid: { drawOnChartArea: false },
          title: { display: true, text: "count", color: colors.muted, font: { size: 9 } },
        }),
      },
      plugins: {
        tooltip: Object.assign({}, tooltipStyle, {
          callbacks: {
            afterBody: (items) => {
              const s = zenlink[items[0].dataIndex];
              if (!s) return "";
              return `relay dropped: ${fmt(s.proxyDropped.mean, 0)} / run`;
            },
          },
        }),
      },
    }),
  });

  // Final RTT estimate plus configured one-way delay for context.
  new Chart(document.getElementById("rttChart"), {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Final RTT (ms)",
          data: zenlink.map((s) => s?.rttMs.mean ?? null),
          borderColor: colors.cyan,
          backgroundColor: (c) => gradient(c.chart, "rgba(96,216,246,0.02)", "rgba(96,216,246,0.22)"),
          pointBackgroundColor: colors.cyan,
          pointRadius: 4,
          pointHoverRadius: 6,
          tension: 0.32,
          fill: true,
        },
        {
          label: "One-way delay (ms)",
          data: zenlink.map((s) => s?.scenarioConfig.delay_ms ?? 0),
          borderColor: "rgba(251,191,36,0.65)",
          borderDash: [5, 5],
          pointRadius: 3,
          tension: 0,
          fill: false,
        },
      ],
    },
    options: baseOptions({
      scales: {
        x: Object.assign({}, axis),
        y: Object.assign({}, axis, {
          beginAtZero: true,
          title: { display: true, text: "ms", color: colors.muted, font: { size: 9 } },
        }),
      },
    }),
  });

  const metricConfig = {
    senderMbps: { label: "Throughput (Mbit/s)", unit: "Mbit/s", digits: 1, better: "higher" },
    cpuMs: { label: "Sender CPU (ms)", unit: "ms", digits: 1, better: "lower" },
    durationMs: { label: "Duration (ms)", unit: "ms", digits: 1, better: "lower" },
  };

  const zLoop = summaryFor("zenlink", "loopback");
  const tLoop = summaryFor("tcp", "loopback");
  const tcpChart = new Chart(document.getElementById("tcpChart"), {
    type: "bar",
    data: {
      labels: ["ZenLink", "TCP"],
      datasets: [{
        label: metricConfig.senderMbps.label,
        data: [zLoop?.senderMbps.mean ?? null, tLoop?.senderMbps.mean ?? null],
        backgroundColor: (c) => gradient(c.chart, "rgba(0,0,0,0)", c.dataIndex === 1 ? colors.violet : colors.mint, false),
        borderRadius: 8,
        borderSkipped: false,
        maxBarThickness: 46,
      }],
    },
    options: baseOptions({
      indexAxis: "y",
      scales: {
        x: Object.assign({}, axis, {
          beginAtZero: true,
          title: { display: true, text: metricConfig.senderMbps.label, color: colors.muted, font: { size: 9 } },
        }),
        y: Object.assign({}, axis, { ticks: Object.assign({}, axis.ticks, { font: { size: 11 } }) }),
      },
      plugins: {
        legend: { display: false },
        tooltip: Object.assign({}, tooltipStyle, {
          callbacks: {
            label: (item) => ` ${fmt(item.raw)} ${metricConfig.senderMbps.unit}`,
            afterBody: () => `loopback · 10 MiB · 3 runs`,
          },
        }),
      },
    }),
  });

  function setComparisonMetric(metric) {
    const cfg = metricConfig[metric];
    if (!cfg || !zLoop || !tLoop) return;
    const dataset = tcpChart.data.datasets[0];
    const getter = {
      senderMbps: (s) => s.senderMbps.mean,
      cpuMs: (s) => s.cpuMs.mean,
      durationMs: (s) => s.durationMs.mean,
    }[metric];
    dataset.label = cfg.label;
    dataset.data = [getter(zLoop), getter(tLoop)];
    tcpChart.options.scales.x.title.text = cfg.label;
    tcpChart.options.plugins.tooltip.callbacks.label = (item) =>
      ` ${fmt(item.raw, cfg.digits)} ${cfg.unit}`;
    tcpChart.update();
  }

  document.querySelectorAll(".segmented button").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".segmented button").forEach((b) => b.classList.remove("active"));
      button.classList.add("active");
      setComparisonMetric(button.dataset.metric);
    });
  });

  /* ----------------------------------------------------------------- table */

  const state = { filter: "all", sort: "run", dir: 1 };
  const tbody = document.getElementById("run-table");
  const note = document.getElementById("table-note");

  function renderTable() {
    if (!tbody) return;
    const rows = data.rows
      .filter((r) => state.filter === "all" || r.protocol === state.filter)
      .slice()
      .sort((a, b) => {
        const av = a[state.sort];
        const bv = b[state.sort];
        if (av === bv) return 0;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        return (av > bv ? 1 : -1) * state.dir;
      });

    tbody.innerHTML = rows.map((r) => `
      <tr>
        <td><span class="protocol-pill ${r.protocol === "tcp" ? "tcp" : ""}">${escapeHtml(r.protocol)}</span></td>
        <td>${escapeHtml(r.scenario)}</td>
        <td class="num">${escapeHtml(r.run)}</td>
        <td class="num">${fmt(r.sender_mbps)}</td>
        <td class="num">${fmt(r.receiver_mbps)}</td>
        <td class="num">${fmt(r.sender_duration_ms, 0)}</td>
        <td class="num">${fmt(r.retransmissions, 0)}</td>
        <td class="num">${fmt(r.rtt_ms, 0)}</td>
        <td><span class="${r.verified === "yes" ? "verify-yes" : "verify-no"}">${r.verified === "yes" ? "✓" : "✕"}</span></td>
      </tr>`).join("");

    if (note) {
      note.textContent = `${rows.length} of ${data.rows.length} real transfers · sorted by ${state.sort} ${state.dir === 1 ? "ascending" : "descending"}`;
    }
  }

  document.querySelectorAll(".filters button").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".filters button").forEach((b) => b.classList.remove("active"));
      button.classList.add("active");
      state.filter = button.dataset.filter;
      renderTable();
    });
  });

  document.querySelectorAll("thead th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      state.dir = state.sort === key ? -state.dir : 1;
      state.sort = key;
      renderTable();
    });
  });

  renderTable();
})();
