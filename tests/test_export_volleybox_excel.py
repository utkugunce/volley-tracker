import sys
from pathlib import Path

from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import export_volleybox_excel as exp


def test_map_group_to_volleybox_round():
    assert exp.map_group_to_volleybox_round("1. Grup", is_single_group=True) == "1st round"
    assert exp.map_group_to_volleybox_round("A Grubu", is_single_group=False) == "Group A"
    assert exp.map_group_to_volleybox_round("B Grubu", is_single_group=False) == "Group B"
    assert exp.map_group_to_volleybox_round("A Grb.", is_single_group=False) == "Group A"
    assert exp.map_group_to_volleybox_round("Samandağ D Grb.", is_single_group=False) == "Group D"
    assert exp.map_group_to_volleybox_round("Erzin G Grb.", is_single_group=False) == "Group G"
    assert exp.map_group_to_volleybox_round("3. Grup", is_single_group=False) == "Group 3"
    assert exp.map_group_to_volleybox_round("Çeyrek Final") == "Quarter Final"
    assert exp.map_group_to_volleybox_round("Çeyrek Final A Grubu") == "Quarter Final - Group A"
    assert exp.map_group_to_volleybox_round("Yarı Final A Grubu") == "Semi Final - Group A"
    assert exp.map_group_to_volleybox_round("Yarı Final F Grubu", category="Yıldız Kızlar Süper Lig", city="Bursa") == "Semi Final - Group A"
    assert exp.map_group_to_volleybox_round("Yarı Final G Grubu", category="Yıldız Kızlar Süper Lig", city="Bursa") == "Semi Final - Group B"
    assert exp.map_group_to_volleybox_round("Yarı Final E Grubu", category="Genç Kızlar Süper Lig", city="Bursa") == "Semi Final - Group A"
    assert exp.map_group_to_volleybox_round("Yarı Final F Grubu", category="Genç Kızlar Süper Lig", city="Bursa") == "Semi Final - Group B"
    assert exp.map_group_to_volleybox_round("Klasman A Grubu", category="Yıldız Kızlar Süper Lig") == "Classification - Group A"
    assert exp.map_group_to_volleybox_round("Klasman C Grubu", category="Yıldız Kızlar Süper Lig") == "Classification - Group C"
    assert exp.map_group_to_volleybox_round("Yarı Final") == "Semi Final"
    assert exp.map_group_to_volleybox_round("Final Grubu") == "Final Round"
    assert exp.map_group_to_volleybox_round("Final Grubu", is_single_match_group=True) == "final"
    assert exp.map_group_to_volleybox_round("Final") == "final"
    assert exp.map_group_to_volleybox_round("Final", is_third_place=True) == "3rd place match"
    assert exp.map_group_to_volleybox_round("12. Hafta", category="Vodafone Sultanlar Ligi") == "regular season - 12nd round"
    assert exp.map_group_to_volleybox_round("13. Hafta", category="Kadınlar 1. Ligi") == "regular season - 13rd round"


def test_format_vb_time():
    assert exp.format_vb_time("19:00") == "19:00:00"
    assert exp.format_vb_time("9:05") == "09:05:00"
    assert exp.format_vb_time("--:--") is None
    assert exp.format_vb_time("") is None


def test_write_volleybox_excel_files_chunks_by_200(tmp_path: Path):
    rows = [
        [
            "Women",
            "2026-11-29",
            "15:00:00",
            "İstanbul Süper Ligi U18",
            "2026/27",
            "Group A",
            f"Team A {i}",
            f"Team B {i}",
            3 if i % 2 == 0 else None,
            1 if i % 2 == 0 else None,
            "Tozkoparan Spor Salonu",
        ]
        for i in range(205)
    ]

    written = exp.write_volleybox_excel_files(rows, tmp_path, base_name="vb_test")
    assert len(written) == 2
    assert written[0].name == "vb_test_part1.xlsx"
    assert written[1].name == "vb_test_part2.xlsx"

    wb1 = load_workbook(written[0])
    assert wb1.sheetnames == ["Matches"]
    ws1 = wb1["Matches"]
    all_rows_1 = list(ws1.iter_rows(values_only=True))
    assert list(all_rows_1[0]) == exp.EXCEL_HEADERS
    assert len(all_rows_1) == 201  # 1 header + 200 matches
    assert all_rows_1[1][0] == "Women"
    assert all_rows_1[1][4] == "2026/27"
    assert all_rows_1[1][8] == 3
    assert all_rows_1[1][9] == 1

    wb2 = load_workbook(written[1])
    ws2 = wb2["Matches"]
    all_rows_2 = list(ws2.iter_rows(values_only=True))
    assert len(all_rows_2) == 6  # 1 header + 5 matches
    assert all_rows_2[1][8] == 3
    assert all_rows_2[2][8] is None
    assert all_rows_2[2][9] is None
