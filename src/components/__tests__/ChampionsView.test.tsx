import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChampionsView } from "../ChampionsView";
import { getLeagueData } from "@/utils/leagueData";

it("Lig bağlantıları var olan lig sayfalarına gider", () => {
  render(<ChampionsView />);
  const links = screen.getAllByRole("link", { name: "Lig" });
  expect(links.length).toBeGreaterThan(0);
  for (const link of links) {
    const [, root, city, league] = link.getAttribute("href")!.split("/");
    expect(root).toBe("lig");
    expect(getLeagueData(city, league), `${city}/${league}`).not.toBeNull();
  }
});
