'use client';

import React, { useState, useEffect } from 'react';
import {
  build,
  collectItems,
  isMetadata,
  isShielded,
  isTransparent,
  itemName,
  metadataValue,
  EXPIRY_HEIGHT,
  type Collected,
} from '@/lib/zip316/unifiedAddress';

/*
 * UNIFIED ADDRESS BUILDER
 * Pick which receivers a Unified Address (ZIP 316) carries: drop the transparent
 * receiver from an existing UA, or combine t1 / zs1 / UA receivers into one.
 * Everything runs locally; nothing is sent over the network.
 */

const ITEM_META: Record<number, { icon: string; accent: string; text: string; note: string }> = {
  0: { icon: '◇', accent: '#64748b', text: 'text-[#64748b]', note: 'Public: sender, amount and this address are visible on-chain' },
  1: { icon: '◈', accent: '#6b7280', text: 'text-[#6b7280]', note: 'Public: sender, amount and this address are visible on-chain' },
  2: { icon: '✦', accent: '#34d399', text: 'text-emerald-700 dark:text-[#34d399]', note: 'Shielded: for wallets without Orchard support' },
  3: { icon: '❋', accent: '#a78bfa', text: 'text-violet-700 dark:text-[#a78bfa]', note: 'Shielded: preferred by current wallets' },
};
const OTHER_META = { icon: '•', accent: '#64748b', text: 'text-[#64748b]', note: 'Experimental or unknown receiver type' };

// Official ZIP 316 test vector (zcash-test-vectors, unified_address #3): transparent + Sapling + Orchard.
const EXAMPLE =
  'u1pg2aaph7jp8rpf6yhsza25722sg5fcn3vaca6ze27hqjw7jvvhhuxkpcg0ge9xh6drsgdkda8qjq5chpehkcpxf87rnjryjqwymdheptpvnljqqrjqzjwkc2ma6hcq666kgwfytxwac8eyex6ndgr6ezte66706e3vaqrd25dzvzkc69kw0jgywtd0cmq52q5lkw6uh7hyvzjse8ksx';

const INPUT_CLASS = [
  'w-full bg-zinc-50 dark:bg-[#0f1720] border border-zinc-200 dark:border-[#243040]',
  'focus:border-brand focus:ring-2 focus:ring-brand/15',
  'rounded-xl px-4 py-3.5 text-[12px] leading-5 font-mono outline-none transition-all duration-200 resize-none break-all',
  'field-sizing-content min-h-[6.5rem] max-h-96',
  'text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-[#5a6a7e]',
].join(' ');

const LABEL_CLASS =
  'block text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400 dark:text-[#5a6a7e] mb-1.5 ml-1';

const BADGE_CLASS =
  'text-[10px] font-bold uppercase tracking-wider bg-brand/10 border border-brand/15 text-brand dark:text-brand-soft px-2.5 py-1 rounded';

const hexShort = (b: Uint8Array) => {
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return h.length > 20 ? `${h.slice(0, 10)}…${h.slice(-8)}` : h;
};

