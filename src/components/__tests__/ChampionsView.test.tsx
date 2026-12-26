import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ChampionsView } from "../ChampionsView";
import { getConfirmedChampions } from "@/utils/champions";
import { getLeagueData } from "@/utils/leagueData";

vi.mock("@/hooks/useCitiesList", () => ({
  useCitiesList: () => [{ slug: "canakkale", name: "Çanakkale", matches_count: 75 }],
}));

afterEach(cleanup);

const records = () => screen.queryAllByRole("article");
const press = (group: string, name: string) =>
  fireEvent.click(within(screen.getByRole("group", { name: group })).getByRole("button", { name }));

it("Lig bağlantıları var olan lig sayfalarına gider", () => {
  render(<ChampionsView />);
  const links = screen.getAllByRole("link", { name: /^Lig/ });
  expect(links.length).toBeGreaterThan(0);
  for (const link of links) {
    const [, root, city, league] = link.getAttribute("href")!.split("/");
    expect(root).toBe("lig");
    expect(getLeagueData(city, league), `${city}/${league}`).not.toBeNull();
  }
});

it("her kesinleşen yarışmayı sezon başlığı altında, kayıtlı derecelerle gösterir", () => {
  render(<ChampionsView />);
  const all = getConfirmedChampions();
  expect(screen.getByRole("heading", { level: 1, name: "İl Şampiyonları" })).toBeDefined();
  expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "2026/27",
    "2025/26",
  ]);
  expect(records()).toHaveLength(all.length);
  records().forEach((record, i) => {
    expect(within(record).getAllByRole("listitem")).toHaveLength(all[i].podium.length);
  });
});

it("sezon ve yaş filtreleri birlikte çalışır ve basılı durumu bildirir", () => {
  render(<ChampionsView />);
  press("Sezon", "2025/26");
  press("Yaş kategorisi", "U16");
  expect(records()).toHaveLength(
    getConfirmedChampions({ season: "2025/26", ageCategory: "U16" }).length,
  );
  const age = screen.getByRole("group", { name: "Yaş kategorisi" });
  expect(within(age).getByRole("button", { name: "U16" }).getAttribute("aria-pressed")).toBe("true");
  expect(within(age).getByRole("button", { name: "Tümü" }).getAttribute("aria-pressed")).toBe("false");
});

it("il düğmesi ili seçer ve seçili ilin adı başlıkta görünür", () => {
  const onSelectCity = vi.fn();
  const { rerender } = render(<ChampionsView onSelectCity={onSelectCity} />);
  fireEvent.click(screen.getAllByRole("button", { name: "Çorum" })[0]);
  expect(onSelectCity).toHaveBeenCalledWith("corum");

  rerender(<ChampionsView selectedCity="corum" onSelectCity={onSelectCity} />);
  expect(screen.getByRole("heading", { level: 1, name: "Çorum Şampiyonları" })).toBeDefined();
});

it("kaydı olmayan ilde boş durumu gösterir ve filtreleri sıfırlar", () => {
  const onSelectCity = vi.fn();
  render(<ChampionsView selectedCity="canakkale" onSelectCity={onSelectCity} />);
  expect(screen.getByRole("heading", { level: 1, name: "Çanakkale Şampiyonları" })).toBeDefined();
  expect(records()).toHaveLength(0);
  expect(screen.getByText("Seçili filtrelere uygun podyum kaydı bulunamadı.")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Filtreleri Sıfırla" }));
  expect(onSelectCity).toHaveBeenCalledWith("all");
});
