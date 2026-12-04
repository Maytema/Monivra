// The PIN of the screen lock (port of js/platform/pin.js): only a salted PBKDF2-HMAC-SHA256 hash is
// kept, and on the phone it is kept in the system keystore (expo-secure-store), never in the ledger.
// This is a screen lock, not encryption of the data.
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));

// SHA-256 of bytes.
export function sha256(bytes: Uint8Array): Uint8Array {
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const length = bytes.length;
  const padded = new Uint8Array(((length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, length * 8, false);
  view.setUint32(padded.length - 8, Math.floor((length * 8) / 2 ** 32), false);
  const w = new Uint32Array(64);
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as unknown as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 =
        (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [hh, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
    }
    h[0] = h[0]! + a;
    h[1] = h[1]! + b;
    h[2] = h[2]! + c;
    h[3] = h[3]! + d;
    h[4] = h[4]! + e;
    h[5] = h[5]! + f;
    h[6] = h[6]! + g;
    h[7] = h[7]! + hh;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  h.forEach((x, i) => outView.setUint32(i * 4, x, false));
  return out;
}

function hmac(key: Uint8Array, message: Uint8Array): Uint8Array {
  const block = new Uint8Array(64);
  block.set(key.length > 64 ? sha256(key) : key);
  const inner = new Uint8Array(64 + message.length);
  const outer = new Uint8Array(96);
  for (let i = 0; i < 64; i++) {
    inner[i] = block[i]! ^ 0x36;
    outer[i] = block[i]! ^ 0x5c;
  }
  inner.set(message, 64);
  outer.set(sha256(inner), 64);
  return sha256(outer);
}

// PBKDF2-HMAC-SHA256 with one block of output (32 bytes).
export function pbkdf2(password: Uint8Array, salt: Uint8Array, iterations: number): Uint8Array {
  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  first[first.length - 1] = 1;
  let u = hmac(password, first);
  const result = Uint8Array.from(u);
  for (let i = 1; i < iterations; i++) {
    u = hmac(password, u);
    for (let j = 0; j < 32; j++) result[j] = result[j]! ^ u[j]!;
  }
  return result;
}


export interface PinRecord {
  v: 3;
  length: number;
  salt: string;
  hash: string;
  iterations: number;
}

const hex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (x) => parseInt(x, 16));
const utf8 = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

// Fewer rounds than the first application: the verifier lives in the keystore, and JavaScript on the
// phone is slower than in the browser. The record says how many, so it can grow later.
export const PIN_ITERATIONS = 4000;

export const PIN_LENGTH = 4;
export const isValidPin = (pin: string): boolean => /^\d{4}$/.test(pin);

// How the hash of a PIN is derived: 32 bytes of PBKDF2-HMAC-SHA256. The phone passes the system's
// implementation (platform/lock.ts), which takes milliseconds; the one above is the reference and the
// fallback, and takes seconds on the phone's engine.
export type DerivePin = (pin: string, salt: Uint8Array, iterations: number) => Uint8Array;
export const derivePinInJs: DerivePin = (pin, salt, iterations) => pbkdf2(utf8(pin), salt, iterations);
export const hexOf = hex;
export const bytesOfHex = unhex;

export function makePin(pin: string, salt: Uint8Array, iterations = PIN_ITERATIONS, derive: DerivePin = derivePinInJs): PinRecord {
  return { v: 3, length: pin.length, salt: hex(salt), hash: hex(derive(pin, salt, iterations)), iterations };
}

export function pinMatches(record: PinRecord | null, typed: string, derive: DerivePin = derivePinInJs): boolean {
  if (!record) return false;
  const hash = derive(typed, unhex(record.salt), record.iterations);
  const wanted = unhex(record.hash);
  let difference = 0;
  for (let i = 0; i < 32; i++) difference |= (hash[i] ?? 0) ^ (wanted[i] ?? 0);
  return difference === 0;
}

// Waiting after wrong PINs: five in a row make the keys wait 30 s, doubling up to 8 minutes.
export function lockoutSeconds(failures: number): number {
  if (failures < 5) return 0;
  return Math.min(480, 30 * 2 ** (failures - 5));
}
