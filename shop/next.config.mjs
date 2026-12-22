/** @type {import('next').NextConfig} */
const nextConfig = {
  // Dockerfile bật biến này để build ra bản gọn, tự chạy được bằng `node server.js`.
  // Quản lý sàn đã tách thành web riêng (thư mục admin/).
  redirects: async () => [{ source: "/quan-ly", destination: process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3002", permanent: false }],
  output: process.env.NEXT_STANDALONE ? "standalone" : undefined,
};

export default nextConfig;
