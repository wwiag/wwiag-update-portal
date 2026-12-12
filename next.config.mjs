/** @type {import('next').NextConfig} */
const nextConfig = {
  // tests/run-local.sh builds into its own folder so it never collides
  // with `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};
export default nextConfig;
