// The key that goes with shortcuts: ⌘ on a Mac, Ctrl elsewhere. CodeMirror's `Mod-` bindings and
// the app's own shortcuts (metaKey || ctrlKey) take either, so the browser suites run on Linux CI.
export const MOD = process.platform === "darwin" ? "Meta" : "Control";
