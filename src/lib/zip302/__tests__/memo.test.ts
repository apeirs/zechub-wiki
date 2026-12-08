/** @jest-environment node */
// Vectors and sources:
// - librustzcash zcash_protocol memo.rs tests (memo_from_str, future_memo, arbitrary_memo):
//   https://github.com/zcash/librustzcash/blob/81e923077c4e9965f1c487da49dceac7a7fc7c00/components/zcash_protocol/src/memo.rs
//   The two 512-byte arrays are in vectors/librustzcash-memo.json, extracted from that file by script.
// - librustzcash zip321 lib.rs tests (test_zip321_memos, spec examples, memo=aGk):
//   https://github.com/zcash/librustzcash/blob/81e923077c4e9965f1c487da49dceac7a7fc7c00/components/zip321/src/lib.rs
// - ZIP 302 (first-byte classes): https://github.com/zcash/zips/blob/c300071147f5dc64598b1881aa92722e6cb89164/zips/zip-0302.rst
// - ZIP 321 (memo parameter, examples): https://github.com/zcash/zips/blob/c300071147f5dc64598b1881aa92722e6cb89164/zips/zip-0321.rst
import { readFileSync } from "fs";
import { join } from "path";
import {
  inspect, encodeText, classify, parseInput, toMemoBytes, utf8Error, fromBase64, toBase64, fromHex, toHex, MEMO_LEN, MemoError,
} from '../memo';

const lrz = JSON.parse(readFileSync(join(__dirname, "vectors", "librustzcash-memo.json"), "utf8"));

const memoOf = (first: number, rest = 0) => { const m = new Uint8Array(MEMO_LEN).fill(rest); m[0] = first; return m; };
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as MemoError).code; } return null; };

const LONG_PREFIX =
  'thiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiis ' +
  'iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiis ' +
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa ' +
  'veeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeryyyyyyyyyyyyyyyyyyyyyyyyyy ' +
  'looooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooong ' +
  'meeeeeeeeeeeeeeeeeeemooooooooooooooooooooooooooooooooooooooooooooooooooooooooooo ';

// ---------- librustzcash memo.rs ----------

it('memo.rs memo_from_str: "" encodes to 0xF6 + 511 zeros (byte-exact)', () => {
  const e = encodeText('');
  expect(e.hex).toBe(lrz.empty_string);
  expect(e.kind).toBe('empty');
  expect(inspect(e.hex!).kind).toBe('empty');
});

it('memo.rs memo_from_str: "just short enough" 512-byte text (byte-exact)', () => {
  const text = LONG_PREFIX + "but it's just short enough";
  const e = encodeText(text);
  expect(e.byteLength).toBe(512);
  expect(e.remaining).toBe(0);
  expect(e.hex).toBe(lrz.just_short_enough);
  const d = inspect(lrz.just_short_enough, 'hex');
  expect(d.kind).toBe('text');
  expect(d.text).toBe(text);
});

it('memo.rs memo_from_str: "a bit too long" is rejected as TooLong(513)', () => {
  const e = encodeText(LONG_PREFIX + "but it's now a bit too long");
  expect(e.kind).toBe('too-long');
  expect(e.byteLength).toBe(513);
  expect(e.hex).toBe(undefined);
  expect(e.fits!.bytes).toBe(512);
});

it('memo.rs future_memo: [0xFE; 512] is a future memo', () => {
  expect(classify(new Uint8Array(512).fill(0xfe)).kind).toBe('future');
});

it('memo.rs arbitrary_memo: 0xFF + [42; 511] is arbitrary data with the 511 bytes intact', () => {
  const m = memoOf(0xff, 42);
  const r = inspect(toHex(m));
  expect(r.kind).toBe('arbitrary');
  expect(Array.from(r.payload!)).toEqual(new Array(511).fill(42));
});

it('memo.rs MemoBytes::from_bytes: >512 bytes rejected, shorter input zero-padded', () => {
  expect(code(() => toMemoBytes(new Uint8Array(513)))).toBe('too-long');
  const m = toMemoBytes(Uint8Array.of(1, 2));
  expect(m.length).toBe(512);
  expect(Array.from(m.subarray(0, 3))).toEqual([1, 2, 0]);
});

// ---------- ZIP 302 first-byte classes, all 256 values ----------

