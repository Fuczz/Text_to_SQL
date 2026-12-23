import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Chính sách quyền riêng tư | Chợ Mây",
  description: "Chợ Mây lưu dữ liệu gì, dùng để làm gì, gửi cho ai và cách yêu cầu xóa.",
};

// Trang này phải đúng với những gì hệ thống đang làm. Đổi dữ liệu được lưu, hoặc đổi nơi nhận dữ liệu, thì sửa ở đây.
const UPDATED = "23/12/2026";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const List = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-1.5 pl-5">{children}</ul>;

export default function PrivacyPage() {
  return (
    <article className="card mx-auto w-full max-w-190 space-y-7 p-5 leading-7 sm:p-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Chính sách quyền riêng tư</h1>
        <p className="text-muted">Cập nhật ngày {UPDATED}</p>
        <p>
          Chợ Mây là đồ án của sinh viên, mô phỏng một sàn mua sắm có trợ lý hỏi dữ liệu bằng tiếng Việt. Chính sách này áp dụng cho cả bốn web dùng chung một tài
          khoản: Chợ Mây, Kênh người bán, Trợ lý hỏi dữ liệu và Quản trị sàn. Đây là sàn mô phỏng, nên bạn không cần nhập địa chỉ hay số điện thoại thật.
        </p>
      </header>

      <Part title="Dữ liệu nhận từ Google">
        <p>Khi bạn chọn đăng nhập bằng Google, chúng tôi nhận họ tên, địa chỉ email, ảnh đại diện và mã tài khoản Google của bạn.</p>
        <List>
          <li>Dữ liệu này chỉ dùng để tạo tài khoản, đăng nhập và hiển thị tên của bạn.</li>
          <li>Chúng tôi không nhận mật khẩu Google, và không đọc được Gmail, Drive, danh bạ hay lịch của bạn.</li>
          <li>Chúng tôi không bán dữ liệu này và không dùng nó để quảng cáo.</li>
        </List>
      </Part>

      <Part title="Dữ liệu khác được lưu">
        <List>
          <li>Tài khoản: họ tên, email và vai trò. Mật khẩu do Supabase lưu ở dạng băm, chúng tôi không xem được.</li>
          <li>Mua hàng: người nhận, số điện thoại, địa chỉ, đơn hàng, đánh giá và yêu cầu trả hàng. Chúng tôi không thu số thẻ.</li>
          <li>Tin nhắn với cửa hàng và với chăm sóc khách hàng.</li>
          <li>Trợ lý hỏi dữ liệu: câu hỏi, câu truy vấn, câu trả lời, đánh giá đúng sai và các mục bạn đã ghim hoặc lưu.</li>
          <li>Telegram: mã cuộc trò chuyện, nếu bạn tự nối bot với tài khoản.</li>
          <li>Trên trình duyệt của bạn: phiên đăng nhập, giỏ hàng, món đã thích và từ khóa đã tìm.</li>
        </List>
      </Part>

      <Part title="Ai xem được">
        <List>
          <li>Cửa hàng bạn mua xem được đơn, thông tin giao hàng của đơn đó và tin nhắn bạn gửi cho họ.</li>
          <li>Quản trị viên xem được tài khoản, đơn hàng, câu hỏi gửi trợ lý và tin nhắn gửi chăm sóc khách hàng để vận hành và xử lý sự cố.</li>
          <li>Đánh giá sản phẩm hiện công khai trên web.</li>
        </List>
      </Part>

      <Part title="Bên thứ ba xử lý dữ liệu">
        <List>
          <li>Supabase: đăng nhập và cơ sở dữ liệu. Render và Cloudflare: chạy máy chủ và các web.</li>
          <li>
            Google Gemini, OpenAI hoặc OpenRouter: nhận câu bạn hỏi trợ lý để viết câu truy vấn. Khi bạn nhắn chăm sóc khách hàng, AI nhận tin nhắn, tên hiển thị và
            thông tin vài đơn gần nhất. Hệ thống không tự gửi kèm email, số điện thoại hay địa chỉ của bạn.
          </li>
          <li>Tùy gói dịch vụ, nhà cung cấp AI có thể dùng nội dung nhận được để cải thiện sản phẩm. Vì vậy đừng gõ thông tin riêng tư vào câu hỏi hoặc tin nhắn.</li>
          <li>Telegram: nhận câu hỏi và câu trả lời, nếu bạn dùng bot.</li>
          <li>Nhập bằng giọng nói: trình duyệt có thể gửi âm thanh tới nhà cung cấp trình duyệt để chuyển thành chữ.</li>
        </List>
      </Part>

      <Part title="Lưu trong bao lâu">
        <p>
          Dữ liệu được giữ trong thời gian đồ án còn hoạt động hoặc tới khi bạn yêu cầu xóa. Khi bạn xóa lịch sử hỏi đáp, câu trả lời đã lưu bị xóa và câu hỏi không
          còn hiện với bạn, nhưng câu hỏi vẫn nằm trong nhật ký kiểm tra của quản trị viên.
        </p>
      </Part>

      <Part title="Quyền của bạn">
        <List>
          <li>Xem và sửa thông tin của mình ở trang Tài khoản.</li>
          <li>Ngắt kết nối Telegram bất cứ lúc nào bằng lệnh /huy.</li>
          <li>
            Gỡ quyền đăng nhập bằng Google tại{" "}
            <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer" className="text-brand underline underline-offset-2">
              trang kết nối của tài khoản Google
            </a>
            . Việc này không tự xóa dữ liệu đã lưu ở Chợ Mây.
          </li>
          <li>Yêu cầu xóa tài khoản và dữ liệu. Một số đơn hàng và nhật ký có thể được giữ lại sau khi đã tách khỏi tài khoản của bạn.</li>
        </List>
      </Part>

      <Part title="Liên hệ">
        <p>
          Để hỏi về dữ liệu của mình hoặc yêu cầu xóa, hãy bấm Chăm sóc khách hàng ở cuối trang, hoặc gửi thư tới email hỗ trợ hiện trên màn hình đăng nhập Google của
          Chợ Mây.
        </p>
      </Part>
    </article>
  );
}
