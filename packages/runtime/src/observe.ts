/** Watches the host for stylesheet and logo changes. Never throws into the host. */

export interface ObserveCallbacks {
  /** Nodes the runtime added itself; their mutations are ignored. */
  readonly isOwn: (node: Node) => boolean;
  /**
   * A stylesheet was added, removed, loaded or edited, or a host sheet's rule
   * count changed. Coalesced.
   */
  readonly onStyles: () => void;
  /**
   * The host's sheets (never the runtime's own). After any host mutation their
   * rule counts are compared, when idle, with the last ones seen: CSS-in-JS
   * (`insertRule`, constructed sheets) changes the CSSOM without touching the
   * DOM, but always alongside the render that needs the new rules. An edit
   * that keeps every count (JSS `rule.style.setProperty`, an insert inside a
   * grouping rule) waits for the next count change or stylesheet event.
   */
  readonly sheets: () => ReadonlyArray<{ readonly cssRules: ArrayLike<unknown> }>;
  /**
   * A `<link>` or `<img>` was added or changed: a favicon or logo may need
   * its attributes re-asserted. Immediate, so a re-rendered logo is fixed
   * before the next paint.
   */
  readonly onLogos: () => void;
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
  let forced = false;
  const counts = (): string =>
    callbacks
      .sheets()
      .map((sheet) => {
        try {
          return sheet.cssRules.length;
        } catch {
          return -1;
        }
      })
      .join();
  let seen = counts();
  /** `force`: a known stylesheet change; otherwise only a changed rule count re-renders. */
  const schedule = (force: boolean): void => {
    forced ||= force;
    cancel ??= whenIdle(() => {
      cancel = null;
      guarded(() => {
        const now = counts();
        if (forced || now !== seen) callbacks.onStyles();
        forced = false;
        seen = now;
      });
    });
  };

  const onMutations = (records: readonly MutationRecord[]): void => {
    let styles = false;
    let logos = false;
    let host = false;
    for (const { type, target, addedNodes, removedNodes } of records) {
      if (callbacks.isOwn(target)) continue;
      host = true;
      if (type === 'attributes') {
        if (target.nodeName === 'LINK') styles = logos = true;
      } else if (target.nodeName === 'STYLE') {
        styles = true;
      } else {
        for (const node of [...addedNodes, ...removedNodes]) {
          if (callbacks.isOwn(node)) continue;
          const name = node.nodeName;
          if (name === 'STYLE') styles = true;
          else if (name === 'LINK') styles = logos = true;
          else if (name === 'IMG') logos = true;
          else if (node.nodeType === 1) {
            styles ||= !!(node as Element).querySelector('style,link');
            logos ||= !!(node as Element).querySelector('link,img');
          }
        }
      }
    }
    if (logos) guarded(callbacks.onLogos);
    if (host) schedule(styles);
  };
  const observer = new MutationObserver((records) => guarded(() => onMutations(records)));
  observer.observe(root.documentElement ?? root, {
    childList: true,
    subtree: true,
    attributes: true,
    // `class`: a CSS-in-JS re-render may only swap class names (and insert rules).
    attributeFilter: ['href', 'rel', 'media', 'disabled', 'class'],
  });

  // A new <link rel=stylesheet> has no rules until it loads; `load` does not bubble.
  const onLoad = (event: Event): void => {
    if ((event.target as Node | null)?.nodeName === 'LINK') schedule(true);
  };
  root.addEventListener('load', onLoad, true);

  return () => {
    observer.disconnect();
    root.removeEventListener('load', onLoad, true);
    cancel?.();
    cancel = null;
  };
}
