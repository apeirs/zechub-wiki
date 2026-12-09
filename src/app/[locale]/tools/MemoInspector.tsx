"use client";

import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import {
  MEMO_LEN,
  MemoError,
  encodeText,
  inspect,
  toHex,
  type InputFormat,
  type MemoKind,
} from "@/lib/zip302/memo";

// ZIP 302 memo inspector and encoder. Everything runs in the browser from the
// text typed here; nothing is fetched or sent.

const INPUT_CLASS = [
  "w-full bg-zinc-50 dark:bg-[#0f1720] border border-zinc-200 dark:border-[#243040]",
  "focus:border-[#F4B728] focus:ring-2 focus:ring-[#F4B728]/15",
  "rounded-xl px-3 py-2.5 text-[15px] outline-none transition-all duration-200",
  "text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-[#5a6a7e]",
].join(" ");

const LABEL_CLASS =
  "block text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400 dark:text-[#5a6a7e] mb-1.5 ml-1";

const BUTTON_CLASS =
  "rounded-lg border border-zinc-200 dark:border-[#243040] px-3 py-1.5 text-xs font-medium text-zinc-600 dark:text-[#c5d0dc] transition-colors hover:border-[#F4B728]/60 hover:text-[#F4B728]";

const FORMATS: { id: InputFormat; label: string }[] = [
  { id: "auto", label: "Detect automatically" },
  { id: "hex", label: "Hex" },
  { id: "base64", label: "Base64" },
  { id: "base64url", label: "Base64url" },
  { id: "zip321", label: "ZIP 321 memo= value or zcash: URI" },
];

const FORMAT_NAMES: Record<string, string> = {
  hex: "hex",
  base64: "base64",
  base64url: "base64url",
  zip321: "ZIP 321 base64url",
};

const KIND_STYLE: Record<MemoKind | "error", string> = {
  text: "border-emerald-500/40 bg-emerald-500/10",
  empty: "border-zinc-300 dark:border-[#243040] bg-zinc-100/60 dark:bg-white/5",
  arbitrary: "border-sky-500/40 bg-sky-500/10",
  legacy: "border-[#F4B728]/50 bg-[#F4B728]/10",
  future: "border-[#F4B728]/50 bg-[#F4B728]/10",
  "invalid-utf8": "border-red-500/40 bg-red-500/10",
  error: "border-red-500/40 bg-red-500/10",
};

const toHexByte = (b: number) => "0x" + b.toString(16).toUpperCase().padStart(2, "0");

const EXAMPLES: { label: string; value: () => string }[] = [
  {
    label: "ZIP 321 payment URI",
    value: () =>
      "zcash:ztestsapling10yy2ex5dcqkclhc7z7yrnjq2z6feyjad56ptwlfgmy77dmaqqrl9gyhprdx59qgmsnyfska2kez?amount=1&memo=VGhpcyBpcyBhIHNpbXBsZSBtZW1vLg&message=Thank%20you%20for%20your%20purchase",
  },
  { label: "Cyrillic and CJK text", value: () => encodeText("Привет! Оплата заказа №42 ✨ 谢谢").hex ?? "" },
  { label: "No memo (0xF6)", value: () => "f6" + "00".repeat(MEMO_LEN - 1) },
  {
    label: "Arbitrary data (0xFF)",
    value: () =>
      "ff" +
      Array.from({ length: 40 }, (_, i) => ((i * 37 + 11) & 0xff).toString(16).padStart(2, "0")).join("") +
      "00".repeat(MEMO_LEN - 41),
  },
  {
    label: "Invalid UTF-8",
    value: () =>
      toHex(new TextEncoder().encode("Caf")) + "e9" + toHex(new TextEncoder().encode(" au lait, 2 ZEC")) + "00".repeat(MEMO_LEN - 19),
  },
];

type Mode = "inspect" | "encode";

