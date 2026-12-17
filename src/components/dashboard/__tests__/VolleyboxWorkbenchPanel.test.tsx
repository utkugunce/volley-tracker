import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Match } from "@/types/fixture";
import { VolleyboxWorkbenchPanel } from "../VolleyboxWorkbenchPanel";

describe("VolleyboxWorkbenchPanel", () => {
  it("renders separate date and time copy buttons, copies Volleybox hall name, and links edit button to league /matches", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: { writeText },
    });

    const matches: Match[] = [
      {
        id: "m-synced-ref",
        city: "İstanbul",
        date: "2026-10-18",
        time: "12:00",
        hall: "Bahçelievler Hasan Doğan S.S.",
        category: "Genç Kızlar Süper Lig",
        age_group: "Genç",
        gender: "Kız",
        group: "A Grubu",
        match_no: "100",
        home_team: "VakıfBank",
        away_team: "Eczacıbaşı",
        status: "finished",
        home_score: 3,
        away_score: 0,
        volleybox: {
          synced: true,
          has_score: true,
          match_id: 999,
          vb_hall: "Hasan Doğan Spor Kompleksi",
        },
      },
      {
        id: "m-disc-1",
        city: "İstanbul",
        date: "2099-10-25",
        time: "17:45",
        hall: "Hasan Doğan Spor Salonu",
        category: "Genç Kızlar Süper Lig",
        age_group: "Genç",
        gender: "Kız",
        group: "A Grubu",
        match_no: "105",
        home_team: "Fenerbahçe",
        away_team: "Galatasaray",
        status: "upcoming",
        volleybox: {
          synced: true,
          has_score: false,
          match_id: 1005,
          url: "https://women.volleybox.net/m1005",
          discrepancy: {
            has_diff: true,
            date_diff: true,
            time_diff: true,
            hall_diff: true,
            vb_date: "2026-10-24",
            vb_time: "15:00",
            vb_hall: "50. Yıl Deniz Esinduy Voleybol Salonu",
          },
        },
      },
    ];

    render(<VolleyboxWorkbenchPanel matches={matches} city="İstanbul" />);

    const dateBtn = screen.getByRole("button", { name: /Tarih \(2099-10-25\)/i });
    const timeBtn = screen.getByRole("button", { name: /Saat \(17:45\)/i });
    const hallBtn = screen.getByRole("button", { name: /Salonu Kopyala/i });

    expect(dateBtn).toBeInTheDocument();
    expect(timeBtn).toBeInTheDocument();
    expect(hallBtn).toBeInTheDocument();

    fireEvent.click(dateBtn);
    expect(writeText).toHaveBeenCalledWith("2099-10-25");

    fireEvent.click(timeBtn);
    expect(writeText).toHaveBeenCalledWith("17:45");

    fireEvent.click(hallBtn);
    expect(writeText).toHaveBeenCalledWith("Hasan Doğan Spor Kompleksi");

    const editLink = screen.getByRole("link", { name: /VB'de Düzenle \(Maçlar\)/i });
    const href = editLink.getAttribute("href") || "";
    expect(href).toContain("https://women.volleybox.net/tr/");
    expect(href.endsWith("/matches")).toBe(true);
  });

  it("renders Fikstür/Sonuçlar style view & filter controls and filters by age group and search", () => {
    const matches: Match[] = [
      {
        id: "m-genc",
        city: "İstanbul",
        date: "2026-10-25",
        time: "14:00",
        hall: "Burhan Felek",
        category: "Genç Kızlar Süper Lig",
        age_group: "Genç",
        gender: "Kız",
        group: "A Grubu",
        match_no: "1",
        home_team: "VakıfBank",
        away_team: "Eczacıbaşı",
        status: "finished",
        home_score: 3,
        away_score: 0,
        volleybox: { synced: true, has_score: false, match_id: 1 },
      },
      {
        id: "m-yildiz",
        city: "İstanbul",
        date: "2026-10-25",
        time: "16:00",
        hall: "50. Yıl",
        category: "Yıldız Kızlar Süper Lig",
        age_group: "Yıldız",
        gender: "Kız",
        group: "B Grubu",
        match_no: "2",
        home_team: "Fenerbahçe",
        away_team: "Galatasaray",
        status: "finished",
        home_score: 3,
        away_score: 1,
        volleybox: { synced: true, has_score: false, match_id: 2 },
      },
    ];

    render(<VolleyboxWorkbenchPanel matches={matches} city="İstanbul" />);

    expect(screen.getByLabelText("Görünüm seçenekleri")).toBeInTheDocument();
    expect(screen.getByLabelText("İş kuyruğunda ara")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Yıldız (U16)" }));
    expect(screen.queryByText(/VakıfBank/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Fenerbahçe/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Filtreleri Sıfırla/i }));
    expect(screen.getByText(/VakıfBank/i)).toBeInTheDocument();
    expect(screen.getByText(/Fenerbahçe/i)).toBeInTheDocument();
  });
});
