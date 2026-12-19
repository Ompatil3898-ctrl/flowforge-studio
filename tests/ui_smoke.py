"""Run against a preview server using Python Playwright and Chromium."""
import csv
import io
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


URL = os.environ.get("STUDIO_URL", "http://127.0.0.1:5173")


def visit(browser, phone=False):
    page = browser.new_page(
        viewport={"width": 393, "height": 852} if phone else {"width": 1366, "height": 768},
        has_touch=phone, is_mobile=phone, accept_downloads=True
    )
    page.set_default_timeout(4000)
    page.on("pageerror", lambda e: print("Page error", e))
    page.goto(URL)
    expect(page.locator(".block-card")).to_have_count(4)
    page.wait_for_timeout(400)
    return page


def run(page, counts):
    page.get_by_title("Run workflow (Ctrl Enter)").click()
    expect(page.locator(".tabs button small")).to_have_text(["8", *counts])
    expect(page.locator(".table-scroll tbody tr")).to_have_count(int(counts[0]))


def middle_of_wire(p):
    return p.locator(".react-flow__edge-interaction").first.evaluate(
        """el=>{
          const mid=el.getPointAtLength(el.getTotalLength()/2).matrixTransform(el.getScreenCTM());
          return [mid.x,mid.y];
        }"""
    )


def desktop(browser):
    p = visit(browser)
    run(p, ["5", "3"])
    p.get_by_title("Search rows").click()
    search = p.get_by_label("Search all columns")
    search.fill("  devops ")
    expect(p.locator("tbody .num")).to_have_text("3")
    with p.expect_download() as filtered:
        p.get_by_title("Download matching rows").click()
    records = Path(filtered.value.path()).read_text(encoding="utf-8-sig").splitlines()
    assert len(records) == 2 and "Juniper Works" in records[1]
    search.fill("no-such-listing")
    expect(p.get_by_title("Download matching rows")).to_be_disabled()
    search.press("Escape")
    expect(p.locator("tbody tr")).to_have_count(5)
    p.locator(".tabs button").filter(has_text="Review later").click()
    with p.expect_download() as event:
        p.get_by_title("Download CSV").click()
    data = Path(event.value.path()).read_text(encoding="utf-8-sig")
    result = list(csv.reader(io.StringIO(data)))
    assert len(result) == 4 and all(int(row[2]) < 15000 for row in result[1:])
    p.get_by_label("Value", exact=True).fill("20000")
    run(p, ["2", "6"])
    p.reload()
    expect(p.get_by_label("Value", exact=True)).to_have_value("20000")
    p.get_by_title("Templates", exact=True).click()
    with p.expect_download() as archive:
        p.get_by_text("Export workflow", exact=True).click()
    saved = Path(archive.value.path()).read_bytes()
    assert b"Northpixel" not in saved
    p.get_by_text("Stock monitor", exact=True).click()
    p.get_by_title("Run workflow (Ctrl Enter)").click()
    expect(p.locator(".tabs button small")).to_have_text(["5", "2", "3"])
    p.get_by_title("Templates", exact=True).click()
    p.get_by_label("Open workflow JSON").set_input_files({
        "name": "draft.json", "mimeType": "application/json", "buffer": saved
    })
    expect(p.get_by_label("Value", exact=True)).to_have_value("20000")
    run(p, ["2", "6"])
    p.get_by_title("Undo (Ctrl Z)").click()
    expect(p.get_by_title("Rename workflow")).to_have_text("Stock monitor")
    p.get_by_title("Templates", exact=True).click()
    p.get_by_role("dialog").get_by_text("Internship tracker", exact=True).click()
    p.locator('input[type=file]').set_input_files({
        "name": "sample.csv", "mimeType": "text/csv",
        "buffer": b'Company,Stipend\n"=formula,not executable",25000\nTestCo,10000'
    })
    expect(p.locator("tbody")).to_contain_text("TestCo")
    assert "TestCo" not in p.evaluate("JSON.stringify(localStorage)")
    p.get_by_title("Run workflow (Ctrl Enter)").click()
    expect(p.locator(".tabs button small")).to_have_text(["2", "1", "1"])
    with p.expect_download() as event:
        p.get_by_title("Download CSV").click()
    rows = list(csv.reader(io.StringIO(Path(event.value.path()).read_text(encoding="utf-8-sig"))))
    assert rows[1][0].startswith("'=formula")
    p.reload()
    expect(p.get_by_text("Reopen your CSV to continue")).to_be_visible()
    p.get_by_title("Templates", exact=True).click()
    p.get_by_role("dialog").get_by_text("Internship tracker", exact=True).click()
    p.wait_for_timeout(450)
    # Disconnect an output, validate the error and restore via undo.
    p.mouse.click(*middle_of_wire(p))
    p.get_by_text("Disconnect", exact=True).click()
    p.get_by_title("Run workflow (Ctrl Enter)").click()
    expect(p.locator(".inline-error")).to_contain_text("Connect")
    p.get_by_title("Undo (Ctrl Z)").click()
    run(p, ["5", "3"])
    p.get_by_text("Add node").click()
    p.locator(".palette").get_by_text("Trim spaces", exact=True).click()
    expect(p.locator(".block-card")).to_have_count(5)
    p.get_by_text("Delete node").click()
    expect(p.locator(".block-card")).to_have_count(4)
    p.close()
    print("Desktop: filters, download, drafts, templates, custom CSV, privacy, validation, undo and node edits passed.")


