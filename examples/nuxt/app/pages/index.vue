<script setup lang="ts">
// Every workspace lives under /<tenant>; the bare origin opens the vendor's own.
await navigateTo('/northwind', { redirectCode: 302 });
</script>

<template>
  <main />
</template>
