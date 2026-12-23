import Link from "next/link";
import ChatButton from "@/components/ChatButton";
import { ASSISTANT_URL, SELLER_URL } from "@/lib/shop";

const COLS: [string, [string, string][]][] = [
  [
    "Mua sắm",
    [
      ["/tim-kiem", "Tất cả sản phẩm"],
      ["/tim-kiem?sale=1&sort=giam_gia", "Đang giảm giá"],
      ["/tim-kiem?mall=1", "Chợ Mây Mall"],
      ["/don-hang", "Đơn mua"],
    ],
  ],
  [
    "Bán hàng",
    [
      ["/mo-cua-hang", "Mở cửa hàng"],
      [SELLER_URL, "Kênh người bán"],
    ],
  ],
  ["Dữ liệu", [[ASSISTANT_URL, "Trợ lý hỏi dữ liệu bằng tiếng Việt"]]],
];

export default function Footer() {
  return (
    <footer className="border-t-3 border-brand bg-card">
      <div className="wrap grid gap-x-8 gap-y-7 py-9 sm:grid-cols-[2fr_1fr_1fr_1.3fr]">
        <div>
          <p className="font-logo text-2xl leading-7 font-bold text-brand">Chợ Mây</p>
          <p className="mt-1.5 max-w-md leading-6 text-muted">
            Đồ án Text-to-SQL. Tên, ảnh và mô tả sản phẩm là hàng có thật; giá chỉ để tham khảo. Cửa hàng, lịch sử đơn và đánh giá có sẵn là dữ liệu mô phỏng.
            Đặt hàng ở đây không mất tiền và không có hàng gửi về.
          </p>
          <Link href="/chinh-sach-quyen-rieng-tu" className="mt-2 inline-block text-muted underline underline-offset-2 hover:text-brand">
            Chính sách quyền riêng tư
          </Link>
        </div>
        {COLS.map(([title, links]) => (
          <ul key={title} className="space-y-2">
            <li className="font-semibold">{title}</li>
            {links.map(([href, label]) => (
              <li key={href}>
                <Link href={href} className="text-muted hover:text-brand">
                  {label}
                </Link>
              </li>
            ))}
            {title === "Mua sắm" && (
              <li>
                <ChatButton target={{ cskh: true }} className="text-muted hover:text-brand">
                  Chăm sóc khách hàng
                </ChatButton>
              </li>
            )}
          </ul>
        ))}
      </div>
    </footer>
  );
}
