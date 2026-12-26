// Serves the production build with `vite preview` and checks in a browser that
// React rendered every page. The server answers 200 with the same index.html for
// every URL, so the status code alone would not reveal a broken page.
// Run `npm run build` first; needs agent-browser on the PATH (`nix develop`).
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

// not 4173, the default of `vite preview`: another project may be using it
const PORT = 8798;
const ORIGIN = `http://localhost:${PORT}`;
const START_TIMEOUT_MS = 60_000;
// agent-browser stops waiting for a response after about 30 seconds, and older
// versions then send the command again: stay below that
const BROWSER_TIMEOUT_MS = 20_000;
// `text` must exist only in the rendered page, not in index.html
const ROUTES = [
  { path: "/", text: "Archive" },
  { path: "/ct1", text: "Comic Tsukuba" },
  { path: "/comitsuku2025", text: "Comic Tsukuba" },
  { path: "/c107", text: "COMIC MARKET" },
  { path: "/smoke-test-not-found", text: "お探しのページが" },
];

const isServing = () =>
  fetch(ORIGIN).then(
    () => true,
    () => false,
  );

// an older server left on the port would be tested in place of this build
if (await isServing()) throw new Error(`Port ${PORT} is already in use`);

const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "preview",
    "--port",
    `${PORT}`,
    "--strictPort",
  ],
  { stdio: ["ignore", "inherit", "inherit"] },
);

const waitForServer = async () => {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error("The server exited early");
    if (await isServing()) return;
    await sleep(500);
  }
  throw new Error("The server did not start in time");
};

const browser = (...args) => {
  const { error, status } = spawnSync("agent-browser", args, {
    env: {
      ...process.env,
      AGENT_BROWSER_SESSION: "kirinoha-novel-smoke-test",
      AGENT_BROWSER_DEFAULT_TIMEOUT: `${BROWSER_TIMEOUT_MS}`,
    },
    stdio: ["ignore", "inherit", "inherit"],
  });
  if (error) throw error;
  return status === 0;
};

const checkRoute = ({ path, text }) => {
  const rendered = `document.querySelector("#root")?.textContent.includes(${JSON.stringify(text)})`;
  const ok =
    browser("open", `${ORIGIN}${path}`) && browser("wait", "--fn", rendered);
  if (!ok) browser("errors");
  console.log(`${ok ? "OK  " : "FAIL"} ${path} (expected ${text})`);
  return ok;
};

let passed = false;
try {
  await waitForServer();
  try {
    passed = ROUTES.map(checkRoute).every(Boolean);
  } finally {
    browser("close");
  }
} catch (error) {
  console.error(error);
} finally {
  server.kill();
}

process.exit(passed ? 0 : 1);
