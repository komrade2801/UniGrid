#!/usr/bin/env node

/**
 * Скрипт для сборки shared пакета
 * Работает кроссплатформенно (Windows/Linux/Mac)
 */

import { spawn } from "child_process";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Путь к shared пакету относительно этого скрипта
const sharedPath = resolve(__dirname, "../../../packages/shared");

console.log(`🔨 Сборка shared пакета...`);
console.log(`📁 Путь: ${sharedPath}`);

// Запускаем сборку через npm
const buildProcess = spawn("npm", ["run", "build"], {
  cwd: sharedPath,
  stdio: "inherit",
  shell: process.platform === "win32",
});

buildProcess.on("close", (code) => {
  if (code === 0) {
    console.log("✅ Shared пакет успешно собран");
    process.exit(0);
  } else {
    console.error(`❌ Ошибка сборки shared пакета (код: ${code})`);
    process.exit(code || 1);
  }
});

buildProcess.on("error", (error) => {
  console.error("❌ Ошибка запуска сборки:", error);
  process.exit(1);
});
