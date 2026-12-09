import type { NextConfig } from "next";

const NEXT_CONFIG: NextConfig = {
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["lucide-react", "date-fns", "lodash"],
  },
};

export default NEXT_CONFIG;
