const api = process.env.OPENBOT_API_URL ?? 'http://127.0.0.1:3100';

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@openbot/ui', '@openbot/shared'],
  async rewrites() {
    return [
      { source: '/api/auth/:path*', destination: `${api}/api/auth/:path*` },
      { source: '/api/v1/:path*', destination: `${api}/api/v1/:path*` },
      { source: '/health-proxy', destination: `${api}/health` },
    ];
  },
};

export default nextConfig;
