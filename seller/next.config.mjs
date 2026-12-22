// NEXT_STATIC: xuất web tĩnh để đưa lên Cloudflare (scripts/deploy_web.py).
const isStatic = Boolean(process.env.NEXT_STATIC);

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: isStatic ? "export" : process.env.NEXT_STANDALONE ? "standalone" : undefined,
};

export default nextConfig;
