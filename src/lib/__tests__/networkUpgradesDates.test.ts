import { readFileSync } from "node:fs";
import { join } from "node:path";

type Upgrade = { name: string; activationHeight: number; activationDate: string };

const load = (file: string): Upgrade[] =>
  JSON.parse(
    readFileSync(join(process.cwd(), "public/data/zcash", file), "utf8"),
  ).upgrades;

// The Network Upgrades table prints activationDate as-is, so each value has to
// say its own timezone. Block header times below are UTC (Cipherscan/Blockchair).
describe("network upgrade activation dates", () => {
  it.each(["network_upgrades.json", "network_upgrades_testnet.json"])(
    "%s publishes every activation date in UTC",
    (file) => {
      for (const u of load(file)) {
        expect(u.activationDate).toMatch(/ (AM|PM) UTC$/);
      }
    },
  );

  it("shows mainnet NU7 and NU6.2 on their UTC calendar day, not the Pacific one", () => {
    const byName = Object.fromEntries(
      load("network_upgrades.json").map((u) => [u.name, u]),
    );
    // block 3543405: unix 1793932442 = 2026-11-06 02:34:02 UTC
    expect(byName["NU7"].activationDate).toBe("Fri 06 Nov 2026 02:34:02 AM UTC");
    // block 3364600: 2026-06-03 04:03:08 UTC
    expect(byName["NU6.2"].activationDate).toBe("Wed 03 Jun 2026 04:03:08 AM UTC");
  });

  it("each date is the UTC time of a real instant matching its weekday", () => {
    for (const u of load("network_upgrades.json")) {
      const m = u.activationDate.match(
        /^(\w{3}) (\d{2}) (\w{3}) (\d{4}) (\d{2}):(\d{2}):(\d{2}) (AM|PM) UTC$/,
      );
      expect(m).not.toBeNull();
      const [, wd, dd, mon, yyyy, hh, mi, ss, ap] = m!;
      const h24 = (Number(hh) % 12) + (ap === "PM" ? 12 : 0);
      const t = new Date(`${mon} ${dd}, ${yyyy} ${String(h24).padStart(2, "0")}:${mi}:${ss} UTC`);
      expect(t.toUTCString().startsWith(wd)).toBe(true);
    }
  });
});
