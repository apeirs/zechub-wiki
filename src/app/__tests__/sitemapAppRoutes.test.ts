jest.mock("@/lib/authAndFetch", () => ({
  getMenuTitlesCached: jest.fn().mockResolvedValue({}),
}));
jest.mock("@/i18n/routing", () => ({
  routing: { locales: ["en", "de", "fr"], defaultLocale: "en" },
}));

import sitemap from "../sitemap";

describe("sitemap app routes", () => {
  it("lists every locale of an app route that declares all-locale hreflang", async () => {
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toEqual(
      expect.arrayContaining([
        "https://zechub.wiki/zcash-evolution",
        "https://zechub.wiki/de/zcash-evolution",
        "https://zechub.wiki/fr/zcash-evolution",
        "https://zechub.wiki/de/privacy",
      ]),
    );
    const de = entries.find((e) => e.url === "https://zechub.wiki/de/zcash-evolution");
    expect(de?.alternates?.languages).toMatchObject({
      en: "https://zechub.wiki/zcash-evolution",
      de: "https://zechub.wiki/de/zcash-evolution",
      "x-default": "https://zechub.wiki/zcash-evolution",
    });
  });

  it("has no duplicate urls", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(new Set(urls).size).toBe(urls.length);
  });
});
