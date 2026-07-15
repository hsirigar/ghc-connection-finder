import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These ship native/bundled engines (Prisma query engine, transformers.js
  // onnxruntime, unpdf's pdf.js) that must not go through the compiler bundler.
  serverExternalPackages: ["@prisma/client", "@huggingface/transformers", "unpdf"],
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
