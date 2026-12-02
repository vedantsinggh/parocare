import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The repository's own AGENTS.md is the contributor guide.
  agentRules: false,
  transpilePackages: ['@parocare/ui', '@parocare/api', '@parocare/auth', '@parocare/permissions'],
};

export default nextConfig;
