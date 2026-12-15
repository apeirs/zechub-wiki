/**
 * og:url must equal <link rel="canonical">. A locale without a translation of a
 * page canonicalizes to the English URL, so its og:url must not be the
 * locale-prefixed fallback URL.
 */
import React from "react";
import { generateMetadata } from "@/app/[locale]/[...slug]/page";
import { getLocalizedFileContentCached, getMenuTitlesCached } from "@/lib/authAndFetch";
import { localesForPath } from "@/lib/localeCoverage";

jest.mock("@/lib/authAndFetch", () => ({
  getAllMarkdownRecursively: jest.fn(),
  getRootCached: jest.fn(),
  getFileContentCached: jest.fn(),
  getLocalizedFileContentCached: jest.fn(),
  getMenuTitlesCached: jest.fn(),
}));
jest.mock("@/lib/getDictionary", () => ({ getDictionary: jest.fn().mockResolvedValue({}) }));
jest.mock("next/headers", () => ({ headers: jest.fn() }));
jest.mock("@/components/MdxContainer", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/Research/ResearchIndexGrid", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/SideMenu/SideMenu", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/SectionIndex/SectionIndex", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/context/LanguageContext", () => ({
  useLanguage: () => ({ locale: "en" }),
  LanguageProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("next-intl", () => ({
  useLocale: () => "en",
}));
jest.mock("@/i18n/navigation", () => ({ Link: () => null }));
jest.mock("@/i18n/routing", () => ({ routing: { defaultLocale: "en", locales: ["en", "es"] } }));
jest.mock("@/lib/helpers", () => ({
  getDynamicRoute: (slug: string[]) => `/site/${slug.join("/")}.md`,
  getBanner: () => "",
  genMetadata: (meta: unknown) => meta,
  getName: (name: string) => name,
  getSectionDescription: () => "",
  resolveResearchArticleContentUrl: (slug: string[]) => `/site/${slug.join("/")}.md`,
  extractArticleMeta: () => ({ headline: "Article", description: "", image: "" }),
  extractFirstContentImage: jest.fn(),
  transformGithubFilePathToWikiLink: jest.fn(),
}));
jest.mock("@/lib/localeCoverage", () => ({
  localesForPath: jest.fn().mockResolvedValue(["en"]),
  buildAlternates: (path: string, locale: string, available: string[]) => ({
    canonical: `https://zechub.wiki${available.includes(locale) && locale !== "en" ? `/${locale}` : ""}${path}`,
  }),
}));
jest.mock("next-mdx-remote/serialize", () => ({}));
jest.mock("next-mdx-remote/rsc", () => ({ MDXRemote: () => null }));
jest.mock("@/components/MdxReady", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/MdxComponents/MdxComponent", () => ({ __esModule: true, default: {} }));
jest.mock("remark-gfm", () => ({}));
jest.mock("rehype-raw", () => ({}));
jest.mock("unist-util-visit", () => ({}));

const manifest = jest.mocked(getMenuTitlesCached);
const read = jest.mocked(getLocalizedFileContentCached);
const available = jest.mocked(localesForPath);

const metadataFor = (slug: string[], locale: string) =>
  generateMetadata({ params: Promise.resolve({ slug, locale }) });

beforeEach(() => {
  read.mockReset().mockResolvedValue(null);
  manifest.mockReset().mockResolvedValue({ "Using_Zcash/Wallets.md": "Wallets" });
});

describe("generateMetadata og:url", () => {
  it("points an untranslated locale at the English canonical URL", async () => {
    available.mockResolvedValue(["en"]);
    const meta = (await metadataFor(["using-zcash", "wallets"], "es")) as unknown as { url: string; alternates?: { canonical?: string } };
    expect(meta.alternates?.canonical).toBe("https://zechub.wiki/using-zcash/wallets");
    expect(meta.url).toBe("https://zechub.wiki/using-zcash/wallets");
  });

  it("keeps the locale URL when that locale carries the page", async () => {
    available.mockResolvedValue(["en", "es"]);
    const meta = (await metadataFor(["using-zcash", "wallets"], "es")) as unknown as { url: string; alternates?: { canonical?: string } };
    expect(meta.url).toBe("https://zechub.wiki/es/using-zcash/wallets");
  });
});
