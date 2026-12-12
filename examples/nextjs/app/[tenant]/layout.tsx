import { SERVER_STYLE_ATTRIBUTE, renderThemeCss } from '@right-label/server';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { TENANTS, findTenant } from '../../lib/tenants';
import tokenMap from '../../public/token-map.json';
import { RightLabelTheme } from './right-label-theme';
import '../globals.css';

// One static page per known tenant; any other path is a 404.
export const dynamicParams = false;
export function generateStaticParams(): { tenant: string }[] {
  return TENANTS.map(({ slug }) => ({ tenant: slug }));
}

export const metadata: Metadata = { title: 'Right Label with Next.js' };

interface Props {
  readonly children: ReactNode;
  readonly params: Promise<{ tenant: string }>;
}

export default async function TenantLayout({ children, params }: Props) {
  const { tenant: slug } = await params;
  const tenant = findTenant(slug);
  if (!tenant) notFound();

  // Flash-free first paint: the tenant's colours and header logo are in the
  // HTML itself. renderThemeCss returns '' when there is nothing to override.
  const css = tenant.theme ? renderThemeCss(tenant.theme, tokenMap) : '';

  return (
    <html lang="en">
      <head>
        {css ? <style {...{ [SERVER_STYLE_ATTRIBUTE]: '' }} dangerouslySetInnerHTML={{ __html: css }} /> : null}
      </head>
      <body>
        <header>
          {/* The header logo slot in token-map.json: `img.logo` inside <header>. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="logo" src="/logo.svg" alt="Northwind" width={120} height={32} />
          <nav aria-label="Workspaces">
            <ul>
              {TENANTS.map(({ slug: other, label }) => (
                <li key={other}>
                  {/* A plain link: switching tenant is a full page load, as it is in a real product. */}
                  <a href={`/${other}`} aria-current={other === slug ? 'page' : undefined}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        {children}
        {/* The runtime adopts the server style, then keeps the theme on through re-renders. */}
        {tenant.theme ? <RightLabelTheme src={`/themes/${slug}.json`} tokenMap="/token-map.json" /> : null}
      </body>
    </html>
  );
}