def phone(browser):
    p = visit(browser, phone=True)
    p.locator('[data-id="rule"] .block-title').tap()
    p.get_by_label("Value", exact=True).fill("20000")
    p.get_by_title("Close inspector", exact=True).tap()
    run(p, ["2", "6"])
    p.touchscreen.tap(*middle_of_wire(p))
    p.get_by_text("Disconnect", exact=True).tap()
    p.locator('[data-id="input"] .react-flow__handle.source').tap()
    p.locator('[data-id="rule"] .react-flow__handle.target').tap()
    expect(p.locator(".react-flow__edge")).to_have_count(3)
    run(p, ["2", "6"])
    p.close()
    print("Phone: inspector, run, tap-to-connect and re-run passed.")


def workspace(browser, phone=False):
    page = visit(browser, phone=phone)
    run(page, ["5", "3"])
    page.get_by_title("My workspace", exact=True).click()
    dialog = page.get_by_role("dialog", name="My workspace")
    dialog.get_by_text("Save snapshot", exact=True).click()
    expect(dialog.get_by_title("Open Internship tracker")).to_be_visible()
    assert dialog.evaluate("(d) => d.scrollWidth <= d.clientWidth")
    dialog.get_by_label("Find a snapshot").fill("no match")
    expect(dialog.get_by_text("No matching snapshots.")).to_be_visible()
    dialog.get_by_text("Templates", exact=True).click()
    page.get_by_text("Stock monitor", exact=True).click()
    page.reload()
    expect(page.get_by_title("Rename workflow")).to_have_text("Stock monitor")
    page.get_by_title("Run history", exact=True).click()
    expect(dialog.locator(".run-row")).to_contain_text("8 input rows")
    dialog.get_by_title("Clear history").click()
    dialog.get_by_text("Confirm delete").click()
    expect(dialog.locator(".run-row")).to_have_count(0)
    dialog.get_by_role("button", name="Saved", exact=False).click()
    dialog.get_by_title("Open Internship tracker").click()
    expect(page.get_by_title("Rename workflow")).to_have_text("Internship tracker")
    page.get_by_title("Undo (Ctrl Z)").click()
    expect(page.get_by_title("Rename workflow")).to_have_text("Stock monitor")
    page.get_by_title("My workspace", exact=True).click()
    dialog.get_by_title("Delete Internship tracker").click()
    dialog.get_by_text("Cancel", exact=True).click()
    dialog.get_by_title("Delete Internship tracker").click()
    dialog.get_by_text("Confirm delete").click()
    expect(dialog.get_by_title("Open Internship tracker")).to_have_count(0)
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    assert "Northpixel" not in page.evaluate("JSON.stringify(localStorage)")
    page.close()
    print(("Phone" if phone else "Desktop") + " workspace passed: snapshots, search, refresh, history, undo and deletion.")


