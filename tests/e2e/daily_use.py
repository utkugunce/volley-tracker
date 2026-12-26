"""Daily-use layout checks. Run explicitly against a local production server.

Every request that leaves the server under test is blocked, and nothing is scraped or written.
"""
import os
import re
from contextlib import contextmanager

import pytest
from playwright.sync_api import sync_playwright

BASE = os.environ.get("E2E_BASE_URL", "http://127.0.0.1:3000")


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
        yield b
        b.close()


@contextmanager
def open_page(browser, path, width):
    phone = width < 800
    context = browser.new_context(viewport={"width": width, "height": 812 if phone else 900}, is_mobile=phone,
                                  has_touch=phone, locale="tr-TR", service_workers="block")
    context.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE) else r.abort())
    page = context.new_page()
    try:
        assert page.goto(BASE + path, wait_until="load").status == 200
        page.wait_for_timeout(1500)  # hydration
        yield page
    finally:
        context.close()


CUT_OFF = """selector => [...document.querySelectorAll(selector)]
  .filter(e => e.getBoundingClientRect().width > 1 && e.scrollWidth > e.clientWidth + 2)
  .map(e => e.textContent)"""


@pytest.mark.parametrize("width", [375, 390])
@pytest.mark.parametrize("path", ["/fikstur/ankara", "/sonuclar/ankara", "/gunun-maclari", "/puan-durumu/ankara"])
def test_phone_shows_whole_team_names(browser, width, path):
    with open_page(browser, path, width) as page:
        links = 'main a[href^="/takim/"]'
        assert page.locator(links).count() > 0
        assert page.evaluate(CUT_OFF, links) == []
        assert page.evaluate(CUT_OFF, "main h3 a") == []
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


@pytest.mark.parametrize("width", [1440, 1920])
@pytest.mark.parametrize("path", ["/gunun-maclari", "/fikstur/ankara", "/puan-durumu", "/puan-durumu/ankara"])
def test_desktop_shows_whole_team_names(browser, width, path):
    with open_page(browser, path, width) as page:
        links = 'main a[href^="/takim/"]'
        assert page.locator(links).count() > 0
        assert page.evaluate(CUT_OFF, links) == []


@pytest.mark.parametrize("width", [375, 390])
@pytest.mark.parametrize("path", ["/ankara", "/fikstur/ankara", "/fikstur/afyon", "/puan-durumu/kahramanmaras"])
def test_phone_header_controls_share_one_row(browser, width, path):
    with open_page(browser, path, width) as page:
        boxes = page.evaluate("""() => [...document.querySelector('header').firstElementChild
            .querySelectorAll('button, summary')]
            .filter(e => e.checkVisibility()).map(e => e.getBoundingClientRect()).filter(r => r.width > 1)
            .map(r => ({mid: r.top + r.height / 2, right: r.right, height: r.height, width: r.width}))""")
        assert len(boxes) >= 3  # province, search, settings
        assert max(b["mid"] for b in boxes) - min(b["mid"] for b in boxes) < 12
        assert max(b["right"] for b in boxes) <= width
        assert all(b["height"] >= 40 and b["width"] >= 40 for b in boxes)


@pytest.mark.parametrize("width", [375, 1440])
def test_all_province_list_names_the_province_of_each_group(browser, width):
    with open_page(browser, "/gunun-maclari", width) as page:
        headings = page.locator("main h3").filter(has=page.locator("xpath=ancestor::*[@role='button']"))
        texts = headings.all_inner_texts()
        assert texts
        assert [t for t in texts if not re.match(r"\S[^\n]* -\s", t)] == []


@pytest.mark.parametrize("width", [375, 1440])
def test_match_dates_on_a_province_home_are_readable(browser, width):
    with open_page(browser, "/ankara", width) as page:
        rows = 'main [role="button"][aria-label*=" – "]'
        assert page.locator(rows).count() > 0
        assert page.evaluate(CUT_OFF, rows + " > div:first-child span") == []


@pytest.mark.parametrize("width", [375, 1440])
def test_todays_date_strip_runs_from_past_to_future(browser, width):
    with open_page(browser, "/gunun-maclari", width) as page:
        chips = page.locator("main button").filter(has_text="BUGÜN").first.locator("xpath=..").locator("button")
        days = []
        for text in chips.all_inner_texts():
            day, month = (int(part) for part in text.split()[-1].split("."))
            days.append((month < 8, month, day))  # the season starts in August
        assert len(days) > 2
        assert days == sorted(days)
