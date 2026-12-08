/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bech32m } from 'bech32';
import { f4jumble, f4jumbleInv } from '../f4jumble';
import {
  AddressError,
  build,
  collectItems,
  encodeUnified,
  parseAddress,
  type Item,
} from '../unifiedAddress';

// Official vectors: github.com/zcash/zcash-test-vectors/tree/master/test-vectors/json
function vectors(name: string) {
  const [, header, ...rows] = JSON.parse(readFileSync(join(__dirname, 'vectors', `${name}.json`), 'utf8'));
  const cols: string[] = header[0].split(', ');
  return rows.map((r: unknown[]) => Object.fromEntries(cols.map((c, k) => [c, r[k]]))) as Record<string, any>[];
}
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const unhex = (h: string) => Uint8Array.from(Buffer.from(h, 'hex'));
const le = (v: number, n: number) => {
  const b = new Uint8Array(n);
  for (let k = 0; k < n; k++) b[k] = Math.floor(v / 256 ** k) % 256;
  return b;
};
const flat = (items: Item[]) => items.map((i) => [i.typecode, hex(i.data)]);

function vectorItems(v: Record<string, any>): Item[] {
  const items: Item[] = [];
  if (v.p2pkh_bytes) items.push({ typecode: 0, data: unhex(v.p2pkh_bytes) });
  if (v.p2sh_bytes) items.push({ typecode: 1, data: unhex(v.p2sh_bytes) });
  if (v.sapling_raw_addr) items.push({ typecode: 2, data: unhex(v.sapling_raw_addr) });
  if (v.orchard_raw_addr) items.push({ typecode: 3, data: unhex(v.orchard_raw_addr) });
  if (v.expiry_height != null) items.push({ typecode: 0xe0, data: le(v.expiry_height, 4) });
  if (v.expiry_time != null) items.push({ typecode: 0xe1, data: le(v.expiry_time, 8) });
  if (v.unknown_typecode != null) items.push({ typecode: v.unknown_typecode, data: unhex(v.unknown_bytes) });
  return items.sort((a, b) => a.typecode - b.typecode);
}

/** Encode raw items with no rule checks, to build deliberately invalid addresses. */
function rawUnified(hrp: string, body: number[], padHrp = hrp) {
  const pad = new Uint8Array(16);
  pad.set(new TextEncoder().encode(padHrp));
  return bech32m.encode(hrp, bech32m.toWords(f4jumble(Uint8Array.from([...body, ...pad]))), 4096);
}
const item = (tc: number, len: number, fill = 7) => [tc, len, ...new Array(len).fill(fill)];

describe('F4Jumble (f4jumble.json)', () => {
  it.each(vectors('f4jumble').map((v, i) => [i, v]))('vector %i both directions', (_i, v: any) => {
    expect(hex(f4jumble(unhex(v.normal)))).toBe(v.jumbled);
    expect(hex(f4jumbleInv(unhex(v.jumbled)))).toBe(v.normal);
  });
});

describe('Revision 0 unified addresses (unified_address.json)', () => {
  const tv = vectors('unified_address');
  it('has 60 vectors', () => expect(tv.length).toBe(60));
  it.each(tv.map((v, i) => [i, v]))('vector %i decodes and re-encodes byte-exact', (_i, v: any) => {
    const want = vectorItems(v);
    const parsed = parseAddress(v.unified_addr);
    expect(parsed).toMatchObject({ kind: 'unified', form: 'u', network: 'mainnet' });
    expect(flat(parsed.items)).toEqual(flat(want));
    expect(encodeUnified(want, 'mainnet', 'u')).toBe(v.unified_addr);
  });
});

