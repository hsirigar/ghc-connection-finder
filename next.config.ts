import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Both packages ship native binaries (Prisma's query engine, onnxruntime-node
  // used by transformers.js) that must not be bundled by the compiler.
  serverExternalPackages: ["@prisma/client", "@huggingface/transformers"],
};

export default nextConfig;
