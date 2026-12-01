import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ── Native module support (better-sqlite3 for local dev) ──────────────
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3"],

  // ── Image optimization ─────────────────────────────────────────────────
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "**.public.blob.vercel-storage.com" },
      { protocol: "https", hostname: "xlfbzrrozsazdzemurmh.supabase.co" },
    ],
  },

  // ── SEO & Routing ──────────────────────────────────────────────────────
  trailingSlash: false,
  async redirects() {
    return [
      {
        source: '/home',
        destination: '/',
        permanent: true,
      },
      {
        source: '/index.html',
        destination: '/',
        permanent: true,
      },
      {
        source: '/about-us',
        destination: '/about',
        permanent: true,
      },
      {
        source: '/contact-us',
        destination: '/contact',
        permanent: true,
      }
    ];
  },

  // ── Turbopack (Next.js 16 default) ────────────────────────────────────
  async headers() {
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.google.com https://www.gstatic.com https://www.googletagmanager.com https://va.vercel-scripts.com https://*.vercel-insights.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https://fonts.gstatic.com",
      "connect-src 'self' https://api.maptiler.com https://*.tile.openstreetmap.org https://nominatim.openstreetmap.org https://router.project-osrm.org https://routing.openstreetmap.de https://www.google.com https://recaptchaenterprise.googleapis.com https://www.google-analytics.com https://www.googletagmanager.com https://va.vercel-scripts.com https://*.vercel-insights.com",
      "frame-src 'self' https://calendar.google.com https://www.google.com https://recaptcha.google.com",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join("; ");

    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(self)",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
  },

  turbopack: {},

  // ── Webpack: exclude native modules from server bundle ────────────────
  webpack(config, { isServer }) {
    if (isServer) {
      // Don't bundle native addons — let Node.js require them directly
      config.externals = [
        ...(Array.isArray(config.externals) ? config.externals : [config.externals].filter(Boolean)),
        "better-sqlite3",
        "@prisma/adapter-better-sqlite3",
      ];
    }
    return config;
  },

  // Limit build workers to prevent database connection limits
  experimental: {
    cpus: 2,
    workerThreads: false,
  },
};

export default nextConfig;
