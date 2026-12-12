<script setup lang="ts">
import type { ThemeSpec } from '@right-label/core';
import type { ThemeHandle } from '@right-label/runtime';
import { TENANTS, findTenant, tokenMap } from '#shared/tenants';

const route = useRoute();
const tenant = computed(() => findTenant(route.params.tenant));

// One theme for the whole app: applied once, then updated in place as the
// user moves between workspaces, and removed for a workspace without a theme.
// Calls are chained so a fast switch never applies two themes at once.
let handle: Promise<ThemeHandle | null> = Promise.resolve(null);

function show(spec: ThemeSpec | null): void {
  handle = handle
    .then(async (current) => {
      if (!spec) {
        current?.remove();
        return null;
      }
      if (current) {
        current.update(spec);
        return current;
      }
      // Imported here so it loads on demand. A static import would also be
      // safe while app.vue renders on the server; only applyTheme needs the browser.
      const { applyTheme } = await import('@right-label/runtime');
      return applyTheme(spec, { tokenMap });
    })
    .catch((error: unknown) => {
      console.error('Right Label:', error);
      return null;
    });
}

onMounted(() => {
  watch(() => tenant.value?.spec ?? null, show, { immediate: true });
});
onBeforeUnmount(() => show(null));
</script>

<template>
  <header>
    <!-- The header logo slot in token-map.json: `img.logo` inside <header>. -->
    <img class="logo" src="/logo.svg" alt="Northwind" width="120" height="32" />
    <nav aria-label="Workspaces">
      <ul>
        <li v-for="item in TENANTS" :key="item.slug">
          <NuxtLink :to="`/${item.slug}`">{{ item.label }}</NuxtLink>
        </li>
      </ul>
    </nav>
  </header>
  <NuxtPage />
</template>
