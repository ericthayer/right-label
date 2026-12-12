'use client';

import type { RightLabelThemeElement } from '@right-label/runtime';
import { useEffect, useRef, type DetailedHTMLProps, type HTMLAttributes } from 'react';

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'right-label-theme': DetailedHTMLProps<HTMLAttributes<RightLabelThemeElement>, RightLabelThemeElement> & {
        src?: string;
        'token-map'?: string;
        nonce?: string;
      };
    }
  }
}

interface Props {
  /** URL of the tenant's ThemeSpec JSON. */
  readonly src: string;
  /** URL of the pinned TokenMap: the same map the server rendered with. */
  readonly tokenMap: string;
}

/**
 * `<right-label-theme>` in React 19, which renders custom elements and their
 * attributes natively. The element is defined after hydration, so the server
 * markup and the first client render match.
 *
 * The runtime is imported in the effect so it loads on demand. A static import
 * at the top would also be safe while Next renders this client component on
 * the server; only `defineThemeElement()` needs the browser.
 */
export function RightLabelTheme({ src, tokenMap }: Props) {
  const ref = useRef<RightLabelThemeElement>(null);

  useEffect(() => {
    const element = ref.current;
    const onError = (event: Event) => console.error('Right Label:', (event as CustomEvent<unknown>).detail);
    element?.addEventListener('theme-error', onError);
    void import('@right-label/runtime').then(({ defineThemeElement }) => defineThemeElement());
    return () => element?.removeEventListener('theme-error', onError);
  }, []);

  return <right-label-theme ref={ref} src={src} token-map={tokenMap} />;
}
