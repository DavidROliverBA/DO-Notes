import XCTest

/// Typing in a note with the on-screen keyboard: the web view ends where the keyboard begins
/// (App/WebViewController.swift), so the page's bar sits on the keyboard, its Hide keyboard
/// button shows while the keyboard is up, and pressing it puts the keyboard away. Run by
/// scripts/ios-keyboard.ts after SignInTests, with a note to open; skipped otherwise.
final class KeyboardTests: XCTestCase {
    private func shot(_ name: String) {
        guard let dir = ProcessInfo.processInfo.environment["CP_SHOT_DIR"] else { return }
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
    }

    func testTheBarSitsOnTheKeyboard() throws {
        guard let link = ProcessInfo.processInfo.environment["CP_NOTE_LINK"], let url = URL(string: link) else { throw XCTSkip("run by scripts/ios-keyboard.ts") }
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        let web = app.webViews["commonplace-web"]
        XCTAssertTrue(web.waitForExistence(timeout: 20))
        app.open(url)
        let line = web.staticTexts["A line to tap into."]
        XCTAssertTrue(line.waitForExistence(timeout: 30), "the note should open")
        shot("1-note")
        line.tap()
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 10), "tapping the text should raise the keyboard")
        // With no keyboard on screen, the page has all of it.
        let screen = app.windows.firstMatch.frame
        // A simulator run without the Simulator app has a hardware keyboard connected, and iOS
        // keeps the on-screen one below the screen: there's then nothing more to check here.
        if keyboard.frame.minY >= screen.maxY - 1 {
            XCTAssertGreaterThan(web.frame.maxY, screen.maxY - 2, "with no keyboard on screen the page has all of it: \(web.frame)")
            throw XCTSkip("no on-screen keyboard here (a hardware keyboard is connected)")
        }
        // The keyboard's own keys: typeText types as a hardware keyboard does, and iOS puts the
        // on-screen keyboard away as soon as one is used.
        for key in ["h", "i"] {
            let k = keyboard.keys[key]
            XCTAssertTrue(k.waitForExistence(timeout: 5), "no \(key) key")
            k.tap()
        }
        sleep(2)
        shot("2-keyboard")
        let hide = web.buttons["Hide keyboard"]
        XCTAssertTrue(hide.waitForExistence(timeout: 5), "Hide keyboard shows while the keyboard is up")
        let indent = web.buttons["Indent"]
        XCTAssertTrue(indent.exists)
        // The bar is just above the keyboard: not under it, and not floating far above.
        let gap = keyboard.frame.minY - hide.frame.maxY
        XCTAssertGreaterThanOrEqual(gap, -1, "the bar is under the keyboard: \(hide.frame) vs \(keyboard.frame)")
        XCTAssertLessThan(gap, 70, "the bar isn't on the keyboard: \(hide.frame) vs \(keyboard.frame)")
        // The web view itself ends at the keyboard.
        XCTAssertLessThanOrEqual(web.frame.maxY, keyboard.frame.minY + 1, "the page runs under the keyboard: \(web.frame) vs \(keyboard.frame)")
        hide.tap()
        let gone = NSPredicate(format: "exists == false")
        expectation(for: gone, evaluatedWith: keyboard)
        waitForExpectations(timeout: 10)
        sleep(1)
        shot("3-after")
        XCTAssertGreaterThan(web.frame.maxY, screen.maxY - 2, "the page has the whole screen again")
    }
}
