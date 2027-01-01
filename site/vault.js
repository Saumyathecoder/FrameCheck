import { validate } from "./core.js";
const utf = new TextEncoder();
function b64(data) {
  const a = new Uint8Array(data);
  let str = "";
  for (let i = 0; i < a.length; i += 8192)
    str += String.fromCharCode(...a.subarray(i, i + 8192));
  return btoa(str);
}
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export const storageKey = "framecheck.workspace.v1";
export async function createKey(password, salt = b64(random(16))) {
  const base = await crypto.subtle.importKey(
    "raw",
    utf.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: bytes(salt) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return { key, salt };
}
export async function seal(db, { key, salt }) {
  const iv = random(12);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    utf.encode(JSON.stringify(validate(db))),
  );
  return JSON.stringify({
    format: "framecheck-1",
    salt,
    iv: b64(iv),
    data: b64(encrypted),
  });
}
export async function openVault(raw, password) {
  try {
    const obj = JSON.parse(raw);
    if (
      obj.format !== "framecheck-1" ||
      bytes(obj.salt).length !== 16 ||
      bytes(obj.iv).length !== 12
    )
      throw Error();
    const keys = await createKey(password, obj.salt);
    const clear = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes(obj.iv) },
      keys.key,
      bytes(obj.data),
    );
    return { keys, db: validate(JSON.parse(new TextDecoder().decode(clear))) };
  } catch {
    throw Error("Incorrect password or invalid backup. Nothing was changed.");
  }
}
export async function commit(raw, previous, signal) {
  function write() {
    signal?.throwIfAborted();
    if (localStorage.getItem(storageKey) !== previous)
      throw Error("Workspace changed in another tab. Reload to continue.");
    try {
      localStorage.setItem(storageKey, raw);
    } catch {
      throw Error(
        "Could not save. Check browser storage or export a backup before continuing.",
      );
    }
  }
  return navigator.locks ? navigator.locks.request(storageKey, write) : write();
}