describe('Revision 2 unified addresses (unified_address_r2.json)', () => {
  const tv = vectors('unified_address_r2');
  it('has 60 vectors', () => expect(tv.length).toBe(60));
  it.each(tv.map((v, i) => [i, v]))('vector %i decodes and re-encodes byte-exact', (_i, v: any) => {
    const want = vectorItems(v);
    const form = v.unified_addr.startsWith('zu1') ? 'zu' : 'tu';
    const parsed = parseAddress(v.unified_addr);
    expect(parsed).toMatchObject({ kind: 'unified', form, network: 'mainnet' });
    expect(flat(parsed.items)).toEqual(flat(want));
    expect(encodeUnified(want, 'mainnet', form)).toBe(v.unified_addr);
  });

  it('stripping the transparent receiver from an official u1 gives the official zu1 for the same keys', () => {
    // Same seed, account and diversifier index => identical receivers in both vector sets.
    const r0 = vectors('unified_address');
    let matched = 0;
    for (const v of tv.filter((x) => x.unified_addr.startsWith('zu1'))) {
      const src = r0.find(
        (x) => x.sapling_raw_addr === v.sapling_raw_addr && x.orchard_raw_addr === v.orchard_raw_addr && (x.p2pkh_bytes || x.p2sh_bytes),
      );
      if (!src) continue;
      const { items, network } = collectItems(src.unified_addr);
      const shielded = items.filter((i) => i.typecode === 2 || i.typecode === 3);
      const meta = vectorItems(v).filter((i) => i.typecode >= 0xe0);
      expect(build([...shielded, ...meta], network).r2).toEqual({ address: v.unified_addr, form: 'zu' });
      matched++;
    }
    expect(matched).toBe(3);
  });
});

describe('Transparent addresses (zip_0320.json)', () => {
  it.each(vectors('zip_0320').map((v, i) => [i, v]))('vector %i t_addr gives the P2PKH bytes, TEX is refused', (_i, v: any) => {
    const p = parseAddress(v.t_addr);
    expect(p).toMatchObject({ kind: 'p2pkh', network: 'mainnet' });
    expect(flat(p.items)).toEqual([[0, v.p2pkh_bytes]]);
    expect(() => parseAddress(v.tex_addr)).toThrow(/TEX/);
  });
});

describe('librustzcash zcash_address encoding strings (all-zero receivers)', () => {
  const lr = JSON.parse(readFileSync(join(__dirname, 'vectors', 'librustzcash_address_encoding.json'), 'utf8'));
  const zeros = (n: number) => '00'.repeat(n);
  it.each(lr.sapling as [string, string][])('sapling %s', (s: string, net: string) => {
    expect(parseAddress(s)).toMatchObject({ kind: 'sapling', network: net });
    expect(flat(parseAddress(s).items)).toEqual([[2, zeros(43)]]);
  });
  it.each(lr.p2pkh as [string, string][])('p2pkh %s', (s: string, net: string) => {
    expect(parseAddress(s)).toMatchObject({ kind: 'p2pkh', network: net });
    expect(flat(parseAddress(s).items)).toEqual([[0, zeros(20)]]);
  });
  it.each(lr.p2sh as [string, string][])('p2sh %s', (s: string, net: string) => {
    expect(parseAddress(s)).toMatchObject({ kind: 'p2sh', network: net });
    expect(flat(parseAddress(s).items)).toEqual([[1, zeros(20)]]);
  });
  it.each(lr.unified_sapling_only as [string, string][])('unified %s, and built from the zs address', (s: string, net: string) => {
    expect(flat(parseAddress(s).items)).toEqual([[2, zeros(43)]]);
    const zs = lr.sapling.find((x: string[]) => x[1] === net)[0];
    const c = collectItems(zs);
    expect(build(c.items, c.network).r0).toEqual({ address: s });
  });
});

