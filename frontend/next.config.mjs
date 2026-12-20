// NEXT_STATIC: xuất web tĩnh để đưa lên Cloudflare, khi đó bỏ các API giả (route.mock.ts) vì chúng cần máy chủ.
const isStatic = Boolean(process.env.NEXT_STATIC);

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: isStatic ? "export" : process.env.NEXT_STANDALONE ? "standalone" : undefined,
  pageExtensions: isStatic ? ["tsx", "ts"] : ["tsx", "ts", "mock.ts"],
};

export default nextConfig;