export default function UnifiedAddressBuilder() {
  const [input, setInput] = useState('');
  const [collected, setCollected] = useState<Collected | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setCollected(null);
      setError(null);
      if (!input.trim()) return;
      try {
        const c = collectItems(input);
        setCollected(c);
        // Default: every shielded receiver; transparent only when nothing shielded exists.
        const anyShielded = c.items.some((i) => isShielded(i.typecode));
        setSelected(
          new Set(
            c.items
              .filter((i) => isShielded(i.typecode) || (!anyShielded && isTransparent(i.typecode)))
              .map((i) => i.typecode),
          ),
        );
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to read address');
      }
    }, 200);
    return () => clearTimeout(t);
  }, [input]);

  const copy = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(id);
      setTimeout(() => setCopied(null), 2000);
    });
  };

  const toggle = (tc: number) => {
    const next = new Set(selected);
    if (next.has(tc)) next.delete(tc);
    else next.add(tc);
    setSelected(next);
  };

  const receivers = collected?.items.filter((i) => !isMetadata(i.typecode)) ?? [];
  const metadata = collected?.items.filter((i) => isMetadata(i.typecode)) ?? [];
  const chosen = collected ? [...collected.items.filter((i) => selected.has(i.typecode)), ...metadata] : [];
  const result = collected ? build(chosen, collected.network) : null;
  const droppedTransparent = receivers.some((i) => isTransparent(i.typecode) && !selected.has(i.typecode));
  const keptTransparent = chosen.some((i) => isTransparent(i.typecode));
  const inputs = input.split(/[\s,;]+/);

  const outputs = result
    ? [
        {
          id: 'r0',
          title: 'Unified address (u1)',
          hint: 'Accepted by every wallet that supports unified addresses.',
          res: result.r0,
        },
        {
          id: 'r2',
          title: 'address' in result.r2 && result.r2.form === 'tu' ? 'Revision 2 (tu1)' : 'Revision 2, shielded-only (zu1)',
          hint:
            'address' in result.r2 && result.r2.form === 'tu'
              ? 'Newer ZIP 316 format whose tu prefix shows it can receive transparent funds. Not every wallet reads it yet.'
              : 'Newer ZIP 316 format whose zu prefix proves there is no transparent receiver. Not every wallet reads it yet.',
          res: result.r2,
        },
      ]
    : [];

  return (
    <div className="w-full space-y-4">
      <div>
        <div className="flex items-end justify-between">
          <label htmlFor="ua-input" className={LABEL_CLASS}>
            Address or addresses
          </label>
          <button
            onClick={() => setInput(input ? '' : EXAMPLE)}
            className="mb-1.5 mr-1 text-[11px] font-semibold text-zinc-400 dark:text-[#5a6a7e] hover:text-brand transition-colors"
          >
            {input ? 'Clear' : 'Try an example'}
          </button>
        </div>
        <textarea
          id="ua-input"
          rows={4}
          spellCheck={false}
          autoComplete="off"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Paste a unified address (u1…), or several addresses to combine, one per line (t1…, zs1…, u1…)"
          className={INPUT_CLASS}
        />
        <p className="mt-1.5 ml-1 text-[11px] text-zinc-400 dark:text-[#4a5a6e]">
          Built in your browser. Addresses are never sent anywhere.
        </p>
      </div>

      {error && (
        <div className="rounded-xl px-4 py-3 border bg-red-500/5 border-red-500/15">
          <p className="text-[13px] text-red-600 dark:text-red-400 font-medium">{error}</p>
        </div>
      )}

      {!input && (
        <div className="rounded-xl bg-brand/5 border border-brand/10 px-5 py-4">
          <p className="text-sm text-zinc-500 dark:text-[#5a6a7e] leading-relaxed">
            <span className="font-bold text-brand dark:text-brand-soft">Unified addresses</span> bundle several
            receivers. If yours includes a transparent one, a sender&apos;s wallet can pay you publicly. Paste it to
            get the same address without the transparent receiver, or combine separate t1 and zs1 addresses into
            one unified address.
          </p>
          <p className="text-xs text-zinc-400 dark:text-[#3d4e60] mt-2 font-mono">
            Reads: u1 · zu1 · tu1 (ZIP 316 rev 0 and 2) · zs1 · t1 · t3 · testnet
          </p>
        </div>
      )}

      {collected && (
        <>
          <div className="flex flex-wrap gap-2 ml-1">
            <span className={BADGE_CLASS}>{collected.network}</span>
            <span className={BADGE_CLASS}>
              {collected.sources.length === 1 ? '1 address' : `${collected.sources.length} addresses`}
            </span>
            <span className={BADGE_CLASS}>
              {receivers.length} receiver{receivers.length === 1 ? '' : 's'}
            </span>
          </div>

          <div>
            <p className={LABEL_CLASS}>Receivers to include</p>
            <div className="space-y-2.5">
              {receivers.map((item) => {
                const meta = ITEM_META[item.typecode] ?? OTHER_META;
                const on = selected.has(item.typecode);
                return (
                  <label
                    key={item.typecode}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-all duration-200 ${
                      on
                        ? 'bg-zinc-50 dark:bg-[#111b27] border-brand/30'
                        : 'bg-transparent border-zinc-200 dark:border-[#1e2d3d] opacity-60 hover:opacity-90 hover:border-zinc-300 dark:hover:border-[#2d3e50]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggle(item.typecode)}
                      className="w-4 h-4 accent-[#147DF6] flex-shrink-0 cursor-pointer"
                    />
                    <span
                      className={`flex-shrink-0 w-9 h-9 flex items-center justify-center rounded-lg text-base ${meta.text}`}
                      style={{ backgroundColor: `${meta.accent}12` }}
                    >
                      {meta.icon}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className={`text-[13px] font-semibold ${meta.text}`}>
                          {itemName(item.typecode)}
                        </span>
                        <span className="text-[11px] font-mono text-zinc-400 dark:text-[#3d4e60] truncate">
                          {hexShort(item.data)}
                        </span>
                      </div>
                      <p className="text-[12px] text-zinc-500 dark:text-[#7a8a9e] leading-relaxed mt-0.5">{meta.note}</p>
                    </div>
                  </label>
                );
              })}
              {metadata.map((item) => (
                <div
                  key={item.typecode}
                  className="flex items-center gap-3 px-4 py-3 rounded-xl border bg-zinc-50 dark:bg-[#111b27] border-zinc-200 dark:border-[#1e2d3d]"
                >
                  <span className="flex-shrink-0 w-9 h-9 flex items-center justify-center rounded-lg text-base bg-orange-400/10 text-orange-400">
                    ⧗
                  </span>
                  <div className="flex-1 min-w-0">
                    <span className="text-[13px] font-semibold text-orange-400">{itemName(item.typecode)}</span>
                    <p className="text-[12px] text-zinc-500 dark:text-[#7a8a9e] leading-relaxed mt-0.5">
                      {item.typecode === EXPIRY_HEIGHT
                        ? `Expires after block ${metadataValue(item).toLocaleString('en-US')}`
                        : item.typecode === 0xe1
                          ? `Expires after ${new Date(metadataValue(item) * 1000).toISOString().replace('.000Z', ' UTC').replace('T', ' ')}`
                          : 'Metadata'}
                      . Kept as set by your wallet.
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {outputs.map((o) =>
              'address' in o.res ? (
                <div
                  key={o.id}
                  className="rounded-xl border px-4 py-3 bg-emerald-500/5 border-emerald-500/20 hover:border-emerald-500/35 transition-all duration-200"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-semibold text-emerald-600 dark:text-emerald-400">
                      {o.title}
                      {inputs.includes(o.res.address) && (
                        <span className="ml-2 text-[11px] font-medium text-zinc-400 dark:text-[#5a6a7e]">same as your input</span>
                      )}
                    </span>
                    <button
                      onClick={() => copy((o.res as { address: string }).address, o.id)}
                      className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all duration-200 border ${
                        copied === o.id
                          ? 'bg-brand border-brand text-white'
                          : 'bg-transparent border-zinc-200 dark:border-[#1e2d3d] text-zinc-400 dark:text-[#4a5a6e] hover:border-brand/50 hover:text-brand'
                      }`}
                    >
                      {copied === o.id ? '✓ Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="mt-2 text-[11.5px] leading-5 font-mono break-all text-zinc-700 dark:text-zinc-200 select-all">
                    {o.res.address}
                  </p>
                  <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-[#5a6a7e]">{o.hint}</p>
                </div>
              ) : (
                <div key={o.id} className="rounded-xl border px-4 py-3 bg-zinc-500/5 border-zinc-200 dark:border-[#1e2d3d]">
                  <span className="text-[13px] font-semibold text-zinc-400 dark:text-[#5a6a7e]">{o.title}</span>
                  <p className="mt-1 text-[12px] text-zinc-500 dark:text-[#5a6a7e]">Not possible: {o.res.error}</p>
                </div>
              ),
            )}
          </div>

          {((droppedTransparent && collected.sources.length === 1) || keptTransparent || collected.sources.length > 1) && (
            <ul className="rounded-xl bg-brand/5 border border-brand/10 px-5 py-3 space-y-1.5 list-none m-0">
              {droppedTransparent && collected.sources.length === 1 && (
                <li className="text-[12px] text-zinc-500 dark:text-[#7a8a9e] leading-relaxed">
                  Payments to the new address reach the same wallet, because it holds the same shielded receivers.
                  Senders can no longer fall back to a public transparent payment. It is still linkable to your old
                  address, since the receivers are identical.
                </li>
              )}
              {keptTransparent && (
                <li className="text-[12px] text-amber-700 dark:text-amber-400 leading-relaxed">
                  This address keeps a transparent receiver: a wallet without shielded support may pay you publicly.
                </li>
              )}
              {collected.sources.length > 1 && (
                <li className="text-[12px] text-zinc-500 dark:text-[#7a8a9e] leading-relaxed">
                  Only combine addresses you control. A sender pays just one receiver (normally Orchard), so check
                  that wallet can see and spend from each one.
                </li>
              )}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
