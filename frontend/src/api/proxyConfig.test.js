import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const nginxConfig = readFileSync(new URL("../../nginx.conf", import.meta.url), "utf8");
const viteConfig = readFileSync(new URL("../../vite.config.js", import.meta.url), "utf8");
const composeConfig = readFileSync(new URL("../../../docker-compose.yml", import.meta.url), "utf8");

describe("container API proxy configuration", () => {
  it("re-resolves the backend service name instead of pinning a container IP", () => {
    expect(nginxConfig).toMatch(/resolver\s+127\.0\.0\.11\s+valid=10s\s+ipv6=off/);
    expect(nginxConfig.match(/proxy_pass http:\/\/\$backend_upstream;/g)).toHaveLength(2);
  });

  it("uses IPv4 loopback for the frontend container healthcheck", () => {
    expect(composeConfig).toContain('test: ["CMD", "wget", "-qO-", "http://127.0.0.1/"]');
  });

  it("proxies Vite development API requests to the configured backend target", () => {
    expect(viteConfig).toContain('process.env.VITE_API_PROXY_TARGET || "http://127.0.0.1:8000"');
    expect(viteConfig).toContain('"/api/v1": { target: backendProxyTarget');
    expect(viteConfig).toContain('"/health": { target: backendProxyTarget');
  });
});
