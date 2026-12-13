import pytest

from scripts.scrape_all_provinces import is_club_competition, parse_standing_points


@pytest.mark.parametrize("city,code,number,title", [
    ("kastamonu", "GKGL", "21454", "Genç Kızlar"),
    ("kastamonu", "YKGL", "21453", "Yıldız Kızlar"),
    ("van", "GKGL", "22388", "Genç Kızlar"),
    ("van", "YKGL", "22393", "Yıldız Kızlar"),
    ("yozgat", "GKGL", "22550", " Yozgat Altyapı Ligleri Genç Kız Müsabakaları"),
    ("yozgat", "YKGL", "22535", "Yozgat Altyapı Ligleri Yıldız Kız Müsabakaları"),
])
def test_development_competition_requires_verified_city_age_number_and_name(city, code, number, title):
    value = number + "*token"
    assert is_club_competition(city, code, value, title)
    assert not is_club_competition("adiyaman", code, value, title)
    assert not is_club_competition(city, "YKGL" if code == "GKGL" else "GKGL", value, title)
    assert not is_club_competition(city, code, "99999*token", title)
    for prefix in ("Okul Sporları", "Okullar Arası", "Kamu Sporları", "Özel", "Kurumlar Arası"):
        assert not is_club_competition(city, code, value, prefix + " " + title)


@pytest.mark.parametrize("text,expected", [("-3", -3), ("−6", -6), ("6", 6), ("", 0)])
def test_standing_points_keep_deductions(text, expected):
    assert parse_standing_points(text) == expected
