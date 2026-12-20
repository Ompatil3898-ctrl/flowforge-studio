"""Exercise a fresh browser and use a deterministic, offline GitHub response."""
from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright, expect
from ui_smoke import middle_of_wire, visit


def check(browser, mobile):
    p = visit(browser, phone=mobile)
    errors, urls = [], []
    p.on("pageerror", lambda exc: errors.append(str(exc)))

    def fixture(route):
        urls.append(route.request.url)
        route.fulfill(json=[{"sha":"ab123456789","commit":{"message":"Change "+str(len(urls)),
                      "author":{"date":"2026-12-20T10:00:00Z"}},"author":{"login":"test"}}],
                      headers={"access-control-allow-origin":"*"})

    p.route("https://api.github.com/**", fixture)
    templates = p.get_by_title("Templates", exact=True)
    run = p.get_by_title("Run workflow (Ctrl Enter)")
    add = p.get_by_role("button", name="Add node")
    picker = p.locator(".palette")
    add.click()
    expect(picker.locator("button")).to_have_count(30)
    assert picker.evaluate("el=>el.getBoundingClientRect().right<=window.innerWidth")
    picker.get_by_label("Node category").select_option(label="Routing")
    picker.get_by_label("Search nodes").fill("valid")
    expect(picker.locator("button")).to_have_count(1)
    add.click()
    if not mobile:
        p.mouse.click(*middle_of_wire(p))
        p.get_by_text("Insert", exact=True).click()
        picker.get_by_label("Search nodes").fill("limit")
        picker.get_by_text("Limit",exact=True).click()
        p.get_by_label("Row count").fill("2")
        run.click()
        expect(p.locator(".tabs button small")).to_have_text(["8", "1", "1"])
        p.get_by_title("Undo (Ctrl Z)").click()
    templates.click()
    p.get_by_text("City sales report",exact=True).click()
    run.click()
    expect(p.locator(".tabs button small")).to_have_text(["8","3"])
    expect(p.locator("tbody tr td:last-child")).to_have_text(["2600","2250","1250"])
    with p.expect_download() as report:
        p.get_by_title("Download Markdown").click()
    assert "| Pune | 2600 |" in Path(report.value.path()).read_text()
    p.get_by_label("Upload JSON file").set_input_files({
        "name":"single.json", "mimeType":"application/json",
        "buffer":b'[{"City":"Nashik","Status":"Paid","Units":12,"Price":500}]'
    })
    expect(p.locator("tbody")).to_contain_text("Nashik")
    run.click()
    expect(p.locator("tbody")).to_contain_text("6000")
    templates.click()
    p.get_by_text("GitHub changelog",exact=True).click()
    expect(p.get_by_label("Public repository")).to_be_visible()
    assert not urls
    p.get_by_text("Load public data", exact=True).click()
    expect(p.locator("tbody")).to_contain_text("Change 1")
    run.click()
    expect(p.locator("tbody")).to_contain_text("Change 2")
    with p.expect_download() as feed:
        p.get_by_title("Download JSON", exact=True).click()
    assert json.loads(Path(feed.value.path()).read_text())[0]["Note"] == "2026-12-20 · Change 2 (ab12345678)"
    assert len(urls)==2
    assert "Change 2" not in p.evaluate("JSON.stringify(localStorage)")
    p.reload()
    expect(p.get_by_text("Select GitHub source to load data")).to_be_visible()
    assert len(urls)==2 and not errors, errors
    p.close()
    print(("Phone" if mobile else "Desktop")+" node picker, reports, JSON upload and GitHub refresh passed.")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or None)
        check(browser, False)
        check(browser, True)
        browser.close()
