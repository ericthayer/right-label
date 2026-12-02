import { detectTokenMap } from '@right-label/detect';
import { applyTheme } from '@right-label/runtime';
import { fetchStylesheetViaWorker, installContentScript } from './content-handler.js';

// Injected on demand with chrome.scripting.executeScript; safe to run twice.
installContentScript({
  document,
  detect: detectTokenMap,
  apply: applyTheme,
  fetchStylesheet: fetchStylesheetViaWorker,
});
