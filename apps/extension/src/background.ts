import { handleFetchStylesheet } from './fetch-stylesheet.js';
import { isRecord, type FetchStylesheetResponse } from './messages.js';
import { reapplySavedTheme } from './reapply.js';

// All listeners are registered synchronously at the top level so they are in
// place whenever the service worker is woken. No state lives in this module.

chrome.runtime.onInstalled.addListener((): void => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.runtime.onMessage.addListener(
  (message: unknown, sender, sendResponse: (response: FetchStylesheetResponse) => void): boolean => {
    if (!isRecord(message) || message['type'] !== 'fetch-stylesheet') return false;
    void (async (): Promise<void> => {
      sendResponse(await handleFetchStylesheet(message, sender));
    })();
    return true; // keep the channel open for the async reply
  },
);

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab): void => {
  void (async (): Promise<void> => {
    try {
      await reapplySavedTheme(tabId, changeInfo.status, tab.url);
    } catch (error) {
      console.warn('Right Label: could not re-apply the saved theme', error);
    }
  })();
});
