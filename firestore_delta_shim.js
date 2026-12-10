// firestore_delta_shim.js (v4, build 20261130aj)
// Finance pages (finance.html) import Firestore through this shim.
// READS: passed through to the real Firestore SDK unchanged - no cache, no delay.
// WRITES: after a successful write, a heartbeat delta is fired to
// settings/globalUpdate so edits made from finance pages appear on every other
// device instantly, exactly like a main-page write.
// v4: one heartbeat write per operation. lastDeltas is appended with
// arrayUnion (not replaced), so back-to-back operations from any page can't
// clobber each other's entries; receivers process lastDeltas + lastDelta,
// de-duplicated by id, and trim the list gently via a transaction (old entries
// first, never fresh ones). Inline delta data is capped at 2KB - larger patches
// become targeted single-doc reloads - and addDoc sends an id-only collection
// signal, so the heartbeat doc stays far under Firestore's 1MB limit.
// Batches and transactions broadcast
// per-doc patches (not reload_col), so other devices patch their caches in
// place instead of refetching whole collections; reload_col is only used for
// update payloads with dotted field-path keys, which receivers cannot merge.
// Broadcasts are fire-and-forget and are never awaited by the caller.

import * as realFirestore from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js?real=1";
export * from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js?real=1";

const HB_COL = "settings";
const HB_DOC = "globalUpdate";

function colOfRef(ref) {
    try {
        const p = (ref && ref.path) || "";
        return p.split("/").filter(Boolean)[0] || "";
    } catch (e) { return ""; }
}

function docIdOfRef(ref) {
    try {
        const parts = ((ref && ref.path) || "").split("/").filter(Boolean);
        return parts.length % 2 === 0 ? (parts[parts.length - 1] || "") : "";
    } catch (e) { return ""; }
}

function dbOf(ref) {
    try { if (ref && ref.firestore) return ref.firestore; } catch (e) {}
    return null;
}

// Same sanitizer as index.html's firewall module (keep in sync).
function sanitizeForCache(obj) {
    if (obj === undefined) return null;
    if (!obj || typeof obj !== "object") return obj;
    if (typeof obj.toDate === "function" && typeof obj.seconds === "number") {
        return { seconds: obj.seconds, nanoseconds: obj.nanoseconds || 0 };
    }
    if (obj._methodName) {
        if (obj._methodName === "serverTimestamp") return { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 };
        return undefined;
    }
    if (Array.isArray(obj)) return obj.map(sanitizeForCache);
    const out = {};
    for (const k of Object.keys(obj)) {
        const val = sanitizeForCache(obj[k]);
        if (val !== undefined) out[k] = val;
    }
    return out;
}

function hasDottedKey(data) {
    try { return !!data && typeof data === "object" && Object.keys(data).some(k => k.indexOf(".") !== -1); } catch (e) { return false; }
}

// entries: [{ col, docId, op, data }] in application order.
// One heartbeat write per operation; lastDelta kept (last entry) so receivers
// running the previous index.html build keep working exactly as before.
function broadcastDeltas(dbInst, entries) {
    try {
        if (!dbInst || !entries || !entries.length) return;
        const now = Date.now();
        const deltas = [];
        const reloadSeen = new Set();
        entries.forEach((e) => {
            if (!e || !e.col || e.col === "agent_activity") return;
            if (e.op === "reload_col") {
                if (reloadSeen.has(e.col)) return;
                reloadSeen.add(e.col);
            }
            if (e.op === "reload_doc") {
                const dk = e.col + "/" + e.docId;
                if (reloadSeen.has(dk)) return;
                reloadSeen.add(dk);
            }
            const cleanData = e.data ? sanitizeForCache(e.data) : null;
            let op = e.op;
            let outData = cleanData;
            // inline data is capped so the heartbeat doc stays far under Firestore's
            // 1MB limit; a large patch becomes a targeted single-doc reload instead.
            if (op === "patch" && cleanData && JSON.stringify(cleanData).length > 2048) {
                op = e.docId ? "reload_doc" : "reload_col";
                outData = null;
            }
            deltas.push({
                id: now + "_" + Math.random().toString(36).slice(2, 9),
                ts: now,
                col: e.col,
                docId: String(e.docId || ""),
                op: op,
                data: outData
            });
        });
        if (!deltas.length) return;
        const hbRef = realFirestore.doc(dbInst, HB_COL, HB_DOC);
        // lastDelta: replaced every write (fresh single-delta path for old receivers).
        // lastDeltas: atomically APPENDED via arrayUnion, so two quick operations can
        // never overwrite each other's entries; receivers trim the list when it grows.
        const payload = { lastDelta: deltas[deltas.length - 1], lastDeltas: realFirestore.arrayUnion(...deltas) };
        realFirestore.updateDoc(hbRef, payload).catch(() =>
            realFirestore.setDoc(hbRef, payload, { mergeFields: ["lastDelta", "lastDeltas"] }).catch(() => {})
        );
    } catch (e) {}
}

