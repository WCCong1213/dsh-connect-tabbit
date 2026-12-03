/**
 * dsh-connect-tabbit —— Tabbit 浏览器模型接入的管理宿主。
 *
 * 职责很小：把本地桥（http://127.0.0.1:8788）的状态、账号额度、模型清单
 * 包装成设置页可读的只读路由，并提供「刷新登录态 / 启动桥」两个动作。
 * 模型注册不在这里：由 llm-pi-ai 的 tabbit / tabbit-task 两个路由承担。
 */
import { spawn } from "node:child_process";
import path from "node:path";

export const name = "dsh-connect-tabbit";
export const inject = ["webServer"];

const BRIDGE = process.env.TABBIT_BRIDGE_URL || "http://127.0.0.1:8788";
const PREFIX = "/plugins/dsh-connect-tabbit";
const ROOT = process.env.USERPROFILE || process.env.HOME || "";
const VBS = path.join("D:\\AI\\deepseek harnees 插件\\tabbit-bridge", "start-bridge.vbs");

function json(res, status, payload) {
  if (res.writableEnded || res.destroyed) return;
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function readJson(req, limit = 64 * 1024) {
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

function loopback(req) {
  const remote = req?.socket?.remoteAddress ?? "";
  return remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
}

async function bridge(pathname, init, timeoutMs = 15000) {
  const r = await fetch(`${BRIDGE}${pathname}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  const text = await r.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 500) };
  }
  return { status: r.status, body };
}

async function statusPayload() {
  try {
    const [status, health] = await Promise.all([bridge("/status?force=1"), bridge("/health")]);
    return {
      ok: true,
      bridge: { url: BRIDGE, alive: health.status === 200, health: health.body },
      ...status.body,
    };
  } catch (error) {
    return { ok: false, bridge: { url: BRIDGE, alive: false }, error: error?.message || String(error) };
  }
}

function startBridge() {
  try {
    const child = spawn(process.env.SystemRoot ? `${process.env.SystemRoot}\\System32\\wscript.exe` : "wscript.exe", [VBS], {
      windowsHide: true,
      detached: true,
      stdio: "ignore",
    });
    child.unref();
    return { started: true };
  } catch (error) {
    return { started: false, error: error?.message || String(error) };
  }
}

function register(webServer, disposers) {
  const route = (entry) => {
    const dispose = webServer.register(entry);
    disposers.push(dispose);
  };

  route({
    kind: "exact",
    path: `${PREFIX}/status`,
    handler: async (req, res) => {
      if (req.method !== "GET") return json(res, 405, { error: "method not allowed" });
      if (!loopback(req)) return json(res, 403, { error: "loopback only" });
      try {
        return json(res, 200, await statusPayload());
      } catch (error) {
        return json(res, 500, { error: error?.message || String(error) });
      }
    },
  });

  route({
    kind: "exact",
    path: `${PREFIX}/refresh`,
    handler: async (req, res) => {
      if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (!loopback(req)) return json(res, 403, { error: "loopback only" });
      try {
        const refreshed = await bridge("/refresh", { method: "POST" });
        return json(res, 200, { ok: refreshed.status === 200, detail: refreshed.body, status: await statusPayload() });
      } catch (error) {
        return json(res, 500, { ok: false, error: error?.message || String(error) });
      }
    },
  });

  route({
    kind: "exact",
    path: `${PREFIX}/start`,
    handler: async (req, res) => {
      if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (!loopback(req)) return json(res, 403, { error: "loopback only" });
      const started = startBridge();
      await new Promise((r) => setTimeout(r, 2500));
      return json(res, 200, { ...started, status: await statusPayload() });
    },
  });

  route({
    kind: "exact",
    path: `${PREFIX}/login/sms`,
    handler: async (req, res) => {
      if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (!loopback(req)) return json(res, 403, { error: "loopback only" });
      const body = await readJson(req);
      const step = body.action === "verify" ? "verify" : "send";
      try {
        const r = await bridge(
          `/login/sms/${step}`,
          { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
          60000
        );
        return json(res, r.status, r.body);
      } catch (error) {
        return json(res, 500, { ok: false, error: error?.message || String(error) });
      }
    },
  });

  route({
    kind: "exact",
    path: `${PREFIX}/accounts`,
    handler: async (req, res) => {
      if (req.method !== "GET") return json(res, 405, { error: "method not allowed" });
      if (!loopback(req)) return json(res, 403, { error: "loopback only" });
      try {
        const r = await bridge("/accounts");
        return json(res, r.status, r.body);
      } catch (error) {
        return json(res, 500, { ok: false, error: error?.message || String(error) });
      }
    },
  });

  route({
    kind: "exact",
    path: `${PREFIX}/account`,
    handler: async (req, res) => {
      if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (!loopback(req)) return json(res, 403, { error: "loopback only" });
      const body = await readJson(req);
      const action = body.action || "save";
      const target =
        action === "save" ? "/account/save" : action === "use" ? "/account/use" : action === "remove" ? "/account/remove" : null;
      if (!target) return json(res, 400, { ok: false, error: "unknown action" });
      try {
        // save 要等 tabbit-cli 读 Cookie，给足 100 秒
        const r = await bridge(target, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, 100000);
        return json(res, r.status, r.body);
      } catch (error) {
        return json(res, 500, { ok: false, error: error?.message || String(error) });
      }
    },
  });

  route({
    kind: "exact",
    path: `${PREFIX}/login`,
    handler: async (req, res) => {
      if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (!loopback(req)) return json(res, 403, { error: "loopback only" });
      try {
        // 在 Tabbit 浏览器里打开登录页：用户扫码 / 换号后点「重读登录态」
        const opened = await bridge("/login/open", { method: "POST" }, 65000);
        return json(res, opened.status, opened.body);
      } catch (error) {
        return json(res, 500, { ok: false, error: error?.message || String(error) });
      }
    },
  });

  route({
    kind: "exact",
    path: `${PREFIX}/models`,
    handler: async (req, res) => {
      if (req.method !== "GET") return json(res, 405, { error: "method not allowed" });
      if (!loopback(req)) return json(res, 403, { error: "loopback only" });
      try {
        const r = await bridge("/v1/models");
        return json(res, r.status, r.body);
      } catch (error) {
        return json(res, 500, { error: error?.message || String(error) });
      }
    },
  });
}

export function apply(ctx) {
  const disposers = [];
  const mount = (webCtx) => {
    const webServer = webCtx?.webServer ?? webCtx?.get?.("webServer");
    if (!webServer || typeof webServer.register !== "function") return () => {};
    register(webServer, disposers);
    return () => {
      for (const dispose of disposers.splice(0)) {
        try {
          dispose?.();
        } catch {}
      }
    };
  };

  if (typeof ctx.inject === "function") {
    ctx.inject(["webServer"], (webCtx) => {
      if (typeof webCtx.effect === "function") {
        webCtx.effect(() => mount(webCtx), "dsh-connect-tabbit: plugin routes");
      } else {
        mount(webCtx);
      }
    });
  } else {
    mount(ctx);
  }
}
