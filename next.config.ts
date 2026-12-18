import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const config: NextConfig = {
  serverExternalPackages: ["@prisma/client", "bcryptjs", "exceljs", "pdf-lib", "nodemailer"],
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The class room pages embed the Daily.co video call, which needs the camera and microphone.
      { source: "/meet/:path*", headers: [{ key: "Permissions-Policy", value: "camera=*, microphone=*, display-capture=*, fullscreen=*, geolocation=()" }] },
    ];
  },
  eslint: { ignoreDuringBuilds: true },
  // Class posts and the class marketplace were removed (user, 18 Dec): old links go home.
  async redirects() {
    return [
      { source: "/classes", destination: "/", permanent: false },
      { source: "/classes/:id", destination: "/", permanent: false },
      { source: "/t/posts", destination: "/t", permanent: false },
      { source: "/meet/:id", destination: "/", permanent: false }, // one segment only: /meet/demo/… and /meet/class/… stay
    ];
  },
};
export default config;
