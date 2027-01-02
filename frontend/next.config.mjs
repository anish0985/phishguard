/** @type {import('next').NextConfig} */
const isGithubPages = process.env.GITHUB_PAGES === "true";
const isVercel = process.env.VERCEL === "1";

const nextConfig = {
  ...(isGithubPages
    ? {
        output: "export",
        basePath: "/phishguard",
        assetPrefix: "/phishguard/",
        trailingSlash: true,
      }
    : isVercel
      ? {}
      : {
          output: "standalone",
        }),
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
