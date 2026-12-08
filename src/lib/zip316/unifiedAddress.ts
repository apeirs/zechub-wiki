/*
 * UNIFIED ADDRESS BUILDER
 * Parses Zcash addresses (unified u/zu/tu, Sapling zs, transparent t1/t3) and
 * re-encodes a chosen set of receivers as a new Unified Address (ZIP 316),
 * entirely in the browser. Typical use: drop the transparent receiver from a UA,
 * or combine a t-address and a Sapling address into one UA.
 * It checks structure only (encoding, checksums, F4Jumble padding, item order,
 * lengths, revision rules); it does not check that receiver bytes are valid
 * curve points.
 */
import { bech32, bech32m } from 'bech32';
import { sha256 } from '@noble/hashes/sha2.js';
import { f4jumble, f4jumbleInv } from './f4jumble';

export type Network = 'mainnet' | 'testnet';
export type Form = 'u' | 'zu' | 'tu';
export type SourceKind = 'unified' | 'sapling' | 'p2pkh' | 'p2sh';

export interface Item {
  typecode: number;
  data: Uint8Array;
}

export interface ParsedAddress {
  kind: SourceKind;
  network: Network;
  /** Only for unified addresses. */
  form?: Form;
  /** Receivers and metadata, ascending typecode order. */
  items: Item[];
}

export class AddressError extends Error {}

export const P2PKH = 0x00;
export const P2SH = 0x01;
export const SAPLING = 0x02;
export const ORCHARD = 0x03;
export const EXPIRY_HEIGHT = 0xe0;
export const EXPIRY_TIME = 0xe1;

const LENGTHS: Record<number, number> = { 0: 20, 1: 20, 2: 43, 3: 43, 0xe0: 4, 0xe1: 8 };

const UA_HRPS: Record<string, { form: Form; network: Network }> = {
  u: { form: 'u', network: 'mainnet' },
  utest: { form: 'u', network: 'testnet' },
  zu: { form: 'zu', network: 'mainnet' },
  zutest: { form: 'zu', network: 'testnet' },
  tu: { form: 'tu', network: 'mainnet' },
  tutest: { form: 'tu', network: 'testnet' },
};
const SAPLING_HRPS: Record<string, Network> = { zs: 'mainnet', ztestsapling: 'testnet' };
const T_PREFIXES: Record<string, { kind: 'p2pkh' | 'p2sh'; network: Network }> = {
  '1cb8': { kind: 'p2pkh', network: 'mainnet' },
  '1cbd': { kind: 'p2sh', network: 'mainnet' },
  '1d25': { kind: 'p2pkh', network: 'testnet' },
  '1cba': { kind: 'p2sh', network: 'testnet' },
};

export const isTransparent = (tc: number) => tc === P2PKH || tc === P2SH;
export const isShielded = (tc: number) => tc === SAPLING || tc === ORCHARD;
export const isMetadata = (tc: number) => tc >= 0xc0 && tc <= 0xfc;
const isExperimental = (tc: number) => tc >= 0xfffa && tc <= 0xffff;
const isMustUnderstand = (tc: number) => tc >= 0xe0 && tc <= 0xfc;

const enc = new TextEncoder();
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

