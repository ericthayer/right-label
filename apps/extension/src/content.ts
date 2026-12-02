import type { PanelMessage } from './messages.js';

chrome.runtime.onMessage.addListener((message: PanelMessage): undefined => {
  // Wired to detect/runtime in the extension workstream.
  void message;
  return undefined;
});
