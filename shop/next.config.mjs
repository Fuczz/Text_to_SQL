// NEXT_STATIC: xuất web tĩnh để đưa lên Cloudflare; các chuyển hướng dưới đây khi đó do scripts/deploy_web.py ghi vào _redirects.
const isStatic = Boolean(process.env.NEXT_STATIC);
const seller = process.env.NEXT_PUBLIC_SELLER_URL ?? "http://localhost:3003";

const redirects = async () => [
  { source: "/quan-ly", destination: process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3002", permanent: false },
  // Kênh người bán đã thành web riêng
  { source: "/kenh-nguoi-ban", destination: seller, permanent: false },
  { source: "/kenh-nguoi-ban/phieu", destination: `${seller}/phieu`, permanent: false },
  // Địa chỉ kiểu cũ, có thể đã được lưu hoặc gửi đi
  { source: "/san-pham/:id(\\d+)", destination: "/san-pham?id=:id", permanent: true },
  { source: "/cua-hang/:id(\\d+)", destination: "/cua-hang?id=:id", permanent: true },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(isStatic ? {} : { redirects }),
  output: isStatic ? "export" : process.env.NEXT_STANDALONE ? "standalone" : undefined,
};

export default nextConfig;
