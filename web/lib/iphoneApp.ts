// Commonplace's iPhone app (ios/) shows this web client in a web view and says so in its user
// agent. Screens that talk about the home-screen app or the Shortcut use this to say the right thing.

export const inIPhoneApp = (): boolean => /\bCommonplaceApp\//.test(navigator.userAgent);

/** The Mac or iPhone app can show folders on the device (ios/Local/LocalFolders.swift): it says
 *  so before the page runs. */
export const hasLocalFolders = (): boolean => (window as any).cpLocalFolders === true;
/** What the device is called on screen. */
export const deviceName = (): string => (/iPad/.test(navigator.userAgent) ? "iPad" : /iPhone/.test(navigator.userAgent) ? "iPhone" : "Mac");
/** Leave the server's library for the folders on this device (the app takes the link). */
export const openLocalFolders = (): void => void (location.href = "commonplace://folders");