def ml_split(browser, phone=False):
    page = visit(browser, phone=phone)
    page.get_by_title("Templates", exact=True).click()
    page.get_by_text("Delivery time clusters", exact=True).click()
    run(page, ["3", "5"])
    expect(page.locator("tbody tr td:nth-child(2)")).to_have_text(["PK-12", "PK-14", "PK-16"])
    page.get_by_role("button", name="Run log").click()
    expect(page.locator("tbody")).to_contain_text("High ≥ 39 (3) · Low ≤ 17 (5)")
    if phone:
        page.locator('[data-id="rule"] .block-title').tap()
    expect(page.locator(".path.yes")).to_contain_text("From 39")
    page.get_by_label("Column", exact=True).select_option(label="Zone")
    if phone:
        page.get_by_title("Close inspector").tap()
    page.get_by_title("Run workflow (Ctrl Enter)").click()
    expect(page.locator(".inline-error")).to_contain_text("non-numeric")
    page.get_by_label("Column", exact=True).select_option(label="Minutes")
    page.reload()
    expect(page.get_by_title("Rename workflow")).to_have_text("Delivery time clusters")
    run(page, ["3", "5"])
    page.close()
    print(("Phone" if phone else "Desktop") + " ML split passed: counts, boundaries, validation, reload.")


def outlier_check(browser, phone=False):
    page = visit(browser, phone=phone)
    page.get_by_title("Templates", exact=True).click()
    page.get_by_text("Unusual courier fees", exact=True).click()
    run(page, ["1", "7"])
    expect(page.locator("tbody")).to_contain_text("₹4,500")
    if phone:
        labels = page.locator(".port-label small")
        expect(labels).to_have_count(2)
        assert labels.evaluate_all("(els) => els[0].getBoundingClientRect().right + 2 < els[1].getBoundingClientRect().left")
    page.get_by_role("button", name="Run log").click()
    expect(page.locator("tbody")).to_contain_text("3-NN · Flagged 1 · Typical 7")
    if phone:
        page.locator('[data-id="rule"] .block-title').tap()
    expect(page.locator(".path.yes")).to_contain_text("Review")
    page.reload()
    expect(page.get_by_title("Rename workflow")).to_have_text("Unusual courier fees")
    run(page, ["1", "7"])
    page.close()
    print(("Phone" if phone else "Desktop") + " outlier split, rupees, run log and reload passed.")


def ticket_dispatch(browser, phone=False):
    page = visit(browser, phone=phone)
    page.get_by_title("Templates", exact=True).click()
    page.get_by_text("Ticket dispatch", exact=True).click()
    expect(page.locator(".block-card")).to_have_count(7)
    run(page, ["8"])
    queues = page.locator("tbody tr td:last-child")
    expect(queues).to_have_text(["Payments", "Access", "General", "Payments",
                                 "Access", "General", "Payments", "Access"])
    if phone:
        labels = page.locator(".port-label small")
        expect(labels).to_have_count(3)
        assert labels.evaluate_all("""els => els.slice(1).every((el, i) =>
            els[i].getBoundingClientRect().right + 1 < el.getBoundingClientRect().left)""")
    page.get_by_role("button", name="Run log").click()
    expect(page.locator("tbody")).to_contain_text("Case 1 (3) · Case 2 (3) · Other (2)")
    if phone:
        page.locator('[data-id="rule"] .block-title').tap()
    page.get_by_label("Case 2 value").fill("Shipping")
    if phone:
        page.get_by_title("Close inspector").tap()
    run(page, ["8"])
    expect(queues).to_have_text(["Payments", "General", "Access", "Payments",
                                 "General", "General", "Payments", "General"])
    page.get_by_title("Templates", exact=True).click()
    with page.expect_download() as exported:
        page.get_by_text("Export workflow", exact=True).click()
    saved = Path(exported.value.path()).read_bytes()
    assert b"Q-101" not in saved
    page.get_by_text("Stock monitor", exact=True).click()
    page.get_by_title("Templates", exact=True).click()
    page.get_by_label("Open workflow JSON").set_input_files({
        "name": "dispatch.json", "mimeType": "application/json", "buffer": saved,
    })
    expect(page.get_by_title("Rename workflow")).to_have_text("Ticket dispatch")
    run(page, ["8"])
    expect(queues.nth(2)).to_have_text("Access")
    page.close()
    print(("Phone" if phone else "Desktop") + " dispatch routing, edits, export and import passed.")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or None)
        ticket_dispatch(browser)
        ticket_dispatch(browser, phone=True)
        desktop(browser)
        phone(browser)
        workspace(browser)
        workspace(browser, phone=True)
        ml_split(browser)
        ml_split(browser, phone=True)
        outlier_check(browser)
        outlier_check(browser, phone=True)
        browser.close()