// ---------- Base58Check (transparent addresses) ----------

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function base58Decode(s: string): Uint8Array {
  let n = BigInt(0);
  for (const c of s) {
    const v = B58.indexOf(c);
    if (v < 0) throw new AddressError(`Invalid character "${c}" in transparent address`);
    n = n * BigInt(58) + BigInt(v);
  }
  const bytes: number[] = [];
  while (n > BigInt(0)) {
    bytes.unshift(Number(n & BigInt(0xff)));
    n >>= BigInt(8);
  }
  for (const c of s) {
    if (c !== '1') break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

function parseTransparent(s: string): ParsedAddress {
  const raw = base58Decode(s);
  if (raw.length !== 26) throw new AddressError('Transparent address has the wrong length');
  const body = raw.subarray(0, 22);
  const check = sha256(sha256(body)).subarray(0, 4);
  if (hex(check) !== hex(raw.subarray(22))) throw new AddressError('Transparent address checksum is wrong (typo?)');
  const meta = T_PREFIXES[hex(body.subarray(0, 2))];
  if (!meta) throw new AddressError('Not a Zcash transparent address');
  const typecode = meta.kind === 'p2pkh' ? P2PKH : P2SH;
  return { kind: meta.kind, network: meta.network, items: [{ typecode, data: body.slice(2) }] };
}

// ---------- Unified addresses (ZIP 316) ----------

function hrpPadding(hrp: string) {
  const pad = new Uint8Array(16);
  pad.set(enc.encode(hrp));
  return pad;
}

function compactSize(n: number): number[] {
  if (n < 0xfd) return [n];
  if (n <= 0xffff) return [0xfd, n & 0xff, n >> 8];
  return [0xfe, n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
}

function readCompactSize(b: Uint8Array, pos: number): [number, number] {
  if (pos >= b.length) throw new AddressError('Truncated address data');
  const first = b[pos];
  if (first < 0xfd) return [first, pos + 1];
  const size = first === 0xfd ? 2 : first === 0xfe ? 4 : 8;
  if (pos + 1 + size > b.length) throw new AddressError('Truncated address data');
  let v = 0;
  for (let k = size - 1; k >= 0; k--) v = v * 256 + b[pos + 1 + k];
  const min = first === 0xfd ? 0xfd : first === 0xfe ? 0x10000 : 0x100000000;
  if (v < min) throw new AddressError('Non-canonical length encoding');
  return [v, pos + 1 + size];
}

/** Throws unless `items` may be encoded with `form` (ZIP 316 typecode table and requirements). */
export function checkItems(items: Item[], form: Form) {
  const data = items.filter((i) => !isMetadata(i.typecode));
  if (data.length === 0) throw new AddressError('A unified address needs at least one receiver');
  for (let k = 1; k < items.length; k++) {
    if (items[k].typecode === items[k - 1].typecode) throw new AddressError('The same receiver type appears twice');
    if (items[k].typecode < items[k - 1].typecode) throw new AddressError('Receivers are not in typecode order');
  }
  const has = (tc: number) => items.some((i) => i.typecode === tc);
  if (has(P2PKH) && has(P2SH)) throw new AddressError('A unified address cannot hold both a P2PKH and a P2SH receiver');
  for (const { typecode, data: d } of items) {
    const want = LENGTHS[typecode];
    if (want !== undefined && d.length !== want) {
      throw new AddressError(`Item 0x${typecode.toString(16)} has ${d.length} bytes, expected ${want}`);
    }
    const assigned = typecode <= ORCHARD || typecode === EXPIRY_HEIGHT || typecode === EXPIRY_TIME;
    if (isMustUnderstand(typecode) && !assigned) {
      throw new AddressError(`Unknown must-understand metadata 0x${typecode.toString(16)}: this address is not supported`);
    }
    if (form === 'u' && isMustUnderstand(typecode)) {
      throw new AddressError('Expiry metadata is only allowed in revision 2 (zu/tu) addresses');
    }
    if (form === 'zu' && isTransparent(typecode)) {
      throw new AddressError('A zu (shielded-only) address cannot contain a transparent receiver');
    }
  }
  if (form === 'u' && !data.some((i) => isShielded(i.typecode))) {
    throw new AddressError('A u1 address needs at least one shielded (Sapling or Orchard) receiver');
  }
}

function hrpFor(form: Form, network: Network) {
  return network === 'mainnet' ? form : `${form}test`;
}

function parseUnified(hrp: string, words: number[]): ParsedAddress {
  const { form, network } = UA_HRPS[hrp];
  let raw: Uint8Array;
  try {
    raw = f4jumbleInv(Uint8Array.from(bech32m.fromWords(words)));
  } catch {
    throw new AddressError('Unified address has an invalid length');
  }
  const body = raw.subarray(0, raw.length - 16);
  if (hex(raw.subarray(raw.length - 16)) !== hex(hrpPadding(hrp))) {
    throw new AddressError('Unified address padding does not match its prefix (corrupted or wrong network)');
  }
  const items: Item[] = [];
  let pos = 0;
  while (pos < body.length) {
    const [typecode, p1] = readCompactSize(body, pos);
    const [len, p2] = readCompactSize(body, p1);
    if (p2 + len > body.length) throw new AddressError('Truncated address data');
    items.push({ typecode, data: body.slice(p2, p2 + len) });
    pos = p2 + len;
  }
  checkItems(items, form);
  return { kind: 'unified', network, form, items };
}

/** Parse one Zcash address. Whitespace around it is ignored. */
export function parseAddress(input: string): ParsedAddress {
  const s = input.trim();
  if (!s) throw new AddressError('Empty address');
  if (/^(zc|zt)[1-9A-HJ-NP-Za-km-z]{90,}$/.test(s)) {
    throw new AddressError('Sprout addresses cannot be part of a unified address');
  }
  if (/^t[1-9A-HJ-NP-Za-km-z]{34}$/.test(s)) return parseTransparent(s);
  const sep = s.lastIndexOf('1');
  const hrp = s.slice(0, sep).toLowerCase();
  if (hrp === 'tex' || hrp === 'textest') {
    throw new AddressError('TEX addresses only accept transparent funds; a unified address cannot keep that rule');
  }
  if (hrp in SAPLING_HRPS) {
    let words: number[];
    try {
      words = bech32.decode(s, 1023).words;
    } catch {
      throw new AddressError('Sapling address checksum is wrong (typo?)');
    }
    const data = Uint8Array.from(bech32.fromWords(words));
    if (data.length !== 43) throw new AddressError('Sapling address has the wrong length');
    return { kind: 'sapling', network: SAPLING_HRPS[hrp], items: [{ typecode: SAPLING, data }] };
  }
  if (hrp in UA_HRPS) {
    let words: number[];
    try {
      const d = bech32m.decode(s, 4096);
      if (d.prefix !== hrp) throw new Error();
      words = d.words;
    } catch {
      throw new AddressError('Unified address checksum is wrong (typo?)');
    }
    return parseUnified(hrp, words);
  }
  throw new AddressError('Not a recognised Zcash address');
}

/** Encode items as a Unified Address of the given form. Items are sorted; rules are enforced. */
export function encodeUnified(items: Item[], network: Network, form: Form): string {
  const sorted = [...items].sort((a, b) => a.typecode - b.typecode);
  checkItems(sorted, form);
  // Producers may only emit assigned or experimental typecodes (ZIP 316 typecode table).
  const unassigned = sorted.find(
    (i) => !(i.typecode <= ORCHARD || i.typecode === EXPIRY_HEIGHT || i.typecode === EXPIRY_TIME || isExperimental(i.typecode)),
  );
  if (unassigned) throw new AddressError(`Cannot produce an address with unassigned item 0x${unassigned.typecode.toString(16)}`);
  const hrp = hrpFor(form, network);
  const bytes: number[] = [];
  for (const { typecode, data } of sorted) bytes.push(...compactSize(typecode), ...compactSize(data.length), ...data);
  bytes.push(...hrpPadding(hrp));
  if (bytes.length < 48) throw new AddressError('Too short to encode as a unified address: add a shielded receiver');
  return bech32m.encode(hrp, bech32m.toWords(f4jumble(Uint8Array.from(bytes))), 4096);
}

export interface Collected {
  network: Network;
  items: Item[];
  sources: ParsedAddress[];
}

/**
 * Parse every address in `text` (one per line, or separated by spaces/commas) and
 * gather their items. Identical items are merged; two different items of the same
 * type, or addresses from different networks, are an error.
 */
export function collectItems(text: string): Collected {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  if (parts.length === 0) throw new AddressError('Empty input');
  const sources = parts.map((p, k) => {
    try {
      return parseAddress(p);
    } catch (e) {
      if (parts.length === 1 || !(e instanceof AddressError)) throw e;
      throw new AddressError(`Address ${k + 1}: ${e.message}`);
    }
  });
  const network = sources[0].network;
  if (sources.some((s) => s.network !== network)) throw new AddressError('Mixed mainnet and testnet addresses');
  const byType = new Map<number, Item>();
  for (const { items } of sources) {
    for (const item of items) {
      const prev = byType.get(item.typecode);
      if (prev && hex(prev.data) !== hex(item.data)) {
        throw new AddressError(`Two different receivers of type ${itemName(item.typecode)}: keep only one of them`);
      }
      byType.set(item.typecode, item);
    }
  }
  const items = [...byType.values()].sort((a, b) => a.typecode - b.typecode);
  if (items.some((i) => i.typecode === P2PKH) && items.some((i) => i.typecode === P2SH)) {
    throw new AddressError('Cannot combine a P2PKH (t1) and a P2SH (t3) receiver in one unified address');
  }
  return { network, items, sources };
}

export function itemName(tc: number) {
  const names: Record<number, string> = {
    [P2PKH]: 'Transparent (P2PKH)',
    [P2SH]: 'Transparent (P2SH)',
    [SAPLING]: 'Sapling',
    [ORCHARD]: 'Orchard',
    [EXPIRY_HEIGHT]: 'Expiry height',
    [EXPIRY_TIME]: 'Expiry time',
  };
  return names[tc] ?? (isExperimental(tc) ? `Experimental 0x${tc.toString(16)}` : `Unknown 0x${tc.toString(16)}`);
}

/** Little-endian value of an expiry metadata item (height or Unix time). */
export function metadataValue(item: Item): number {
  let v = 0;
  for (let k = item.data.length - 1; k >= 0; k--) v = v * 256 + item.data[k];
  return v;
}

export interface BuildResult {
  /** Revision 0 u1 address, or why it cannot be built. */
  r0: { address: string } | { error: string };
  /** Revision 2 zu1 (no transparent) or tu1 address, or why it cannot be built. */
  r2: { address: string; form: Form } | { error: string };
}

/** Build both encodings from a selection of items. */
export function build(items: Item[], network: Network): BuildResult {
  const attempt = (form: Form): { address: string } | { error: string } => {
    try {
      return { address: encodeUnified(items, network, form) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  };
  const r2Form: Form = items.some((i) => isTransparent(i.typecode)) ? 'tu' : 'zu';
  const r2 = attempt(r2Form);
  return { r0: attempt('u'), r2: 'address' in r2 ? { address: r2.address, form: r2Form } : r2 };
}
