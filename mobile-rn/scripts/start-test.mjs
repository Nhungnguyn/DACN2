// Launch against TEST without editing .env; fail if the requested LAN IP is stale.
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import { isIP } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function testExpoEnvironment(host, interfaces = networkInterfaces(), inherited = process.env) {
  if (typeof host !== "string" || isIP(host) !== 4) throw new Error("Cần IPv4 LAN của máy tính qua --host.");
  const octets = host.split(".").map(Number);
  const privateAddress = octets[0] === 10 || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168);
  const assigned = Object.values(interfaces).flatMap(items => items ?? [])
    .some(item => !item.internal && item.family === "IPv4" && item.address === host);
  if (!privateAddress || !assigned) throw new Error("IPv4 không thuộc mạng LAN hiện tại của máy. Kiểm tra ipconfig rồi chạy lại.");
  const api = `http://${host}:18000`;
  return { ...inherited, EXPO_PUBLIC_API_URL: api, EXPO_PUBLIC_WEB_API_URL: api,
    REACT_NATIVE_PACKAGER_HOSTNAME: host };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (!((args.length === 2 || args.length === 3) && args[0] === "--host" && (args.length === 2 || args[2] === "--check"))) {
      throw new Error("Dùng: npm run start:test -- --host <IPv4 LAN> [--check]");
    }
    const env = testExpoEnvironment(args[1]);
    console.log(`Expo TEST API: ${env.EXPO_PUBLIC_API_URL}`);
    console.log(`Expo Go LAN: exp://${args[1]}:8081`);
    if (!args.includes("--check")) {
      const root = fileURLToPath(new URL("../", import.meta.url));
      const child = spawn(process.execPath, [path.join(root, "node_modules/expo/bin/cli"), "start", "--lan", "--clear", "--port", "8081"],
        { cwd: root, env, stdio: "inherit", windowsHide: true });
      child.on("error", () => { console.error("Không khởi động được Metro TEST."); process.exitCode = 1; });
      child.on("exit", code => { process.exitCode = code ?? 1; });
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
