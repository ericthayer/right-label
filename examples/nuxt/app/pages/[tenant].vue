<script setup lang="ts">
import { findTenant } from '#shared/tenants';

definePageMeta({
  validate: (route) => findTenant(route.params.tenant) !== undefined,
});

const route = useRoute();
const tenant = computed(() => findTenant(route.params.tenant));
</script>

<template>
  <main>
    <h1>{{ tenant?.label }} workspace</h1>
    <p v-if="tenant?.spec">
      This page is branded with the tenant’s theme from its first frame: the server renders the colours and logo, then
      the runtime takes over and updates them in place when you switch workspace.
    </p>
    <p v-else>This workspace has no theme, so it shows the vendor’s own brand.</p>
    <button type="button" class="button">Create project</button>
  </main>
</template>