it('ZIP 302: every first byte 0x00-0xFF (rest zero) lands in the right class', () => {
  for (let b = 0; b < 256; b++) {
    const r = classify(memoOf(b));
    let want;
    if (b === 0) want = 'text'; // all zero: empty string
    else if (b < 0x80) want = 'text';
    else if (b <= 0xf4) want = 'invalid-utf8'; // lone lead/continuation byte
    else if (b === 0xf5) want = 'legacy';
    else if (b === 0xf6) want = 'empty';
    else if (b <= 0xfe) want = 'future';
    else want = 'arbitrary';
    expect(r.kind).toBe(want);
  }
});

it('ZIP 302: 0xF6 with any non-zero byte after it is reserved (future), not empty', () => {
  for (const pos of [1, 255, 511]) {
    const m = memoOf(0xf6);
    m[pos] = 1;
    expect(classify(m).kind).toBe('future');
  }
});

it('ZIP 302: text strips trailing zeros only, keeps embedded NULs and warns', () => {
  const m = toMemoBytes(new TextEncoder().encode('a\0b'));
  const r = classify(m);
  expect(r.kind).toBe('text');
  expect(r.text).toBe('a\0b');
  expect(r.message).toMatch(/zero bytes/);
  const z = classify(new Uint8Array(512));
  expect(z.text).toBe('');
  expect(z.label).toBe('Text (empty string)');
});

it('ZIP 302: 0xF5 is reported as private-agreement data, not text', () => {
  const r = classify(memoOf(0xf5, 7));
  expect(r.kind).toBe('legacy');
  expect(r.message).toMatch(/0xFF/);
});

it('classify rejects a buffer that is not 512 bytes', () => {
  expect(code(() => classify(new Uint8Array(511)))).toBe('bad-size');
});

// ---------- UTF-8 validation and error offsets ----------

it('invalid UTF-8 is named with its byte offset', () => {
  const cases: [string, number, RegExp][] = [
    ['616263ff', 3, /never valid/],
    ['61c3', 1, /cut off/],
    ['c080', 0, /overlong/],
    ['e08080', 0, /overlong/],
    ['eda080', 0, /surrogate/],
    ['f4908080', 0, /above U\+10FFFF/],
    ['41806162', 1, /continuation/],
    ['e282', 0, /cut off/],
    ['e2822041', 0, /byte 2 \(0x20\) is not a continuation/],
  ];
  for (const [hex, off, re] of cases) {
    const r = inspect(hex, 'hex');
    expect(r.kind).toBe('invalid-utf8');
    expect(r.error!.offset).toBe(off);
    expect(r.error!.reason).toMatch(re);
    expect(r.message).toMatch(new RegExp(`byte ${off}`));
  }
});

it('UTF-8 validator agrees with TextDecoder(fatal) on all 1-2 byte inputs and 50k random inputs', () => {
  const dec = new TextDecoder('utf-8', { fatal: true });
  const ok = (b: Uint8Array) => { try { dec.decode(b); return true; } catch { return false; } };
  for (let a = 0; a < 256; a++) {
    expect(utf8Error(Uint8Array.of(a)) === null).toBe(ok(Uint8Array.of(a)));
    for (let b = 0; b < 256; b++) {
      const x = Uint8Array.of(a, b);
      expect(utf8Error(x) === null).toBe(ok(x));
    }
  }
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 16;
  const leads = [0xe0, 0xe1, 0xed, 0xef, 0xf0, 0xf1, 0xf4, 0xf5, 0xc2, 0x41];
  for (let i = 0; i < 50000; i++) {
    const n = 1 + (rnd() % 6);
    const x = new Uint8Array(n);
    for (let k = 0; k < n; k++) x[k] = k === 0 ? leads[rnd() % leads.length] : 0x80 + (rnd() % 0x50) - (rnd() % 4 ? 0 : 0x40);
    expect(utf8Error(x) === null).toBe(ok(x));
  }
});

// ---------- ZIP 321 memo= values ----------

it('ZIP 321 example 1: memo=VGhpcyBpcyBhIHNpbXBsZSBtZW1vLg is "This is a simple memo."', () => {
  const uri = 'zcash:ztestsapling10yy2ex5dcqkclhc7z7yrnjq2z6feyjad56ptwlfgmy77dmaqqrl9gyhprdx59qgmsnyfska2kez?amount=1&memo=VGhpcyBpcyBhIHNpbXBsZSBtZW1vLg&message=Thank%20you%20for%20your%20purchase';
  for (const input of [uri, 'VGhpcyBpcyBhIHNpbXBsZSBtZW1vLg']) {
    const r = inspect(input);
    expect(r.kind).toBe('text');
    expect(r.text).toBe('This is a simple memo.');
  }
  expect(inspect(uri).format).toBe('zip321');
  expect(encodeText('This is a simple memo.').base64url).toBe('VGhpcyBpcyBhIHNpbXBsZSBtZW1vLg');
});

