import type { NextConfig } from "next";

// O app é 100% estático: toda regra e permissão vive no Supabase.
const nextConfig: NextConfig = {
  output: "export",
  // 127.0.0.1 e localhost guardam logins separados: dá para testar duas pessoas no mesmo navegador
  devIndicators: false,
  allowedDevOrigins: ["127.0.0.1"],
  turbopack: {
    root: __dirname,
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
