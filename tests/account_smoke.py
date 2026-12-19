"""Exercise the Supabase client against intercepted fixtures. No account or email is created."""
import json
import os
import time
from uuid import uuid4
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("BASE_FOR_FIXTURES", "https://flowforge.test.invalid")
STUDIO = os.environ.get("STUDIO_URL", "http://127.0.0.1:5173")
OWNER = str(uuid4())
MEMBER = str(uuid4())


def exercise(browser):
    page = browser.new_page(viewport={"width": 393, "height": 852}, is_mobile=True, has_touch=True)
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    saved = {"workflow_snapshots": [], "run_summaries": []}
    user = {"id": OWNER, "email": "person@example.invalid", "role": "authenticated"}
    calls = []

    grants = []
    daily = []

    def fixture(route):
        request = route.request
        path = urlparse(request.url).path
        calls.append((request.method, path))
        headers = {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
            "access-control-allow-methods": "POST, GET, DELETE, OPTIONS",
        }

        def reply(obj, status=200):
            route.fulfill(json=obj, status=status, headers=headers)

        if request.method == "OPTIONS":
            reply({})
        elif path == "/auth/v1/signup":
            reply(user)
        elif path == "/auth/v1/token":
            reply({"user": user, "expires_in": 3600, "expires_at": int(time.time()) + 3600,
                   "access_token": str(uuid4()), "refresh_token": str(uuid4()), "token_type": "bearer"})
        elif path == "/auth/v1/user":
            reply(user)
        elif path == "/auth/v1/logout":
            reply({})
        elif path == "/rest/v1/daily_workflows":
            if request.method == "GET":
                assert f"owner_id=eq.{OWNER}" in request.url and "payload" not in request.url
                reply(daily)
            elif request.method == "POST":
                item = request.post_data_json
                assert item["owner_id"] == OWNER and len(item["payload"]["rows"]) == 8
                assert set(item["payload"]) == {"columns", "rows", "nodes", "links"}
                daily.append({"id": str(uuid4()), "name": item["name"], "completed_at": None})
                reply([], 201)
            elif request.method == "DELETE":
                assert f"owner_id=eq.{OWNER}" in request.url and daily[0]["id"] in request.url
                reply([daily.pop()])
        elif path == "/rest/v1/snapshot_shares":
            if request.method == "GET":
                assert f"owner_id=eq.{OWNER}" in request.url
                reply(grants)
            elif request.method == "POST":
                item = request.post_data_json
                assert item == {"owner_id": OWNER, "snapshot_id": saved["workflow_snapshots"][0]["id"], "recipient_id": MEMBER, "slot": 1}
                grants.append(item)
                reply([], 201)
            elif request.method == "DELETE":
                assert f"recipient_id=eq.{MEMBER}" in request.url and f"owner_id=eq.{OWNER}" in request.url
                grants.clear()
                reply([])
        elif path == "/rest/v1/workflow_snapshots" and "owner_id=neq." in request.url:
            assert f"owner_id=neq.{OWNER}" in request.url
            item = saved["workflow_snapshots"][0]
            reply([{**item, "owner_id": MEMBER, "id": str(uuid4())}])
        elif path.startswith("/rest/v1/"):
            entries = saved[path.split("/")[-1]]
            if request.method == "GET":
                assert f"owner_id=eq.{OWNER}" in request.url
                reply(entries)
            elif request.method == "POST":
                data = request.post_data_json
                assert data.pop("owner_id") == OWNER
                assert "Northpixel" not in str(data)
                entries.append({**data, "id": str(uuid4()), "created_at": "2026-04-15T12:10:00Z"})
                reply([], 201)
            elif request.method == "DELETE":
                assert f"owner_id=eq.{OWNER}" in request.url
                entries.clear()
                reply([])
            else:
                reply({}, 400)
        else:
            reply({}, 404)

    page.route(BASE + "/**", fixture)
    page.goto(STUDIO)
    open_dashboard = page.get_by_title("My workspace", exact=True)
    dialog = page.get_by_role("dialog", name="My workspace")
    open_dashboard.click()
    dialog.get_by_text("Sign in", exact=True).click()
    dialog.get_by_text("Create an account", exact=True).click()
    expect(dialog.get_by_text("Team signup only")).to_be_visible()
    dialog.get_by_text("Continue in this browser").click()
    expect(dialog.get_by_text("Save snapshot", exact=True)).to_be_visible()
    assert not any(path == "/auth/v1/signup" for method, path in calls)
    dialog.get_by_text("Sign in", exact=True).click()
    dialog.get_by_text("Create an account", exact=True).click()
    dialog.get_by_label("Email").fill(user["email"])
    dialog.get_by_label("Password").fill(str(uuid4()))
    dialog.get_by_text("Create account", exact=True).click()
    expect(dialog.get_by_role("status")).to_contain_text("confirmation email")
    dialog.locator('button[type="submit"]').click()
    expect(dialog).to_have_count(0)
    page.get_by_title("Rename workflow").click()
    page.get_by_label("Workflow name").fill("Private workflow")
    page.get_by_label("Workflow name").press("Enter")
    timer = page.get_by_role("button", name="Schedule workflow", exact=True)
    timer.click()
    page.get_by_text("Daily cloud", exact=True).click()
    enable = page.get_by_text("Enable daily run", exact=True)
    expect(enable).to_be_disabled()
    assert not daily
    page.get_by_role("checkbox", name="Store a private copy", exact=False).check()
    enable.click()
    expect(page.get_by_text("Active daily workflow", exact=True)).to_be_visible()
    assert len(daily) == 1
    page.keyboard.press("Escape")
    timer.click()
    page.get_by_text("Daily cloud", exact=True).click()
    page.get_by_text("Stop daily run", exact=True).click()
    assert daily
    page.get_by_text("Confirm stop and remove input", exact=True).click()
    expect(enable).to_be_disabled()
    assert not daily
    page.keyboard.press("Escape")
    page.get_by_title("Run workflow (Ctrl Enter)").click()
    expect(page.locator(".tabs button small")).to_have_text(["8", "5", "3"])
    open_dashboard.click()
    expect(dialog).to_contain_text("Private cloud")
    dialog.get_by_text("Save snapshot", exact=True).click()
    expect(dialog.get_by_title("Open Private workflow")).to_be_visible()
    page.reload()
    open_dashboard.click()
    expect(dialog.get_by_title("Open Private workflow")).to_be_visible()
    dialog.get_by_text("Team", exact=True).click()
    expect(dialog.get_by_title("Open copy of Private workflow")).to_be_visible()
    dialog.get_by_text("Teammate without an account?").click()
    with page.expect_download() as event:
        dialog.get_by_text("Download selected version").click()
    export = event.value
    assert export.suggested_filename == "Private-workflow.flowforge.json"
    contents = export.path().read_bytes()
    assert json.loads(contents) == saved["workflow_snapshots"][0]["document"]
    for private in (OWNER, MEMBER, user["email"], "Northpixel", "run_summaries"):
        assert private.encode() not in contents
    assert not grants
    guest = browser.new_page(viewport={"width": 1366, "height": 900})
    guest.set_default_timeout(6000)
    guest.route(BASE + "/**", lambda route: route.abort())
    guest.goto(STUDIO)
    guest.get_by_title("Templates", exact=True).click()
    guest.get_by_label("Open workflow JSON").set_input_files({
        "name": export.suggested_filename, "mimeType": "application/json", "buffer": contents,
    })
    expect(guest.get_by_title("Rename workflow")).to_have_text("Private workflow")
    guest.get_by_title("Run workflow (Ctrl Enter)").click()
    expect(guest.locator(".tabs button small")).to_have_text(["8", "5", "3"])
    guest.close()
    print("Mobile owner snapshot opened and ran in a separate desktop guest context.")
    dialog.get_by_label("Teammate’s FlowForge ID").fill(OWNER)
    dialog.get_by_text("Grant read access").click()
    expect(dialog.get_by_role("alert")).to_contain_text("another member")
    dialog.get_by_label("Teammate’s FlowForge ID").fill(MEMBER)
    dialog.get_by_text("Grant read access").click()
    expect(dialog.get_by_text("Revoke", exact=True)).to_be_visible()
    assert len(grants) == 1
    assert dialog.evaluate("(e) => e.scrollWidth <= e.clientWidth + 1")
    dialog.get_by_text("Revoke", exact=True).click()
    expect(dialog.get_by_role("status")).to_contain_text("Access revoked")
    assert not grants
    dialog.get_by_role("button", name="Run history").click()
    expect(dialog.locator(".run-row")).to_contain_text("Private workflow")
    dialog.get_by_text("Account", exact=True).click()
    dialog.get_by_text("Sign out", exact=True).click()
    expect(dialog).to_have_count(0)
    expect(page.get_by_title("Rename workflow")).to_have_text("Internship tracker")
    open_dashboard.click()
    expect(dialog).to_contain_text("This browser")
    expect(dialog.get_by_title("Open Private workflow")).to_have_count(0)
    assert "Private workflow" not in page.evaluate("JSON.stringify(localStorage)")
    assert not errors, errors
    for endpoint in ("signup", "token", "logout"):
        assert ("POST", "/auth/v1/" + endpoint) in calls
    print("Account UI with intercepted Supabase responses passed. No remote auth or emails.")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or None)
        exercise(browser)
        browser.close()