export default function MemoInspector() {
  const [mode, setMode] = useState<Mode>("inspect");
  const [input, setInput] = useState("");
  const [format, setFormat] = useState<InputFormat>("auto");
  const [text, setText] = useState("");

  return (
    <div className="space-y-6">
      <div className="flex gap-3 rounded-xl bg-[#F4B728]/5 border border-[#F4B728]/10 px-4 py-3 text-sm text-zinc-500 dark:text-[#7a8a9e]">
        <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#F4B728]" />
        <p className="m-0">
          A shielded output carries a {MEMO_LEN}-byte memo. By{" "}
          <a href="https://zips.z.cash/zip-0302" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#F4B728] hover:underline">
            ZIP 302
          </a>{" "}
          its first byte says what it holds: UTF-8 text, no memo, arbitrary data, or a format reserved for the future. Paste one to read it, or type
          text to see how many bytes it costs. Nothing leaves your browser.
        </p>
      </div>

      <div role="group" aria-label="Memo mode" className="flex gap-2">
        {(["inspect", "encode"] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            className={`rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
              mode === m
                ? "border-[#F4B728]/60 bg-[#F4B728]/10 text-zinc-900 dark:text-white"
                : "border-zinc-200 dark:border-[#243040] text-zinc-600 dark:text-[#c5d0dc] hover:border-[#F4B728]/40"
            }`}
          >
            {m === "inspect" ? "Read a memo" : "Write a memo"}
          </button>
        ))}
      </div>

      {mode === "inspect" ? (
        <InspectPanel input={input} setInput={setInput} format={format} setFormat={setFormat} />
      ) : (
        <EncodePanel
          text={text}
          setText={setText}
          onInspect={(hex) => {
            setInput(hex);
            setFormat("auto");
            setMode("inspect");
          }}
        />
      )}
    </div>
  );
}

function InspectPanel({
  input,
  setInput,
  format,
  setFormat,
}: {
  input: string;
  setInput: (v: string) => void;
  format: InputFormat;
  setFormat: (f: InputFormat) => void;
}) {
  const result = useMemo(() => {
    if (!input.trim()) return null;
    try {
      return { ok: true as const, r: inspect(input, format) };
    } catch (e) {
      return { ok: false as const, message: e instanceof MemoError ? e.message : "Cannot read this memo." };
    }
  }, [input, format]);

  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="memo-input" className={LABEL_CLASS}>
          Memo (hex, base64, or a zcash: URI)
        </label>
        <textarea
          id="memo-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={4}
          spellCheck={false}
          autoComplete="off"
          placeholder="f600000000… or VGhpcyBpcyBhIHNpbXBsZSBtZW1vLg"
          className={`${INPUT_CLASS} font-mono break-all`}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            aria-label="Input format"
            value={format}
            onChange={(e) => setFormat(e.target.value as InputFormat)}
            className={`${INPUT_CLASS} !w-auto !py-1.5 !text-xs`}
          >
            {FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
          {result?.ok && format === "auto" && (
            <span className="text-xs text-zinc-500 dark:text-[#7a8a9e]">Read as {FORMAT_NAMES[result.r.format]}</span>
          )}
        </div>
      </div>

      <div>
        <span className={LABEL_CLASS}>Try an example</span>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => {
                setInput(ex.value());
                setFormat("auto");
              }}
              className={BUTTON_CLASS}
            >
              {ex.label}
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite" className="space-y-4">
        {result && !result.ok && (
          <Banner kind="error" title="Cannot read this memo">
            {result.message}
          </Banner>
        )}
        {result?.ok && <InspectResult r={result.r} />}
      </div>
    </div>
  );
}

