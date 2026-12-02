/** Watches the host for stylesheet and favicon changes. Never throws into the host. */

export interface ObserveCallbacks {
  /** Nodes the runtime added itself; their mutations are ignored. */
  readonly isOwn: (node: Node) => boolean;
  /** A stylesheet was added, removed, loaded or edited. Coalesced. */
  readonly onStyles: () => void;
  /** A `<link>` changed: the favicon may need re-asserting. Immediate. */
  readonly onLinks: () => void;
}

type Cancel = () => void;

/** Runs `task` once, when the page is idle. */
function whenIdle(task: () => void): Cancel {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(task, { timeout: 250 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(task, 50);
  return () => clearTimeout(id);
}

function guarded(task: () => void): void {
  try {
    task();
  } catch {
    // Theming must never break the host.
  }
}

/** Starts observing; returns a function that stops it. */
export function observeHost(root: Document, callbacks: ObserveCallbacks): Cancel {
  let cancel: Cancel | null = null;
  const schedule = (): void => {
    cancel ??= whenIdle(() => {
      cancel = null;
      guarded(callbacks.onStyles);
    });
  };

  const onMutations = (records: readonly MutationRecord[]): void => {
    let styles = false;
    let links = false;
    for (const { type, target, addedNodes, removedNodes } of records) {
      if (callbacks.isOwn(target)) continue;
      if (type === 'attributes') {
        links ||= target.nodeName === 'LINK';
      } else if (target.nodeName === 'STYLE') {
        styles = true;
      } else {
        for (const node of [...addedNodes, ...removedNodes]) {
          if (callbacks.isOwn(node)) continue;
          const name = node.nodeName;
          if (name === 'STYLE') styles = true;
          else if (name === 'LINK') links = true;
          else if (node.nodeType === 1 && (node as Element).querySelector('style,link')) styles = links = true;
        }
      }
    }
    if (links) guarded(callbacks.onLinks);
    if (styles || links) schedule();
  };
  const observer = new MutationObserver((records) => guarded(() => onMutations(records)));
  observer.observe(root.documentElement ?? root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['href', 'rel', 'media', 'disabled'],
  });

  // A new <link rel=stylesheet> has no rules until it loads; `load` does not bubble.
  const onLoad = (event: Event): void => {
    if ((event.target as Node | null)?.nodeName === 'LINK') schedule();
  };
  root.addEventListener('load', onLoad, true);

  return () => {
    observer.disconnect();
    root.removeEventListener('load', onLoad, true);
    cancel?.();
    cancel = null;
  };
}
