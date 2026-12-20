/** @type {import('next').NextConfig} */
const nextConfig = {
  // Dockerfile bật biến này để build ra bản gọn, tự chạy được bằng `node server.js`.
  output: process.env.NEXT_STATIC ? "export" : process.env.NEXT_STANDALONE ? "standalone" : undefined,
};

export default nextConfig;
