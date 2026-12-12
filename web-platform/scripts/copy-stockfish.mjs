// Chép engine Stockfish (bản WASM nhẹ, một luồng) từ node_modules vào public/stockfish/
// để trình duyệt tải được. Chạy tự động sau `npm install` (xem "postinstall" trong package.json).
// Bản "single" không cần SharedArrayBuffer nên không phải cấu hình header COOP/COEP.
//
// File được đổi tên cố định thành stockfish.js / stockfish.wasm: engine tự tìm file .wasm
// cùng tên với file .js của nó, và code trong lib/engine/browser.ts trỏ tới đúng tên này.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageDir = path.join(root, "node_modules", "stockfish");
const binDir = path.join(packageDir, "bin");
const outDir = path.join(root, "public", "stockfish");

if (!existsSync(binDir)) {
  console.warn("[copy-stockfish] Chưa thấy node_modules/stockfish. Chạy `npm install` trước.");
  process.exit(0);
}

const script = readdirSync(binDir).find((name) => /^stockfish-.*-lite-single\.js$/.test(name));
if (!script) {
  console.error("[copy-stockfish] Không tìm thấy file *-lite-single.js trong gói stockfish.");
  process.exit(1);
}
const wasm = script.replace(/\.js$/, ".wasm");
if (!existsSync(path.join(binDir, wasm))) {
  console.error(`[copy-stockfish] Thiếu file ${wasm} trong gói stockfish.`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
copyFileSync(path.join(binDir, script), path.join(outDir, "stockfish.js"));
copyFileSync(path.join(binDir, wasm), path.join(outDir, "stockfish.wasm"));
// Stockfish là GPLv3: giữ kèm giấy phép bên cạnh file phát hành.
for (const license of ["Copying.txt", "COPYING.txt", "LICENSE", "LICENSE.txt"]) {
  const file = path.join(packageDir, license);
  if (existsSync(file)) {
    copyFileSync(file, path.join(outDir, "LICENSE.txt"));
    break;
  }
}
console.log(`[copy-stockfish] Đã chép ${script} -> public/stockfish/stockfish.js`);
