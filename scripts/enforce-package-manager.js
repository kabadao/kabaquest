#!/usr/bin/env node
// Enforce bun usage; block npm/pnpm/yarn
const ua = process.env.npm_config_user_agent || "";
const isBun = ua.toLowerCase().includes("bun/");

if (!isBun) {
  const detected = ua || "unknown";
  const message = [
    "\n\x1b[31mError:\x1b[0m This repository requires bun.",
    "Use: \x1b[36mbun install\x1b[0m (or bun add/remove/update)",
    `Detected package manager: ${detected}`,
  ].join("\n");
  console.error(message);
  process.exit(1);
}

