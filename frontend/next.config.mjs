/** @type {import('next').NextConfig} */
const isVercel = process.env.VERCEL === '1';

const nextConfig = {
  ...(isVercel ? {} : { output: 'standalone' }),
  env: {
    ...(isVercel && process.env.NEXT_PUBLIC_API_URL === undefined ? { NEXT_PUBLIC_API_URL: '' } : {}),
  },
  async rewrites() {
    if (isVercel) return [];
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    return [
      {
        source: '/api/:path*',
        destination: `${apiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