function InspectResult({ r }: { r: ReturnType<typeof inspect> }) {
  const used = r.memo.subarray(0, r.significantLength);
  const shown = r.kind === "arbitrary" && r.payload ? r.payload : used;
  return (
    <>
      <Banner kind={r.kind} title={r.label} data-testid="memo-kind">
        {r.message && <p className="m-0 mb-2">{r.message}</p>}
        <span className="font-mono text-xs">
          First byte {toHexByte(r.firstByte)} · {r.inputLength} byte{r.inputLength === 1 ? "" : "s"} given · {r.significantLength} of {MEMO_LEN} before
          zero padding
        </span>
      </Banner>

      {r.kind === "text" && (
        <Block title="Text" copy={r.text ?? ""}>
          <pre data-testid="memo-text" className="m-0 whitespace-pre-wrap break-words font-sans text-sm text-zinc-900 dark:text-white">
            {r.text || "(empty)"}
          </pre>
        </Block>
      )}
      {r.kind === "invalid-utf8" && (
        <Block title="Shown with replacement characters (what older wallets display)">
          <pre className="m-0 whitespace-pre-wrap break-words font-sans text-sm text-zinc-900 dark:text-white">{new TextDecoder().decode(used)}</pre>
        </Block>
      )}
      {r.kind !== "empty" && (
        <Block
          title={
            r.kind === "arbitrary"
              ? "Data after the 0xFF byte (trailing zeros hidden)"
              : r.kind === "invalid-utf8"
                ? `Bytes (byte ${r.error?.offset} marked)`
                : "Bytes before padding"
          }
          copy={r.kind === "arbitrary" ? toHex(shown) : undefined}
        >
          <HexDump bytes={r.kind === "arbitrary" ? shown.subarray(0, Math.max(16, trimmedLength(shown))) : shown} mark={r.error?.offset ?? -1} />
        </Block>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-medium text-zinc-600 dark:text-[#c5d0dc]">All {MEMO_LEN} bytes (hex)</summary>
        <div className="mt-2">
          <Block title="" copy={toHex(r.memo)}>
            <div className="break-all font-mono text-xs text-zinc-700 dark:text-[#c5d0dc]">{toHex(r.memo)}</div>
          </Block>
        </div>
      </details>
      {r.notes.length > 0 && <Notes notes={r.notes} />}
    </>
  );
}

function EncodePanel({ text, setText, onInspect }: { text: string; setText: (v: string) => void; onInspect: (hex: string) => void }) {
  const r = useMemo(() => encodeText(text), [text]);
  const over = r.byteLength > MEMO_LEN;
  const pct = Math.min(100, (r.byteLength / MEMO_LEN) * 100);

  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="memo-text-input" className={LABEL_CLASS}>
          Memo text
        </label>
        <textarea
          id="memo-text-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          autoComplete="off"
          placeholder="Привет! Invoice 42, thank you ✨"
          className={INPUT_CLASS}
        />
        <div className="mt-2 flex items-baseline justify-between text-xs">
          <span data-testid="memo-count" className={`font-mono font-semibold ${over ? "text-red-500" : "text-zinc-700 dark:text-[#c5d0dc]"}`}>
            {r.byteLength} / {MEMO_LEN} bytes
          </span>
          <span className="text-zinc-500 dark:text-[#7a8a9e]">
            {text
              ? `${r.graphemes} character${r.graphemes === 1 ? "" : "s"}${r.codePoints !== r.graphemes ? ` (${r.codePoints} code points)` : ""}${over ? "" : ` · ${r.remaining} bytes left`}`
              : ""}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-[#243040]" aria-hidden="true">
          <div
            className={`h-full rounded-full transition-all ${over ? "bg-red-500" : r.byteLength > MEMO_LEN * 0.9 ? "bg-[#F4B728]" : "bg-emerald-500"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {r.multibyte.length > 0 && (
        <div className="flex flex-wrap gap-2" title="Characters that take more than one byte in UTF-8">
          {r.multibyte.slice(0, 24).map((c) => (
            <span key={c.char} className="rounded-lg border border-zinc-200 dark:border-[#243040] px-2 py-1 text-xs text-zinc-600 dark:text-[#c5d0dc]">
              <b className="text-sm text-zinc-900 dark:text-white">{c.char}</b> ×{c.count} · {c.bytes} B
            </span>
          ))}
          {r.multibyte.length > 24 && <span className="px-2 py-1 text-xs text-zinc-400">+{r.multibyte.length - 24} more</span>}
        </div>
      )}

      <div aria-live="polite" className="space-y-4">
        {r.kind === "too-long" && r.fits && (
          <Banner kind="error" title={r.error ?? "Too long"}>
            <p className="m-0 mb-2">
              The first {r.fits.graphemes} characters fit ({r.fits.bytes} bytes); wallets refuse a longer memo.
            </p>
            <button type="button" onClick={() => setText(r.fits!.text)} className={BUTTON_CLASS}>
              Cut to fit
            </button>
          </Banner>
        )}
        {r.kind !== "too-long" && text && r.base64url !== undefined && r.hex !== undefined && (
          <>
            <Block title="ZIP 321 memo= value (base64url)" copy={r.base64url}>
              <div data-testid="memo-base64url" className="break-all font-mono text-xs text-zinc-700 dark:text-[#c5d0dc]">
                {r.base64url}
              </div>
            </Block>
            <Block title={`${MEMO_LEN}-byte memo (hex)`} copy={r.hex}>
              <div className="break-all font-mono text-xs text-zinc-700 dark:text-[#c5d0dc]">{r.hex}</div>
            </Block>
            <button type="button" onClick={() => onInspect(r.hex!)} className={BUTTON_CLASS}>
              Inspect this memo
            </button>
          </>
        )}
        {r.notes.length > 0 && <Notes notes={r.notes} />}
      </div>
    </div>
  );
}

function trimmedLength(bytes: Uint8Array) {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  return Math.ceil(end / 16) * 16;
}

function Banner({
  kind,
  title,
  children,
  ...rest
}: {
  kind: MemoKind | "error";
  title: string;
  children?: React.ReactNode;
  "data-testid"?: string;
}) {
  return (
    <div className={`rounded-xl border px-4 py-3 ${KIND_STYLE[kind]}`}>
      <h3 data-testid={rest["data-testid"]} className="m-0 mb-1 text-base font-semibold text-zinc-900 dark:text-white">
        {title}
      </h3>
      <div className="text-sm text-zinc-600 dark:text-[#c5d0dc]">{children}</div>
    </div>
  );
}

function Block({ title, copy, children }: { title: string; copy?: string; children: React.ReactNode }) {
  const [done, setDone] = useState(false);
  async function onCopy() {
    try {
      await navigator.clipboard.writeText(copy ?? "");
      setDone(true);
      setTimeout(() => setDone(false), 1400);
    } catch {
      // Clipboard can be blocked; the text stays selectable.
    }
  }
  return (
    <div className="rounded-xl border border-zinc-200 dark:border-[#243040] bg-zinc-50 dark:bg-[#0f1720] px-4 py-3">
      {(title || copy !== undefined) && (
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#F4B728]">{title}</span>
          {copy !== undefined && (
            <button type="button" onClick={onCopy} className="text-xs font-medium text-zinc-500 hover:text-[#F4B728] dark:text-[#7a8a9e]">
              {done ? "Copied" : "Copy"}
            </button>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

function HexDump({ bytes, mark }: { bytes: Uint8Array; mark: number }) {
  const rows: number[] = [];
  for (let i = 0; i < bytes.length; i += 16) rows.push(i);
  return (
    <pre className="m-0 overflow-x-auto font-mono text-xs leading-relaxed text-zinc-700 dark:text-[#c5d0dc]">
      {rows.map((offset) => {
        const row = Array.from(bytes.subarray(offset, offset + 16));
        return (
          <div key={offset}>
            {offset.toString(16).padStart(4, "0")}
            {"  "}
            {row.map((b, j) => (
              <span key={j} className={offset + j === mark ? "rounded bg-red-500/30 px-0.5 text-red-600 dark:text-red-300" : undefined}>
                {j ? " " : ""}
                {b.toString(16).padStart(2, "0")}
              </span>
            ))}
            {" ".repeat((16 - row.length) * 3 + 2)}
            {row.map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : ".")).join("")}
          </div>
        );
      })}
    </pre>
  );
}

function Notes({ notes }: { notes: string[] }) {
  return (
    <ul className="m-0 list-disc space-y-1 pl-5 text-sm leading-relaxed text-zinc-600 dark:text-[#c5d0dc]">
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}