it('ZIP 321 example 2: memo.1 unicode memo "This is a unicode memo ✨🦄🏆🎉"', () => {
  const uri = 'zcash:?address=tmEZhbWHTpdKMw5it8YDspUXSMGQyFwovpU&amount=123.456&address.1=ztestsapling10yy2ex5dcqkclhc7z7yrnjq2z6feyjad56ptwlfgmy77dmaqqrl9gyhprdx59qgmsnyfska2kez&amount.1=0.789&memo.1=VGhpcyBpcyBhIHVuaWNvZGUgbWVtbyDinKjwn6aE8J-PhvCfjok';
  const r = inspect(uri);
  expect(r.text).toBe('This is a unicode memo ✨🦄🏆🎉');
  expect(encodeText('This is a unicode memo ✨🦄🏆🎉').base64url).toBe('VGhpcyBpcyBhIHVuaWNvZGUgbWVtbyDinKjwn6aE8J-PhvCfjok');
});

it('zip321 lib.rs: JSON memo, two-memo URI and memo=aGk', () => {
  const json = '{ "key": "This is a JSON-structured memo." }';
  expect(encodeText(json).base64url).toBe('eyAia2V5IjogIlRoaXMgaXMgYSBKU09OLXN0cnVjdHVyZWQgbWVtby4iIH0');
  const uri = 'zcash:?address=tmEZhbWHTpdKMw5it8YDspUXSMGQyFwovpU&amount=123.456&memo=eyAia2V5IjogIlRoaXMgaXMgYSBKU09OLXN0cnVjdHVyZWQgbWVtby4iIH0&address.1=ztestsapling10yy2ex5dcqkclhc7z7yrnjq2z6feyjad56ptwlfgmy77dmaqqrl9gyhprdx59qgmsnyfska2kez&amount.1=0.789&memo.1=VGhpcyBpcyBhIHVuaWNvZGUgbWVtbyDinKjwn6aE8J-PhvCfjok';
  const r = inspect(uri);
  expect(r.text).toBe(json);
  expect(r.notes.join(' ')).toMatch(/2 memos/);
  expect(inspect('memo=aGk').text).toBe('hi');
});

it('zip321 memo_to_base64 of the empty memo is the 1-byte slice 0xF6 ("9g"), which decodes back to empty', () => {
  expect(encodeText('').base64url).toBe('9g');
  expect(inspect('9g', 'zip321').kind).toBe('empty');
});

it('ZIP 321 base64url: "=" padding and non-canonical trailing bits are rejected', () => {
  expect(code(() => inspect('aGk=', 'zip321'))).toBe('padding');
  expect(code(() => inspect('memo=aGk='))).toBe('padding');
  expect(code(() => inspect('VGhpcyBpcyBhIHNpbXBsZSBtZW1vLh', 'base64url'))).toBe('non-canonical');
  expect(code(() => inspect('aGl', 'base64url'))).toBe('non-canonical');
  expect(code(() => inspect('aGkxY', 'base64url'))).toBe('bad-length');
  expect(code(() => inspect('a+b/', 'base64url'))).toBe('bad-base64');
  expect(code(() => inspect('zcash:t1abc?amount=1'))).toBe('no-memo-param');
});

it('decoded memo over 512 bytes is rejected (ZIP 321 MUST NOT exceed 512)', () => {
  const b64 = toBase64(new Uint8Array(513).fill(0x61), true);
  const e = (() => { try { inspect(b64, 'zip321'); } catch (x) { return x as MemoError; } })() as MemoError;
  expect(e.code).toBe('too-long');
  expect(e.length).toBe(513);
});

// ---------- hex / base64 input handling ----------

