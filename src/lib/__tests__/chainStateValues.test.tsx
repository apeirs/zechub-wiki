import React, { type ReactElement } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ChainStatePage from "@/components/Charts/Zcash/ChainState/ChainStatePage";
import { coinbaseLookupHeight, splitExpiry } from "@/lib/chart/chainStateValues";

// JSDOM has no layout measurements; give the charts a fixed viewport.
jest.mock("recharts", () => ({
  ...jest.requireActual("recharts"),
  ResponsiveContainer: ({ children }: { children: ReactElement }) =>
    jest.requireActual("react").cloneElement(children, { width: 800, height: 400 }),
}));

describe("splitExpiry", () => {
  it("keeps v1 and v2 transactions as pre-Overwinter", () => {
    expect(splitExpiry({ zero: 0, pre_overwinter: 50 }, { v1: 30, v2: 20 })).toEqual({ zero: 0, preOverwinter: 50 });
  });

  it("splits the window that contains the Overwinter activation", () => {
    // Blocks 347,488-348,063 in results.json.
    expect(splitExpiry({ zero: 0, pre_overwinter: 266 }, { v1: 69, v2: 21 })).toEqual({ zero: 176, preOverwinter: 90 });
  });

  it("counts later transactions without an expiry as zero expiry", () => {
    // Blocks 3,696,912-3,699,896 in results.json.
    expect(splitExpiry({ zero: 0, pre_overwinter: 1176 }, { v1: 0, v2: 0 })).toEqual({ zero: 1176, preOverwinter: 0 });
  });

  it("leaves data that is already split unchanged", () => {
    expect(splitExpiry({ zero: 176, pre_overwinter: 90 }, { v1: 69, v2: 21 })).toEqual({ zero: 176, preOverwinter: 90 });
  });
});

describe("coinbaseLookupHeight", () => {
  it.each([[" 3540014 ", 3540014], ["0", 0]])("accepts %p", (input, height) => {
    expect(coinbaseLookupHeight(input)).toBe(height);
  });

  it.each(["", "1.5", "1e3", "0x10", "-5", "abc"])("rejects %p", (input) => {
    expect(coinbaseLookupHeight(input)).toBeNull();
  });
});

const totals = () => ({
  expiry: { total: 356, zero: 0, nonzero: 90, pre_overwinter: 266, zero_fraction: 0 },
  counts: { blocks: 576, txs: 932 },
  shielded: { sapling_spends: 0, sapling_outputs: 0, orchard_actions: 0, ironwood_actions: 0, sprout_joinsplits: 0 },
  types: {
    v1: 69, v2: 21, v3: 266, v4: 0, v5: 0, v6: 0, other: 0,
    coinbase: 576, user: 356, fully_shielded: 0, mixed: 0, transparent_only: 356,
  },
  addresses: { unique_receivers: 1, total_receiving_outputs: 1 },
  blocks: { blocks: 576, total_txs: 932, avg_txs_per_block: 1.6, max_txs_per_block: 4 },
  locktime: { nonzero: 0, zero: 356, high_sequence: 356 },
  spends: {
    indexer_populated: false, probed: 0, outpoint_hits: 0, sapling_nullifier_hits: 0,
    orchard_nullifier_hits: 0, ironwood_nullifier_hits: 0, sprout_nullifier_hits: 0,
  },
});

const results = {
  ...totals(),
  expiry: { ...totals().expiry, delta_histogram: { "20": 90 } },
  shielded_coinbases: [
    {
      height: 100, sapling_outputs: 0, orchard_actions: 0, ironwood_actions: 2,
      sapling_value_balance: 0, orchard_value_balance: 0, ironwood_value_balance: -41666668,
    },
  ],
  per_day: [{ day: 0, start: 0, end: 575, ...totals() }],
};

describe("Chain State page values", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn(async () => ({ json: async () => results })) as jest.Mock;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("shows transactions without an expiry as zero expiry", async () => {
    const user = userEvent.setup();
    render(<ChainStatePage />);
    await user.selectOptions(await screen.findByRole("combobox"), "expiry");

    expect(screen.getByText("Zero expiry").parentElement).toHaveTextContent("176");
    expect(screen.getByText("Pre-Overwinter").parentElement).toHaveTextContent("90");
    // 176 / (176 + 90)
    expect(screen.getByText("Zero fraction").parentElement).toHaveTextContent("0.6617");
  });

  it("keeps the log scale off for value balances, which can be negative", async () => {
    const user = userEvent.setup();
    render(<ChainStatePage />);
    const chart = await screen.findByRole("combobox");
    const log = screen.getByRole("checkbox", { name: "Log" });
    await user.click(log);
    expect(log).toBeChecked();

    await user.selectOptions(chart, "value");
    expect(log).not.toBeChecked();

    await user.selectOptions(chart, "txs");
    expect(log).toBeChecked();
  });

  it("calls a coinbase transparent only inside the scanned blocks", async () => {
    const user = userEvent.setup();
    render(<ChainStatePage />);
    await user.selectOptions(await screen.findByRole("combobox"), "shielded_cb");
    const input = screen.getByPlaceholderText("Block height");
    const check = async (height: string) => {
      await user.clear(input);
      await user.type(input, height);
      await user.click(screen.getByRole("button", { name: "Check" }));
    };

    await check("100");
    expect(screen.getByText("Shielded coinbase", { selector: "div" })).toBeInTheDocument();

    await check("575");
    expect(screen.getByText("Transparent coinbase (no shielded outputs)")).toBeInTheDocument();

    await check("576");
    expect(screen.getByText("Not scanned yet. The data ends at block 575.")).toBeInTheDocument();
    expect(screen.queryByText(/Transparent coinbase \(/)).not.toBeInTheDocument();

    await check("1.5");
    expect(screen.getByText("Enter a valid height.")).toBeInTheDocument();
  });
});
