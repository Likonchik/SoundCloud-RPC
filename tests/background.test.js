const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");

const source = ["i18n", "background"].map(name =>
  fs.readFileSync(`extension/${name}.js`, "utf8")).join("\n");

function setup(stored = {}) {
  const events = {};
  const hook = key => ({ addListener: fn => events[key] = fn });
  const sent = [];
  const port = { disconnect: () => events.disconnected = true, onMessage: hook("response"), onDisconnect: hook("close"), postMessage: m => sent.push(m) };
  const browser = {
    runtime: { onMessage: hook("receive"), connectNative: () => port },
    tabs: { onUpdated: hook("updated"), onRemoved: hook("removed") },
    i18n: { getUILanguage: () => "ru-RU" },
    storage: { local: { get: async defaults => ({ ...defaults, ...stored }), set: async () => {} } },
  };
  const ctx = vm.createContext({
    browser,
    setTimeout: fn => events.timer = fn,
    clearTimeout: () => delete events.timer,
  });
  vm.runInContext(source, ctx);
  const send = (type, payload) => events.receive({ type, payload }, { tab: { id: 1 } });
  return { ctx, events, sent, send, status: () => send("POPUP_GET_STATUS") };
}

test("fresh installs and legacy empty IDs use the built-in ID, custom IDs survive", async () => {
  for (const clientId of [undefined, "", "123456789012345678"]) {
    const { status, sent } = setup({ clientId });
    const data = await status();
    assert.equal(data.settings.clientId, clientId || "1579880361859612772");
    assert.equal(sent[0].client_id, data.settings.clientId);
  }
});

test("host response alone does not mean Discord is connected", async () => {
  const { status, events } = setup();
  await status();
  events.response({ ok: true, connected: false });
  assert.equal((await status()).rpcStatus.status, "offline");
  events.response({ ok: true, connected: true });
  assert.equal((await status()).rpcStatus.status, "connected");
});

test("all five dictionaries are complete, with browser and fallback selection", () => {
  const { ctx } = setup();
  const run = script => vm.runInContext(script, ctx);
  assert.equal(run("Object.keys(languages).length"), 5);
  assert.ok(run("Object.values(strings).every(row => row.length === 5 && row.every(Boolean))"));
  assert.equal(run('languageCode("auto")'), "ru");
  assert.equal(run('languageCode("zz")'), "en");
  for (const [, key] of fs.readFileSync("extension/popup.html","utf8").matchAll(/data-t="(\w+)"/g)) {
    assert.ok(run(`strings.${key}`));
  }
});

test("track changes, translated buttons, pause, disable and reset", async () => {
  const { send, sent, status } = setup();
  const track = { active: true, isPlaying: true, title: "Test", artist: "Example", trackUrl: "https://soundcloud.com/a/b" };
  await send("SC_STATE_UPDATE", track);
  assert.equal(sent.at(-1).activity.buttons[0].label, "Слушать на SoundCloud");
  const update = patch => send("POPUP_UPDATE_SETTINGS", patch);
  await update({ language: "es", showOnPause: false });
  assert.equal(sent.at(-1).activity.buttons[0].label, "Escuchar en SoundCloud");
  await send("SC_STATE_UPDATE", { ...track, isPlaying: false });
  assert.equal(sent.at(-1).action, "clear_activity");
  await send("SC_STATE_UPDATE", track);
  await update({ enabled: false });
  assert.equal(sent.at(-1).action, "clear_activity");
  await update({clientId: ""});
  assert.equal((await status()).settings.clientId, "1579880361859612772");
});

test("no host at startup or idle, active playback keeps it alive", async () => {
  const { sent, events, status, send } = setup();
  await send("SC_STATE_UPDATE", { active: false });
  assert.equal(sent.length, 0);
  await status();
  assert.equal(sent[0].action, "ping");
  events.timer();
  assert.equal(events.disconnected, true);
  await send("SC_STATE_UPDATE", { active: true, isPlaying: true, title: "Song" });
  assert.equal(events.timer, undefined);
  events.removed(1);
  assert.equal(sent.at(-1).action, "clear_activity");
  assert.equal(typeof events.timer, "function");
});
