"""Browser smoke test for the isolated demonstration. Requires Playwright."""

from playwright.sync_api import sync_playwright


def walkthrough(browser, width):
    page = browser.new_page(
        viewport={"width": width, "height": 1060}, reduced_motion="reduce"
    )
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def check_layout():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            page.inner_text("h1")
        )

    def navigate(name):
        if width < 961:
            page.get_by_label("Open menu").click()
        page.locator("nav").get_by_role("button", name=name).click()
        check_layout()

    def click(name):
        page.get_by_text(name, exact=True).first.click()

    page.goto("http://localhost:8000/demo/")
    click("New monitor")
    page.fill("[name=name]", "Server")
    page.fill("[name=url]", "https://service.example.com")
    click("Create monitor")
    navigate("Monitors")
    page.locator("button.tr").first.click()
    click("Simulate outage")
    navigate("Analytics")
    click("7d")
    navigate("Monitors")
    assert "Down" in page.inner_text("main")
    navigate("Incidents")
    click("Add internal note")
    page.fill("textarea", "Internal test note")
    click("Save note")
    assert "Internal test note" in page.inner_text("main")
    navigate("Monitors")
    page.locator("button.tr").first.click()
    click("Simulate recovery")
    navigate("Team")
    navigate("Maintenance")
    navigate("Public status")
    click("Preview status page")
    check_layout()
    assert "Internal test note" not in page.inner_text("main")
    assert "All systems operational" in page.inner_text("main")
    click("Back to demo")
    assert not errors, errors
    page.close()
    print(f"Passed at {width}px")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch()
        for width in (1440, 1024, 390, 320):
            walkthrough(chromium, width)
        chromium.close()