it('hex: 1024 digits ok, 1023/1025 odd, 1026 too long; 0x, spaces and colons accepted', () => {
  const full = lrz.empty_string;
  expect(full.length).toBe(1024);
  expect(inspect(full).kind).toBe('empty');
  expect(inspect(full).format).toBe('hex');
  expect(code(() => inspect(full.slice(0, 1023)))).toBe('odd-hex');
  expect(code(() => inspect(full + '0'))).toBe('odd-hex');
  expect(code(() => inspect(full + '00'))).toBe('too-long');
  expect(inspect('0x' + full).kind).toBe('empty');
  expect(inspect(full.match(/../g).join(':')).kind).toBe('empty'); // librustzcash Debug format
  expect(inspect('68 69\n0a').text).toBe('hi\n');
  expect(code(() => fromHex('6g'))).toBe('bad-hex');
});

it('base64 (standard, padded or not) and base64url decode the same bytes', () => {
  const bytes = Uint8Array.of(0xfb, 0xff, 0xbf, 0x00, 0x01);
  const std = toBase64(bytes, false);
  const url = toBase64(bytes, true);
  expect(std).toBe('+/+/AAE=');
  expect(url).toBe('-_-_AAE');
  expect(fromBase64(std, false)).toEqual(bytes);
  expect(fromBase64(std.replace(/=+$/, ''), false)).toEqual(bytes);
  expect(fromBase64(url, true)).toEqual(bytes);
  expect(parseInput(std).format).toBe('base64');
  expect(parseInput(url).format).toBe('base64url');
  expect(code(() => fromBase64('aGk===', false))).toBe('padding');
});

it('short input is padded to 512 with a note', () => {
  const r = inspect('aGk', 'base64url');
  expect(r.inputLength).toBe(2);
  expect(r.memo.length).toBe(512);
  expect(r.notes.join(' ')).toMatch(/padded with 510 zero bytes/);
});

it('empty input is a named error', () => {
  expect(code(() => inspect('   '))).toBe('empty-input');
});

// ---------- encoding: byte counting and limits ----------

it('multi-byte counting: é 2, Ж 2, 漢 3, 🦄 4; ZWJ family is 1 grapheme, 5 code points, 18 bytes', () => {
  expect(encodeText('é').byteLength).toBe(2);
  expect(encodeText('Ж').byteLength).toBe(2);
  expect(encodeText('漢').byteLength).toBe(3);
  expect(encodeText('🦄').byteLength).toBe(4);
  const fam = encodeText('👨‍👩‍👧');
  expect(fam.byteLength).toBe(18);
  expect(fam.codePoints).toBe(5);
  expect(fam.graphemes).toBe(1);
  const m = encodeText('aЖЖ漢');
  expect(m.multibyte.map((x) => [x.char, x.bytes, x.count])).toEqual([['漢', 3, 1], ['Ж', 2, 2]]);
});

it('limits: 256 Cyrillic letters fit exactly, 257 do not; 128 emoji fit', () => {
  expect(encodeText('Ж'.repeat(256)).remaining).toBe(0);
  const over = encodeText('Ж'.repeat(257));
  expect(over.kind).toBe('too-long');
  expect(over.fits!.graphemes).toBe(256);
  expect(encodeText('🦄'.repeat(128)).kind).toBe('text');
  expect(encodeText('🦄'.repeat(129)).kind).toBe('too-long');
});

it('cut point never splits a character or grapheme cluster', () => {
  const r = encodeText('a'.repeat(510) + '🦄');
  expect(r.kind).toBe('too-long');
  expect(r.fits!.bytes).toBe(510);
  const fam = encodeText('a'.repeat(500) + '👨‍👩‍👧');
  expect(fam.fits!.bytes).toBe(500);
});

it('trailing NUL in text is flagged (it reads back as padding)', () => {
  const r = encodeText('hi\0');
  expect(r.notes.join(' ')).toMatch(/U\+0000/);
  expect(inspect(r.hex).text).toBe('hi');
});

it('round trip: encode -> hex and -> ZIP 321 base64url -> inspect gives the same text', () => {
  const texts = ['This is a simple memo.', 'Привет, мир', '支付 1 ZEC 谢谢', 'Olá ✨🦄🏆🎉', LONG_PREFIX + "but it's just short enough", '{"zap1":"attest"}', 'é'.repeat(256)];
  for (const t of texts) {
    const e = encodeText(t);
    expect(e.hex!.length).toBe(1024);
    expect(inspect(e.hex!).text).toBe(t);
    expect(inspect(e.base64url, 'zip321').text).toBe(t);
    expect(inspect('zcash:zs1x?amount=1&memo=' + e.base64url).text).toBe(t);
  }
});
