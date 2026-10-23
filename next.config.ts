import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These ship native/bundled engines (Prisma query engine, transformers.js
  // onnxruntime, unpdf's pdf.js) that must not go through the compiler bundler.
  serverExternalPackages: ["@prisma/client", "@huggingface/transformers", "unpdf"],
  // GHC 26 was cancelled and the app went general (devlog Phase 45). The
  // GHC-only pages are unlinked, not deleted; these keep every old link,
  // emailed or bookmarked, landing somewhere useful. Temporary (307) so a
  // future per-event catalog can reclaim the paths. /c/<slug> is never
  // listed here: printed QR codes point at it.
  async redirects() {
    return [
      { source: "/matches/:token", destination: "/people/:token", permanent: false },
      { source: "/plan/:token", destination: "/people/:token", permanent: false },
      { source: "/attend", destination: "/card", permanent: false },
      { source: "/other", destination: "/card", permanent: false },
      { source: "/speak", destination: "/", permanent: false },
      { source: "/speaker/:token", destination: "/", permanent: false },
      { source: "/company", destination: "/", permanent: false },
      { source: "/event", destination: "/", permanent: false },
      { source: "/directory/:path*", destination: "/", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // microphone allowed for same-origin (voice dictation on the people
          // pages); camera/geolocation stay off (unused).
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
