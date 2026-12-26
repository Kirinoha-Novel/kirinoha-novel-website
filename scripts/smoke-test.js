// Serves the production build with `vite preview`, opens every page in headless
// Chrome and checks that React rendered it. The server answers 200 with the same
// index.html for every URL, so the status code alone would not reveal a broken page.
// Run `npm run build` first.
import { spawn, execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const PORT = 4173;
const ORIGIN = `http://localhost:${PORT}`;
const START_TIMEOUT_MS = 60_000;
const PAGE_TIMEOUT_MS = 60_000;
// `text` must exist only in the rendered page, not in index.html
const ROUTES = [
  { path: "/", text: 'id="archive"' },
  { path: "/ct1", text: "Comic Tsukuba" },
  { path: "/comitsuku2025", text: "Comic Tsukuba" },
  { path: "/c107", text: "COMIC MARKET" },
  { path: "/smoke-test-not-found", text: "お探しのページが" },
];
const CHROME_NAMES = ["google-chrome", "google-chrome-stable", "chromium"];

const run = promisify(execFile);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const findChrome = async () => {
  for (const name of [process.env.CHROME_PATH, ...CHROME_NAMES]) {
    if (!name) continue;
    try {
      await run(name, ["--version"]);
      return name;
    } catch {
      // try the next one
    }
  }
  throw new Error("Chrome was not found. Set CHROME_PATH to its executable");
};

const waitForServer = async (server) => {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error("The preview server exited early");
    }
    try {
      await fetch(ORIGIN);
      return;
    } catch {
      await sleep(500);
    }
  }
  throw new Error("The preview server did not start in time");
};

const checkRoute = async (chrome, profile, { path, text }) => {
  const { stdout: html } = await run(
    chrome,
    [
      "--headless=new",
      "--no-sandbox", // Ubuntu runners block the sandbox
      "--disable-gpu",
      `--user-data-dir=${profile}`,
      "--virtual-time-budget=5000",
      "--dump-dom",
      `${ORIGIN}${path}`,
    ],
    { timeout: PAGE_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 },
  );
  const ok = html.includes(text);
  console.log(`${ok ? "OK  " : "FAIL"} ${path} (expected ${text})`);
  return ok;
};

const chrome = await findChrome();
const profile = await mkdtemp(join(tmpdir(), "smoke-test-"));
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "preview",
    "--port",
    `${PORT}`,
    "--strictPort",
  ],
  { stdio: "inherit" },
);

let passed = true;
try {
  await waitForServer(server);
  // one at a time: Chrome locks its profile
  for (const route of ROUTES) {
    passed = (await checkRoute(chrome, profile, route)) && passed;
  }
} catch (error) {
  console.error(error);
  passed = false;
} finally {
  server.kill();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}

process.exit(passed ? 0 : 1);
