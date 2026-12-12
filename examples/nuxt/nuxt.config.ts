export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  css: ['~/assets/main.css'],
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Right Label with Nuxt',
    },
  },
  typescript: {
    strict: true,
    typeCheck: false,
  },
});