describe('combining addresses', () => {
  const v = vectors('unified_address').find((x) => x.p2pkh_bytes && x.sapling_raw_addr && x.orchard_raw_addr && x.unknown_typecode == null)!;
  const tAddr = vectors('zip_0320')[0];

  it('combining a t1 and a zs1 gives a UA with both receivers', () => {
    const lr = JSON.parse(readFileSync(join(__dirname, 'vectors', 'librustzcash_address_encoding.json'), 'utf8'));
    const c = collectItems(`${tAddr.t_addr}\n${lr.sapling[0][0]}`);
    const out = build(c.items, c.network);
    expect('address' in out.r0).toBe(true);
    const back = parseAddress((out.r0 as { address: string }).address);
    expect(flat(back.items)).toEqual([[0, tAddr.p2pkh_bytes], [2, '00'.repeat(43)]]);
    expect(out.r2).toMatchObject({ form: 'tu' });
  });

  it('identical receivers from two inputs are merged', () => {
    const c = collectItems(`${v.unified_addr}, ${v.unified_addr}`);
    expect(flat(c.items)).toEqual(flat(vectorItems(v)));
  });

  it('two different Sapling receivers are refused', () => {
    const lr = JSON.parse(readFileSync(join(__dirname, 'vectors', 'librustzcash_address_encoding.json'), 'utf8'));
    expect(() => collectItems(`${v.unified_addr} ${lr.sapling[0][0]}`)).toThrow(/Two different receivers/);
  });

  it('mixed networks are refused', () => {
    const lr = JSON.parse(readFileSync(join(__dirname, 'vectors', 'librustzcash_address_encoding.json'), 'utf8'));
    expect(() => collectItems(`${lr.p2pkh[0][0]} ${lr.sapling[1][0]}`)).toThrow(/Mixed mainnet and testnet/);
  });

  it('a t1 plus a t3 is refused', () => {
    const lr = JSON.parse(readFileSync(join(__dirname, 'vectors', 'librustzcash_address_encoding.json'), 'utf8'));
    expect(() => collectItems(`${lr.p2pkh[0][0]} ${lr.p2sh[0][0]}`)).toThrow(/P2PKH .* P2SH/);
  });

  it('transparent-only selection: no u1, and too short for F4Jumble as tu1', () => {
    const out = build([{ typecode: 0, data: unhex(tAddr.p2pkh_bytes) }], 'mainnet');
    expect(out.r0).toEqual({ error: expect.stringMatching(/at least one shielded/) });
    expect(out.r2).toEqual({ error: expect.stringMatching(/add a shielded receiver/) });
  });

  it('expiry metadata blocks u1 but is kept in zu1', () => {
    const r2 = vectors('unified_address_r2').find((x) => x.expiry_height != null && x.unified_addr.startsWith('zu1'))!;
    const c = collectItems(r2.unified_addr);
    const out = build(c.items, c.network);
    expect(out.r0).toEqual({ error: expect.stringMatching(/Expiry metadata/) });
    expect(out.r2).toEqual({ address: r2.unified_addr, form: 'zu' });
  });

  it('empty selection is refused', () => {
    expect(build([], 'mainnet').r0).toEqual({ error: expect.stringMatching(/at least one receiver/) });
  });
});

describe('rejections', () => {
  const good = vectors('unified_address')[0].unified_addr as string;
  const bad = (s: string, re: RegExp) => expect(() => parseAddress(s)).toThrow(re);

  it('one-character typo in a UA', () => bad(good.slice(0, 20) + (good[20] === 'q' ? 'p' : 'q') + good.slice(21), /checksum/));
  it('typo in a t-address', () => bad('t1Hsc1LR8yKnbbe3twRp88p6vFfC5t7DLbt', /checksum/));
  it('typo in a Sapling address', () =>
    bad('zs1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqpq6d8h', /checksum/));
  it('Sprout address', () => bad('zc' + 'a'.repeat(93), /Sprout/));
  it('garbage', () => bad('hello world', /Not a recognised/));
  it('padding for another HRP', () => bad(rawUnified('u', item(2, 43), 'utest'), /padding/));
  it('items out of order', () => bad(rawUnified('u', [...item(3, 43), ...item(2, 43)]), /order/));
  it('duplicate typecode', () => bad(rawUnified('u', [...item(2, 43), ...item(2, 43, 8)]), /twice/));
  it('P2PKH and P2SH together', () => bad(rawUnified('u', [...item(0, 20), ...item(1, 20), ...item(2, 43)]), /both a P2PKH/));
  it('wrong Sapling length', () => bad(rawUnified('u', item(2, 42)), /expected 43/));
  it('rev 0 with transparent only', () => bad(rawUnified('u', [...item(0, 20), ...item(0x50, 20)]), /shielded/));
  it('rev 0 with expiry metadata', () => bad(rawUnified('u', [...item(2, 43), ...item(0xe0, 4)]), /revision 2/));
  it('zu with a transparent receiver', () => bad(rawUnified('zu', [...item(0, 20), ...item(2, 43)]), /cannot contain a transparent/));
  it('unknown must-understand metadata', () => bad(rawUnified('zu', [...item(2, 43), ...item(0xe2, 4)]), /must-understand/));
  it('metadata only', () => bad(rawUnified('tu', [...item(0xc5, 30), ...item(0xe0, 4), ...item(0xe1, 8)]), /at least one receiver/));
  it('truncated item', () => bad(rawUnified('u', [2, 43, ...new Array(40).fill(1)]), /Truncated/));
  it('unknown typecodes are kept on parse but not produced', () => {
    const s = rawUnified('u', [...item(2, 43), ...item(0x50, 5)]);
    const p = parseAddress(s);
    expect(p.items.map((i) => i.typecode)).toEqual([2, 0x50]);
    expect(() => encodeUnified(p.items, 'mainnet', 'u')).toThrow(/unassigned/);
  });
  it('errors are AddressError', () => expect(() => parseAddress('t1abc')).toThrow(AddressError));
});
