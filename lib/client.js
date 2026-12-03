/**
 * dsh-connect-tabbit —— 设置页「Tabbit」区块。
 *
 * 只读展示来自宿主路由 /plugins/dsh-connect-tabbit/*：
 *   账号 / 会员等级 / 额度用量 / 周期、模型数量（对话·任务）、Cookie 新鲜度、桥状态。
 * 动作只有两个：刷新登录态（重新读 Tabbit 浏览器 Cookie）、启动桥。
 * 任何失败都降级成一行提示，绝不让设置页整体崩掉。
 */
window.__ModuleLoader__.load({
  id: "dsh-connect-tabbit",
  factory: (require) => {
    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useState } = React;

    const SECTION_ID = "dsh-connect-tabbit";
    const STATUS_PATH = "/plugins/dsh-connect-tabbit/status";
    const REFRESH_PATH = "/plugins/dsh-connect-tabbit/refresh";
    const START_PATH = "/plugins/dsh-connect-tabbit/start";
    const LOGIN_PATH = "/plugins/dsh-connect-tabbit/login";
    const ACCOUNT_PATH = "/plugins/dsh-connect-tabbit/account";
    const SMS_PATH = "/plugins/dsh-connect-tabbit/login/sms";

    const card = {
      border: "1px solid rgba(128,128,128,.25)",
      borderRadius: 10,
      padding: "12px 14px",
      marginBottom: 10,
    };
    const row = { display: "flex", justifyContent: "space-between", gap: 12, padding: "3px 0", fontSize: 13 };
    const dim = { opacity: 0.65 };
    const btn = {
      border: "1px solid rgba(128,128,128,.35)",
      background: "transparent",
      color: "inherit",
      borderRadius: 8,
      padding: "5px 12px",
      fontSize: 13,
      cursor: "pointer",
    };
    const input = {
      background: "transparent",
      color: "inherit",
      border: "1px solid rgba(128,128,128,.35)",
      borderRadius: 8,
      padding: "5px 10px",
      fontSize: 13,
      width: 130,
    };
    const badge = (ok) => ({
      display: "inline-block",
      width: 8,
      height: 8,
      borderRadius: 4,
      marginRight: 6,
      background: ok ? "#2bb673" : "#e05252",
    });

    function Line({ label, value, hint }) {
      return h(
        "div",
        { style: row },
        h("span", { style: dim }, label),
        h("span", { style: { textAlign: "right" } }, value, hint ? h("span", { style: dim }, ` ${hint}`) : null)
      );
    }

    function TabbitPanel() {
      const [state, setState] = useState({ loading: true, data: null, error: null });
      const [busy, setBusy] = useState("");
      const [phone, setPhone] = useState("");
      const [code, setCode] = useState("");
      const [smsMsg, setSmsMsg] = useState("");

      const load = useCallback(async () => {
        try {
          const r = await fetch(STATUS_PATH, { headers: { Accept: "application/json" } });
          const j = await r.json();
          setState({ loading: false, data: j, error: j?.ok === false ? j.error || "桥不可用" : null });
        } catch (error) {
          setState({ loading: false, data: null, error: String(error?.message || error) });
        }
      }, []);

      useEffect(() => {
        load();
      }, [load]);

      const act = async (path) => {
        setBusy(path);
        try {
          await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
          await load();
        } catch (error) {
          setState((s) => ({ ...s, error: String(error?.message || error) }));
        } finally {
          setBusy("");
        }
      };

      const actAccount = async (action, id, label) => {
        setBusy(action + (id || ""));
        try {
          const r = await fetch(ACCOUNT_PATH, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action, id, label }),
          });
          const j = await r.json();
          if (j && j.ok === false) setState((s) => ({ ...s, error: j.error || "操作失败" }));
          await load();
        } catch (error) {
          setState((s) => ({ ...s, error: String(error?.message || error) }));
        } finally {
          setBusy("");
        }
      };

      const sms = async (action) => {
        setBusy("sms-" + action);
        setSmsMsg("");
        try {
          const r = await fetch(SMS_PATH, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action, phone, code }),
          });
          const j = await r.json();
          if (j && j.ok) {
            setSmsMsg(action === "send" ? "验证码已发送（看手机短信）" : "登录成功，已存进账号池");
            if (action === "verify") {
              setCode("");
              await load();
            }
          } else {
            setSmsMsg((j && (j.error || (j.captcha ? "上游要图形验证码，只能去浏览器登录" : "失败"))) || "失败");
          }
        } catch (error) {
          setSmsMsg(String(error?.message || error));
        } finally {
          setBusy("");
        }
      };

      const data = state.data || {};
      const account = data.account || {};
      const models = data.models || {};
      const pool = data.accounts || { accounts: [] };
      const poolList = Array.isArray(pool.accounts) ? pool.accounts : [];
      const alive = data.bridge ? data.bridge.alive !== false : false;
      const usage = account.usagePercentage ? String(account.usagePercentage) : "—";
      const resetHours = account.resetHours ? Number(account.resetHours).toFixed(1) : null;

      return h(
        "div",
        { style: { padding: "4px 2px 20px" } },
        h(
          "div",
          { style: { marginBottom: 12 } },
          h("div", { style: { fontSize: 16, fontWeight: 600 } }, "Tabbit 浏览器"),
          h(
            "div",
            { style: { ...dim, fontSize: 12, marginTop: 4 } },
            "沿用 Tabbit 浏览器里的登录账号，不需要在 DSH 里再登录一次；模型分「对话」「任务」两组。"
          )
        ),

        state.loading
          ? h("div", { style: { ...dim, fontSize: 13 } }, "读取中…")
          : h(
              "div",
              null,
              state.error
                ? h("div", { style: { color: "#e05252", fontSize: 13, marginBottom: 10 } }, state.error)
                : null,

              h(
                "div",
                { style: card },
                h("div", { style: { fontWeight: 600, marginBottom: 6 } }, "账号与额度"),
                h(Line, { label: "登录账号", value: account.userId ? `${String(account.userId).slice(0, 8)}…` : "未读到" }),
                h(Line, { label: "会员等级", value: account.plan || "—" }),
                h(Line, {
                  label: "本周期用量",
                  value: usage,
                  hint: account.cycleStart ? `(${account.cycleStart} ~ ${account.cycleEnd || "?"})` : "",
                }),
                h(Line, { label: "距重置", value: resetHours ? `${resetHours} 小时` : "—" }),
                h(
                  "div",
                  { style: { ...dim, fontSize: 12, marginTop: 8 } },
                  "额度是 Tabbit 账号的周额度；用量高时上游可能降级到 GLM-5.4。"
                )
              ),

              h(
                "div",
                { style: card },
                h("div", { style: { fontWeight: 600, marginBottom: 6 } }, "账号池"),
                poolList.length === 0
                  ? h("div", { style: { ...dim, fontSize: 13 } }, "还没有保存的账号")
                  : poolList.map((a) =>
                      h(
                        "div",
                        { key: a.id, style: { ...row, alignItems: "center" } },
                        h(
                          "span",
                          { style: { flex: 1 } },
                          a.label || String(a.userId || "").slice(0, 8),
                          a.active ? h("span", { style: { color: "#2bb673", marginLeft: 6 } }, "当前") : null,
                          a.exhausted ? h("span", { style: { color: "#e05252", marginLeft: 6 } }, "已用尽") : null
                        ),
                        h("span", { style: { ...dim, minWidth: 64, textAlign: "right" } }, a.usage ? String(a.usage) : "—"),
                        h(
                          "span",
                          { style: { display: "flex", gap: 6 } },
                          a.active
                            ? null
                            : h(
                                "button",
                                { style: btn, onClick: () => actAccount("use", a.id), disabled: busy !== "" },
                                busy === "use" + a.id ? "切换中…" : "切换"
                              ),
                          h(
                            "button",
                            { style: btn, onClick: () => actAccount("remove", a.id), disabled: busy !== "" },
                            busy === "remove" + a.id ? "删除中…" : "删除"
                          )
                        )
                      )
                    ),
                h(
                  "div",
                  { style: { marginTop: 10, paddingTop: 10, borderTop: "1px dashed rgba(128,128,128,.3)" } },
                  h(
                    "div",
                    { style: { ...dim, fontSize: 12, marginBottom: 6 } },
                    "手机号 + 短信验证码登录（不用打开浏览器；Tabbit 没有扫码登录）"
                  ),
                  h(
                    "div",
                    { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" } },
                    h("input", {
                      value: phone,
                      onChange: (e) => setPhone(e.target.value),
                      placeholder: "手机号",
                      style: input,
                    }),
                    h(
                      "button",
                      { style: btn, onClick: () => sms("send"), disabled: busy !== "" },
                      busy === "sms-send" ? "发送中…" : "发送验证码"
                    ),
                    h("input", {
                      value: code,
                      onChange: (e) => setCode(e.target.value),
                      placeholder: "6 位验证码",
                      style: input,
                    }),
                    h(
                      "button",
                      { style: btn, onClick: () => sms("verify"), disabled: busy !== "" },
                      busy === "sms-verify" ? "登录中…" : "登录并保存"
                    )
                  ),
                  smsMsg ? h("div", { style: { ...dim, fontSize: 12, marginTop: 6 } }, smsMsg) : null
                ),

                h(
                  "div",
                  { style: { display: "flex", gap: 8, marginTop: 10 } },
                  h(
                    "button",
                    { style: btn, onClick: () => actAccount("save"), disabled: busy !== "" },
                    busy.startsWith("save") ? "保存中…" : "保存当前登录账号"
                  ),
                  h("button", { style: btn, onClick: () => load(), disabled: busy !== "" }, "刷新")
                ),
                h(
                  "div",
                  { style: { ...dim, fontSize: 12, marginTop: 8 } },
                  "换号顺序：点「登录 / 换号」扫码登录新账号 → 点这里「保存当前登录账号」；同一账号重复保存只覆盖不新增。当前账号额度打满时，桥会自动切到池里还有额度的账号。"
                )
              ),

              h(
                "div",
                { style: card },
                h("div", { style: { fontWeight: 600, marginBottom: 6 } }, "模型"),
                h(Line, { label: "对话模式", value: `${models.chat ?? 0} 个` }),
                h(Line, { label: "任务模式", value: `${models.task ?? 0} 个` }),
                h(Line, { label: "会员专用（用不了会报错）", value: `${models.premium ?? 0} 个` }),
                h(
                  "div",
                  { style: { ...dim, fontSize: 12, marginTop: 6 } },
                  "模型名后的 ×0.6 是上游计费倍率，带（会员）的需要会员账号才能调。"
                )
              ),

              h(
                "div",
                { style: card },
                h(
                  "div",
                  { style: { fontWeight: 600, marginBottom: 6 } },
                  h("span", { style: badge(alive) }),
                  alive ? "桥运行中" : "桥未运行"
                ),
                h(Line, { label: "地址", value: data.bridge?.url || "http://127.0.0.1:8788" }),
                h(Line, {
                  label: "登录态缓存",
                  value: typeof data.cookieAgeMinutes === "number" ? `${data.cookieAgeMinutes} 分钟前读取` : "未知",
                }),
                h(
                  "div",
                  { style: { display: "flex", gap: 8, marginTop: 10 } },
                  h(
                    "button",
                    { style: btn, onClick: () => load(), disabled: busy !== "" },
                    busy === STATUS_PATH ? "刷新中…" : "刷新状态"
                  ),
                  h(
                    "button",
                    { style: btn, onClick: () => act(LOGIN_PATH), disabled: busy !== "" },
                    busy === LOGIN_PATH ? "打开中…" : "在浏览器里登录"
                  ),
                  h(
                    "button",
                    { style: btn, onClick: () => act(REFRESH_PATH), disabled: busy !== "" },
                    busy === REFRESH_PATH ? "读取中…" : "重读登录态"
                  ),
                  h(
                    "button",
                    { style: btn, onClick: () => act(START_PATH), disabled: busy !== "" },
                    busy === START_PATH ? "启动中…" : "启动桥"
                  )
                ),
                h(
                  "div",
                  { style: { ...dim, fontSize: 12, marginTop: 8 } },
                  "换账号：点「登录 / 换号」会在 Tabbit 浏览器打开登录页（可扫码），登录完点「重读登录态」。"
                )
              )
            )
      );
    }

    function apply(ctx) {
      try {
        ctx.slots.inject("settings.section", () =>
          ctx.slots.register(
            {
              name: "settings.section",
              id: SECTION_ID,
              order: 37,
              label: () => "Tabbit",
              inject: () => ({ surface: "settings" }),
            },
            TabbitPanel
          )
        );
      } catch (error) {
        console.error("[dsh-connect-tabbit] settings section failed:", error);
      }
    }

    return { name: "dsh-connect-tabbit-client", inject: ["slots"], apply };
  },
});
