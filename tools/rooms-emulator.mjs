// Run against the local Realtime Database emulator on 127.0.0.1:19192.
// Installs the checked-in rules only in the disposable demo namespace below.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";

const ns = "demo-arcade";
const base = "http://127.0.0.1:19192";
const rules = await readFile(new URL("../database.rules.json", import.meta.url), "utf8");
const loaded = await fetch(base + "/.settings/rules.json?ns=" + ns, {
    method: "PUT", redirect: "error", headers: { Authorization: "Bearer owner" }, body: rules
});
assert.equal(loaded.status, 200, await loaded.text());

// Emulator identities only. No production configuration or sign-in.
function identity(uid) {
    const now = Math.floor(Date.now() / 1000);
    const payload = { sub: uid, user_id: uid, iat: now, exp: now + 3600, aud: ns,
        iss: "https://securetoken.google.com/" + ns, firebase: { sign_in_provider: "anonymous" } };
    return [{ alg: "none", typ: "JWT" }, payload].map(v => Buffer.from(JSON.stringify(v)).toString("base64url")).join(".") + ".";
}
const room = "rooms/" + randomBytes(3).toString("hex").toUpperCase();
let passed = 0;
async function check(allowed, uid, method, path, body) {
    const url = base + "/" + path + ".json?ns=" + ns + (uid ? "&auth=" + identity(uid) : "");
    const res = await fetch(url, { method, redirect: "error", body: JSON.stringify(body) });
    const value = await res.json();
    assert.equal(res.status, allowed ? 200 : 401, (uid || "signed out") + " " + method + " " + path + " returned " + res.status);
    passed++;
    return value;
}
const seat = uid => ({ uid, name: uid, ready: false });
const allow = (uid, method, key = "", value) => check(true, uid, method, room + key, value);
const deny = (uid, method, key = "", value) => check(false, uid, method, room + key, value);
const initial = { createdAt: Date.now(), host: 1, status: "waiting", gameType: "feud", player1: seat("A") };
assert.equal(await allow("A", "GET"), null);
await deny(null, "PUT", "", initial);
await deny("B", "PUT", "", initial);
await deny("A", "PUT", "", { ...initial, player2: seat("B") });
await deny("B", "PUT", "/player2", seat("B"));
await allow("A", "PUT", "", initial);
await check(false, "A", "GET", "rooms");
await deny(null, "GET");
await deny("B", "GET");
await deny("B", "GET", "/player1");
await deny("B", "GET", "/player1/uid");
await deny("B", "GET", "/feud");
await deny("B", "PUT", "/player2", seat("C"));
await deny("B", "PUT", "/player2", { ...seat("B"), wins: 100 });
await deny("B", "PUT", "/player9", seat("B"));
await deny("B", "PATCH", "", { player2: seat("B"), player3: seat("B") });
await deny("B", "PATCH", "", { player2: seat("B"), gameType: "uno" });
await deny("B", "PUT", "/feud", { phase: "buzz" });
await deny("B", "DELETE");
assert.equal(await allow("B", "GET", "/player2"), null);
await allow("B", "PUT", "/player2", seat("B"));
await allow("B", "GET");
await deny("B", "PUT", "/player3", seat("B"));
await deny("B", "PUT", "/player2/uid", "C");
await deny("B", "DELETE", "/player2/uid");
await deny("B", "PUT", "/player1/name", "B");
await deny("B", "DELETE", "/player1");
await deny("B", "DELETE");
await deny("B", "PUT", "/host", 2);
await deny("B", "PUT", "/gameType", "sketch");
await deny("B", "PUT", "/presence/p1", false);
await deny("B", "PUT", "/pk/p1", { x: "fake" });
await deny("A", "PUT", "/private/A", { secret: "pick" });
await deny("B", "PUT", "/feud/phase", "play");
await allow("B", "PUT", "/cvi/test/p2/1", { move: 1 });
await deny("B", "PUT", "/cvi/test/p1/1", { move: 1 });
await deny("B", "PUT", "/cve/test/p1", { e: "hi" });
await allow("A", "DELETE", "/cvi/test");
await allow("B", "PUT", "/presence/p2", true);
await allow("B", "PATCH", "/player2", { name: "Bravo", lr: true });
await allow("A", "PATCH", "", { status: "playing", feud: { phase: "buzz" } });
await allow("B", "PUT", "/feud/phase", "face");
await deny("B", "PUT", "/draft/phase", "done");
await deny("C", "GET", "/feud");
await allow("B", "PUT", "/player2/left", true);
await deny("B", "GET");
await deny("B", "PUT", "/feud/phase", "over");
await allow("B", "DELETE", "/player2/left");
await allow("B", "GET");
await allow("A", "PATCH", "", { player2: null, "presence/p2": null, status: "waiting" });
await deny("B", "GET");
await deny("B", "PUT", "/presence/p2", false);
for (let n = 2; n <= 8; n++) {
    await allow("u" + n, "PUT", "/player" + n, seat("u" + n));
    await allow("u" + n, "GET");
}
await deny("extra", "GET");
await deny("extra", "PUT", "/player8", seat("extra"));
await allow("A", "PATCH", "", { gameType: "classic", status: "playing", "gw/seats": [1, 2] });
await deny("u3", "PUT", "/guess", { player: 3 });
await deny("u2", "PUT", "/revealed/player2", { id: "c1" });
await allow("u2", "PUT", "/guess", { player: 2 });
await allow("u2", "PATCH", "", { "player1/wins": 1, winner: 1, status: "finished" });
await allow("u2", "PUT", "/revealed/player2", { id: "c1" });
await deny("u2", "PUT", "/revealed/player1", { id: "c1" });
await allow("A", "PUT", "/presence/p1", false);
await allow("u2", "PUT", "/host", 2);
await deny("A", "DELETE");
await allow("u2", "PATCH", "", { host: 3, player2: null });
await deny("u2", "GET");
await allow("u3", "DELETE");
await deny("A", "PUT", "/presence/p1", false);
assert.equal(await allow("A", "GET"), null);
console.log(passed + " Firebase room rules checks passed");
