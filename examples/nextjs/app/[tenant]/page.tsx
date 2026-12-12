import { findTenant } from '../../lib/tenants';

export default async function WorkspacePage({ params }: { params: Promise<{ tenant: string }> }) {
  const { tenant: slug } = await params;
  const tenant = findTenant(slug);

  return (
    <main>
      <h1>{tenant?.label} workspace</h1>
      <p>
        {tenant?.theme
          ? 'This page is branded with the tenant’s theme from its first frame: the server renders the colours and logo, then the runtime takes over.'
          : 'This workspace has no theme, so it shows the vendor’s own brand.'}
      </p>
      <button type="button" className="button">
        Create project
      </button>
    </main>
  );
}