function patchOrReload(colName, docId, data) {
    // dotted field-path keys (e.g. "commissionLines.x") cannot be shallow-merged
    // by receivers, so that doc's collection is reloaded instead.
    if (hasDottedKey(data)) return { col: colName, docId: "", op: "reload_col", data: null };
    return { col: colName, docId: docId, op: "patch", data: data };
}

export async function addDoc(colRef, data, ...rest) {
    const docRef = await realFirestore.addDoc(colRef, data, ...rest);
    // a brand-new doc is in no receiver cache, so a patch would be a no-op;
    // send only the collection signal (id kept for debugging, no payload data,
    // so large new docs never bloat the heartbeat doc).
    if (docRef && docRef.id) broadcastDeltas(dbOf(colRef), [{ col: colOfRef(colRef), docId: docRef.id, op: "reload_col", data: null }]);
    return docRef;
}

export async function setDoc(ref, data, ...rest) {
    const res = await realFirestore.setDoc(ref, data, ...rest);
    broadcastDeltas(dbOf(ref), [patchOrReload(colOfRef(ref), docIdOfRef(ref), data)]);
    return res;
}

export async function updateDoc(ref, data, ...rest) {
    const res = await realFirestore.updateDoc(ref, data, ...rest);
    broadcastDeltas(dbOf(ref), [patchOrReload(colOfRef(ref), docIdOfRef(ref), data)]);
    return res;
}

export async function deleteDoc(ref, ...rest) {
    const res = await realFirestore.deleteDoc(ref, ...rest);
    broadcastDeltas(dbOf(ref), [{ col: colOfRef(ref), docId: docIdOfRef(ref), op: "delete", data: null }]);
    return res;
}

export function writeBatch(dbInst) {
    const rawBatch = realFirestore.writeBatch(dbInst);
    const entries = [];
    return {
        set(ref, data, opts) { entries.push(patchOrReload(colOfRef(ref), docIdOfRef(ref), data)); rawBatch.set(ref, data, opts); return this; },
        update(ref, data) { entries.push(patchOrReload(colOfRef(ref), docIdOfRef(ref), data)); rawBatch.update(ref, data); return this; },
        delete(ref) { entries.push({ col: colOfRef(ref), docId: docIdOfRef(ref), op: "delete", data: null }); rawBatch.delete(ref); return this; },
        async commit() {
            const res = await rawBatch.commit();
            broadcastDeltas(dbInst, entries);
            return res;
        }
    };
}

export function runTransaction(dbInst, updateFunction, options) {
    const entries = [];
    return realFirestore.runTransaction(dbInst, (tx) => {
        entries.length = 0; // a retried attempt must not keep rolled-back writes
        const proxy = {
            get(ref) { return tx.get(ref); },
            set(ref, data, opts) { entries.push(patchOrReload(colOfRef(ref), docIdOfRef(ref), data)); tx.set(ref, data, opts); return proxy; },
            update(ref, data) { entries.push(patchOrReload(colOfRef(ref), docIdOfRef(ref), data)); tx.update(ref, data); return proxy; },
            delete(ref) { entries.push({ col: colOfRef(ref), docId: docIdOfRef(ref), op: "delete", data: null }); tx.delete(ref); return proxy; }
        };
        return updateFunction(proxy);
    }, options).then((res) => {
        broadcastDeltas(dbInst, entries);
        return res;
    });
}
