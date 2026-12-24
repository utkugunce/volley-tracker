// @vitest-environment node
import { expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { getAllGuides } from "@/data/guides";
import { CITY_SLUG_SET, STATIC_ROOT_SEGMENTS } from "@/utils/citySlugs";

/** Kaldırılan bir rotaya (ör. /kulupler) kalan sabit bağlantıları yakalar. */
const roots = new Set<string>([...STATIC_ROOT_SEGMENTS, ...CITY_SLUG_SET, "takim", "lig", "all"]);
const isKnown = (url: string) => {
  const root = url.split(/[/?#]/)[1];
  return !root || root.includes(".") || roots.has(root);
};

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "__tests__") return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(full) : full.endsWith(".tsx") ? [full] : [];
  });
}

it("sayfalardaki sabit bağlantılar var olan rotalara gider", () => {
  const broken = sourceFiles("src").flatMap((file) =>
    [...fs.readFileSync(file, "utf-8").matchAll(/href=["'](\/[^"']*)["']/g)]
      .filter(([, url]) => !isKnown(url))
      .map(([, url]) => `${file}: ${url}`),
  );
  expect(broken).toEqual([]);
});

it("rehber ve llms.txt bağlantıları var olan rotalara gider", () => {
  const guides = getAllGuides().flatMap((g) => g.internalLinks.map((l) => l.url));
  const llms = [...fs.readFileSync("public/llms.txt", "utf-8").matchAll(/altyapivoleybol\.com\.tr(\/[^\s`)]*)/g)].map((m) => m[1]);
  expect([...guides, ...llms].filter((url) => !isKnown(url))).toEqual([]);
});
