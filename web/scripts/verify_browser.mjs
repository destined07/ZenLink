import { createSocket } from "node:dgram";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const BASE = process.env.ZENLINK_WEB_URL ?? "http://127.0.0.1:8000";
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = process.env.ZENLINK_SCREENSHOT_DIR ?? "/private/var/folders/r_/jj7fykx10sb7cr28tm87_b7h0000gn/T/zenlink-screenshots";

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
const page = await context.newPage();
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push("console: " + message.text());
});
page.on("pageerror", (error) => errors.push("pageerror: " + error.message));

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function freeUdpPort() {
  return new Promise((resolve, reject) => {
    const socket = createSocket("udp4");
    socket.once("error", reject);
    socket.bind(0, "127.0.0.1", () => {
      const address = socket.address();
      socket.close(() => resolve(address.port));
    });
  });
}

async function apiRequest(path, token, init = {}) {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "X-ZenLink-Token": token, ...(init.headers ?? {}) },
  });
  check(response.ok, `API ${init.method ?? "GET"} ${path} failed: ${response.status}`);
  return response.status === 204 ? null : response.json();
}

async function waitForApiStatus(path, token, terminal, timeout = 15000) {
  const deadline = Date.now() + timeout;
  let last = {};
  while (Date.now() < deadline) {
    last = await apiRequest(path, token);
    if (terminal.includes(last.status)) return last;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${path} did not reach ${terminal}: ${JSON.stringify(last)}`);
}

async function goto(route, heading) {
  await page.goto(`${BASE}/#${route}`, { waitUntil: "domcontentloaded" });
  if (heading) {
    await page.getByText(heading, { exact: false }).first().waitFor({ timeout: 15000 });
  }
}

async function heading() {
  return (await page.locator("h1").first().innerText()).trim();
}

async function checkNamedButtons(contextLabel) {
  const unnamed = await page.evaluate(() =>
    [...document.querySelectorAll("button")].filter((el) =>
      !(el.getAttribute("aria-label") || el.textContent?.trim()),
    ).length,
  );
  check(unnamed === 0, `${contextLabel}: ${unnamed} buttons without accessible names`);
}

try {
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  check((await heading()).includes("Your files keep moving"), "public landing tagline");
  const token = await page.evaluate(() => window.__ZENLINK_API_TOKEN__);
  check(typeof token === "string" && token.length > 10 && token !== "__ZENLINK_API_TOKEN__", "token injection");

  for (const label of ["Product", "How It Works", "Technology", "Documentation", "Get ZenLink", "Engineering Lab"]) {
    check(await page.getByRole("link", { name: label, exact: true }).count() > 0, `public nav link: ${label}`);
  }
  check(await page.getByRole("link", { name: /GitHub/ }).count() > 0, "public GitHub navigation link");
  check(await page.locator("canvas").count() >= 2, "both scroll visualizers should be present");
  check(await page.getByText("Scroll down to advance simulation", { exact: false }).count() > 0, "frame-player scroll hint restored");
  check(await page.getByText("3D Protocol Engine", { exact: false }).count() > 0, "frame-player section restored");
  check(await page.getByText("Protocol illustration", { exact: false }).count() > 0, "reliability story section restored");
  check(await page.getByText("68%", { exact: true }).count() === 0, "no fabricated progress value");

  const fonts = await page.evaluate(() => {
    const probe = document.createElement("code");
    probe.className = "font-mono";
    document.body.appendChild(probe);
    const result = {
      body: getComputedStyle(document.body).fontFamily,
      mono: getComputedStyle(probe).fontFamily,
    };
    probe.remove();
    return result;
  });
  check(fonts.body.includes("Instrument Sans"), "Instrument Sans not applied: " + fonts.body);
  check(fonts.mono.includes("JetBrains Mono Variable"), "JetBrains Mono not applied: " + fonts.mono);

  const routes = [
    ["/engineering", "Engineering workspace", "Engineering workspace"],
    ["/engineering/benchmarks", "Benchmark workbench", "Engineering"],
    ["/engineering/traces", "Trace explorer", "Engineering"],
    ["/engineering/protocol", "Packet anatomy", "Engineering"],
  ];
  for (const [route, expectedHeading, shellContext] of routes) {
    await goto(route, expectedHeading);
    check((await heading()).includes(expectedHeading), `${route} heading`);
    check(await page.getByText(shellContext, { exact: false }).count() > 0, `${route} shell context`);
    await checkNamedButtons(route);
  }

  const config = await apiRequest("/api/config", token);
  const tempDir = mkdtempSync(join(tmpdir(), "zenlink-browser-"));
  const filePath = join(tempDir, "browser-engineering.bin");
  writeFileSync(filePath, Buffer.from("ZenLink engineering telemetry payload\n".repeat(100)));

  const uploadForm = new FormData();
  uploadForm.append("file", new Blob([readFileSync(filePath)]), "browser-engineering.bin");
  const upload = await apiRequest("/api/uploads", token, { method: "POST", body: uploadForm });

  const transferForm = new FormData();
  transferForm.append("upload_id", upload.id);
  transferForm.append("options_json", JSON.stringify(config.defaults));
  const transfer = await apiRequest("/api/transfers", token, { method: "POST", body: transferForm });
  const finished = await waitForApiStatus(`/api/transfers/${transfer.id}`, token, ["succeeded", "failed"], 60000);
  check(finished.status === "succeeded", `engine transfer failed: ${finished.error}`);

  await goto("/engineering", "Engineering workspace");
  const jobButton = page.getByRole("button", { name: /browser-engineering\.bin/ }).first();
  await jobButton.waitFor({ timeout: 15000 });
  await jobButton.click();
  await page.getByText("Stream live", { exact: true }).waitFor({ timeout: 15000 });
  await page.getByText("Digest match", { exact: true }).waitFor({ timeout: 15000 });

  for (const label of ["Packets sent", "Packets acked", "Retransmissions", "Loss events", "Chunk map", "Event timeline"]) {
    check(await page.getByText(label, { exact: true }).count() > 0, `live telemetry label: ${label}`);
  }
  check(await page.getByText("listening", { exact: true }).count() > 0, "real listening event replayed");
  check(await page.getByText("result", { exact: true }).count() > 0, "real result event replayed");

  // Exercise the in-page transfer panel: this must create a real engine job.
  const uiFilePath = join(tempDir, "ui-engineering.bin");
  writeFileSync(uiFilePath, Buffer.from("ZenLink in-page transfer payload\n".repeat(100)));
  await page.getByLabel("File to transfer").setInputFiles(uiFilePath);
  await page.getByRole("button", { name: "Send file" }).click();
  await page.getByText(/Transfer .+ started/).waitFor({ timeout: 30000 });
  await page.getByRole("link", { name: "Download the verified result" }).waitFor({ timeout: 60000 });
  check(
    await page.getByText("SHA-256 verified by the receiver engine.", { exact: false }).count() > 0,
    "in-page transfer reported engine verification",
  );

  check(await page.getByText("N/A", { exact: true }).count() === 0, "no N/A placeholder");
  check(await page.locator("canvas").count() === 0, "engineering canvas visualizer should not exist");
  await checkNamedButtons("/engineering live workspace");

  await page.getByText("Setup from source", { exact: true }).click();
  check(await page.getByText("git clone https://github.com/destined07/ZenLink.git && cd ZenLink", { exact: false }).count() > 0, "clone command visible");
  check(await page.getByRole("link", { name: /ZenLink repository on GitHub/ }).count() > 0, "setup repository link");
  await page.getByRole("button", { name: "Copy clone command" }).click();
  await page.getByText("Copied", { exact: true }).first().waitFor({ timeout: 5000 });
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  check(clipboard.includes("git clone https://github.com/destined07/ZenLink.git"), "copy button wrote clone command");

  await goto("/engineering/benchmarks", "Benchmark workbench");
  check(await page.getByText("120 s per run").count() === 1, "fixed timeout visible");
  check(await page.getByText("Mixed-scenario timeouts are surfaced as errors, not converted to zero throughput.", { exact: false }).count() === 1, "timeout honesty note");
  const benchmarkText = await page.locator("body").innerText();
  const benchmarkData = await apiRequest("/api/benchmarks/data", token);
  check(
    benchmarkText.includes(benchmarkData.meta.sourceSha256),
    "committed benchmark snapshot hash",
  );

  await goto("/engineering/protocol", "Packet anatomy");
  await page.getByText("Fixed header fields").waitFor({ timeout: 10000 });
  check(await page.locator("table tbody tr").count() >= 10, "protocol header fields loaded");
  await page.locator("select").selectOption("9");
  check(await page.getByText(/Selected type payload:/).count() === 1, "packet type interaction");

  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height, viewport] of [[1280, 900, "desktop"], [390, 844, "mobile"]]) {
    await page.setViewportSize({ width, height });
    for (const [route, name] of [["/", "landing"], ["/engineering", "engineering"], ["/engineering/benchmarks", "benchmarks"]]) {
      await goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(overflow <= 1, `${viewport} ${name} horizontal overflow: ${overflow}px`);
      await page.screenshot({ path: `${OUT}/zenlink-${viewport}-${name}.png`, fullPage: true });
    }
  }

  check(errors.length === 0, "browser errors: " + errors.join(" | "));
  console.log("browser verification passed; screenshots in " + OUT);
} finally {
  await browser.close();
}
