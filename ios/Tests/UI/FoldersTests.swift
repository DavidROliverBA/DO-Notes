import XCTest

/// Folders on this iPhone (Local/LocalFolders.swift): the app shows the standalone client from its
/// bundle, opens a folder through the app, follows a file another app changes or adds while the
/// note is open, and writes what's typed back to the file. Run by scripts/ios-folders.ts, which
/// builds the standalone client first; skipped otherwise. No server is needed.
final class FoldersTests: XCTestCase {
    private func shot(_ name: String) {
        guard let dir = ProcessInfo.processInfo.environment["CP_SHOT_DIR"] else { return }
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
    }

    func testAFolderOpensAndFollowsItsFiles() throws {
        guard ProcessInfo.processInfo.environment["CP_FOLDERS"] != nil else { throw XCTSkip("run by scripts/ios-folders.ts") }
        continueAfterFailure = false
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent("folders-\(UUID().uuidString)", isDirectory: true).appendingPathComponent("Field notes", isDirectory: true)
        try fm.createDirectory(at: dir.appendingPathComponent(".obsidian"), withIntermediateDirectories: true)
        let inbox = dir.appendingPathComponent("Inbox.md")
        try "# Inbox\n\nFirst line here.\n".write(to: inbox, atomically: true, encoding: .utf8)
        try "{}".write(to: dir.appendingPathComponent(".obsidian/app.json"), atomically: true, encoding: .utf8)

        let app = XCUIApplication()
        app.launchEnvironment["CP_TEST_FOLDER"] = dir.path
        app.launchArguments += ["-startInFolders", "YES"]
        app.launch()
        let web = app.webViews["commonplace-web"]
        XCTAssertTrue(web.waitForExistence(timeout: 20))
        let open = web.buttons["Open a folder"]
        XCTAssertTrue(open.waitForExistence(timeout: 20), "the app shows its folders page")
        XCTAssertTrue(web.buttons["Back to your library"].exists)
        shot("1-welcome")
        open.tap()
        let first = web.staticTexts["First line here."]
        XCTAssertTrue(first.waitForExistence(timeout: 20), "the folder's note opens")
        shot("2-note")

        // Another app changes the open note and adds one: both show without opening the folder again.
        sleep(2)
        try "# Inbox\n\nFirst line here.\n\nAdded by another app.\n".write(to: inbox, atomically: true, encoding: .utf8)
        try "# Arrived\n\nA new file.\n".write(to: dir.appendingPathComponent("Arrived.md"), atomically: true, encoding: .utf8)
        XCTAssertTrue(web.staticTexts["Added by another app."].waitForExistence(timeout: 15), "the open note follows its file")
        shot("3-followed")
        web.buttons["Files"].firstMatch.tap()
        XCTAssertTrue(web.staticTexts["Arrived"].waitForExistence(timeout: 15), "the new file is in the list")
        shot("4-list")
        web.staticTexts["Arrived"].tap()
        let fresh = web.staticTexts["A new file."]
        XCTAssertTrue(fresh.waitForExistence(timeout: 10))
        XCTAssertTrue(fresh.isHittable, "the note's text starts below the header, not under it")

        // Typing goes to the file.
        fresh.tap()
        app.typeText(" Typed on the phone.")
        let written = NSPredicate { _, _ in ((try? String(contentsOf: dir.appendingPathComponent("Arrived.md"), encoding: .utf8)) ?? "").contains("Typed on the phone.") }
        expectation(for: written, evaluatedWith: nil)
        waitForExpectations(timeout: 15)
        shot("5-typed")

        // Started again, the folder is open without asking.
        app.terminate()
        app.launch()
        let typed = web.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Typed on the phone.'")).firstMatch
        XCTAssertTrue(typed.waitForExistence(timeout: 30), "the folder opens again by itself, on the note it was on")
        shot("6-again")
    }
}
