import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ['pg', 'sharp', '@resvg/resvg-js', 'satori'],
}

export default nextConfig
