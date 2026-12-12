import type { NextConfig } from 'next';

const config: NextConfig = {
  // Every workspace lives under /<tenant>; the bare origin opens the vendor's own.
  redirects: async () => [{ source: '/', destination: '/northwind', permanent: false }],
};

export default config;
