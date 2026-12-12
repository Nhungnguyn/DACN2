import assert from "node:assert/strict";
import { test } from "node:test";
import { testExpoEnvironment } from "../scripts/start-test.mjs";

const interfaces = { WiFi: [{ address: "192.168.1.5", family: "IPv4", internal: false }],
  Loopback: [{ address: "127.0.0.1", family: "IPv4", internal: true }] };

test("TEST launcher overrides stale native/Web API and QR host without editing inherited configuration", () => {
  const inherited = { EXPO_PUBLIC_API_URL: "http://192.168.1.17:8000", EXPO_PUBLIC_WEB_API_URL: "http://localhost:8000", OTHER_SETTING: "unchanged" };
  const env = testExpoEnvironment("192.168.1.5", interfaces, inherited);
  assert.equal(env.EXPO_PUBLIC_API_URL, "http://192.168.1.5:18000");
  assert.equal(env.EXPO_PUBLIC_WEB_API_URL, env.EXPO_PUBLIC_API_URL);
  assert.equal(env.REACT_NATIVE_PACKAGER_HOSTNAME, "192.168.1.5");
  assert.equal(env.OTHER_SETTING, "unchanged");
  assert.equal(inherited.EXPO_PUBLIC_API_URL, "http://192.168.1.17:8000");
});

test("TEST launcher rejects old IPs, loopback, URLs, public hosts and missing host before starting Metro", () => {
  for (const host of ["192.168.1.4", "127.0.0.1", "localhost", "http://192.168.1.5:18000", "8.8.8.8", "192.168.1.5;whoami", undefined]) {
    assert.throws(() => testExpoEnvironment(host, interfaces, {}));
  }
});
