import { errorText, isContentMessage, type ContentMessage, type PanelMessage } from './messages.js';

/**
 * Messaging client for the content script in one tab. Never rejects: a
 * missing receiver, a closed tab or a malformed reply all come back as a
 * `ContentMessage` of type 'error'.
 */
export async function sendToTab(tabId: number, message: PanelMessage): Promise<ContentMessage> {
  try {
    const reply: unknown = await chrome.tabs.sendMessage(tabId, message);
    if (isContentMessage(reply)) return reply;
    return { type: 'error', message: 'The page sent an unexpected reply.' };
  } catch (error) {
    return { type: 'error', message: errorText(error) };
  }
}

export type InjectResult = { readonly ok: true } | { readonly ok: false; readonly message: string };

async function isContentScriptAlive(tabId: number): Promise<boolean> {
  const reply = await sendToTab(tabId, { type: 'ping' });
  return reply.type === 'pong';
}

/**
 * Makes sure `content.js` is running in the tab's top frame. Idempotent: a
 * live script answers the ping and is left alone, and the script itself
 * refuses to install twice if two callers race. Fails (without throwing)
 * when the extension has no access to the page.
 */
export async function ensureContentScript(tabId: number): Promise<InjectResult> {
  if (await isContentScriptAlive(tabId)) return { ok: true };
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  } catch (error) {
    return { ok: false, message: errorText(error) };
  }
  if (await isContentScriptAlive(tabId)) return { ok: true };
  return { ok: false, message: 'The page did not respond after injection.' };
}
