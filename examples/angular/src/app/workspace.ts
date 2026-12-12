import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Branding } from './branding';
import { findTenant, TENANTS } from './tenants';

@Component({
  selector: 'app-workspace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <header>
      <!-- The header logo slot in token-map.json: img.logo inside <header>. -->
      <img class="logo" src="/logo.svg" alt="Northwind" width="120" height="32" />
      <nav aria-label="Workspaces">
        <ul>
          @for (item of tenants; track item.slug) {
            <li>
              <a [routerLink]="['/', item.slug]" routerLinkActive ariaCurrentWhenActive="page">{{ item.label }}</a>
            </li>
          }
        </ul>
      </nav>
    </header>
    <main>
      <h1>{{ current()?.label }} workspace</h1>
      @if (current()?.spec) {
        <p>
          This page is branded with the tenant’s theme from its first frame: the prerendered HTML carries the colours
          and logo, then the runtime takes over and updates them in place when you switch workspace.
        </p>
      } @else {
        <p>This workspace has no theme, so it shows the vendor’s own brand.</p>
      }
      <button type="button" class="button">Create project</button>
    </main>
  `,
})
export class Workspace {
  /** The `:tenant` route parameter (withComponentInputBinding). */
  readonly tenant = input.required<string>();

  protected readonly tenants = TENANTS;
  protected readonly current = computed(() => findTenant(this.tenant()));

  constructor() {
    // The router reuses this component across tenants, so the theme follows the signal.
    const branding = inject(Branding);
    effect(() => branding.show(this.current()?.spec ?? null));
  }
}
