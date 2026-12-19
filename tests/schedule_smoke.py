"""Use a browser clock to verify one-shots, repeats, cancellation and privacy."""
import os
from playwright.sync_api import sync_playwright, expect

URL = os.environ.get("STUDIO_URL", "http://127.0.0.1:5173")


def check(browser, width):
    mobile = width < 900
    page = browser.new_page(viewport={"width": width, "height": 740}, is_mobile=mobile, has_touch=mobile, timezone_id="Asia/Kolkata")
    page.set_default_timeout(5500)
    page.clock.install()
    posts, errors = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda req: posts.append(req.url) if req.method == "POST" else None)
    page.goto(URL)
    timer = page.get_by_role("button", name="Schedule workflow", exact=True)
    modal = page.get_by_role("dialog", name="Schedule workflow")
    first = modal.get_by_label("First run")
    timer.click()
    modal.get_by_text("Daily cloud", exact=True).click()
    expect(modal).to_contain_text("Sign in from")
    expect(modal.get_by_text("Enable daily run", exact=True)).to_have_count(0)
    modal.get_by_text("This tab", exact=True).click()
    first.select_option("custom")
    modal.locator("input[type=datetime-local]").fill("2021-05-02T14:15")
    modal.get_by_text("Start schedule").click()
    expect(modal.get_by_role("alert")).to_contain_text("future")
    assert modal.evaluate("e=>e.scrollWidth <= e.clientWidth+1")
    first.select_option("10")
    modal.get_by_text("Start schedule").click()
    expect(timer).to_have_attribute("aria-pressed","true")
    page.clock.fast_forward(12000)
    expect(page.locator(".tabs button small")).to_have_text(["8","5","3"])
    expect(timer).to_have_attribute("aria-pressed","false")
    page.get_by_title("Run history", exact=True).click()
    expect(page.locator(".run-row")).to_contain_text("Scheduled")
    page.keyboard.press("Escape")
    timer.click()
    first.select_option("10")
    modal.get_by_label("Repeat").select_option("15")
    modal.get_by_text("Start schedule").click()
    page.wait_for_timeout(120)
    page.clock.fast_forward(3720000)
    expect(timer).to_have_attribute("aria-pressed","true")
    page.get_by_title("Run history", exact=True).click()
    expect(page.locator(".run-row")).to_have_count(2)
    page.keyboard.press("Escape")
    timer.click()
    modal.get_by_text("Cancel schedule").click()
    expect(timer).to_have_attribute("aria-pressed","false")
    page.clock.fast_forward(930000)
    timer.click()
    modal.get_by_text("Start schedule").click()
    page.get_by_title("Templates", exact=True).click()
    page.get_by_text("Delivery time clusters", exact=True).click()
    expect(timer).to_have_attribute("aria-pressed","false")
    page.clock.fast_forward(120000)
    page.get_by_title("Run history", exact=True).click()
    expect(page.locator(".run-row")).to_have_count(2)
    assert not posts, posts
    assert not errors, errors
    print(f"{width}px · scheduled runs, missed intervals, cancel, edit and no guest POST passed")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or None)
        for size in (1366, 393, 320):
            check(browser, size)
        browser.close()
