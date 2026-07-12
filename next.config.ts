import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Both packages ship native binaries (Prisma's query engine, onnxruntime-node
  // used by transformers.js) that must not be bundled by the compiler.
  serverExternalPackages: ["@prisma/client", "@huggingface/transformers"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
