"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import Assistant from "@/components/Assistant";
import Icon from "@/components/Icon";
import { Failed } from "@/components/Basics";
import { QUESTIONS, SECTIONS } from "@/components/seller/common";
import CustomersTab from "@/components/seller/Customers";
import MessagesTab, { getStoreUnread } from "@/components/seller/Messages";
import Dashboard from "@/components/seller/Dashboard";
import OrdersTab from "@/components/seller/Orders";
import ProductsTab, { type Editing } from "@/components/seller/Products";
import ReportTab from "@/components/seller/Report";
import ReturnsTab from "@/components/seller/Returns";
import ReviewsTab from "@/components/seller/Reviews";
import StoreTab from "@/components/seller/Store";
import VouchersTab from "@/components/seller/Vouchers";
import Workspace, { useSection, WorkBar } from "@/components/Workspace";
import { useLive } from "@/lib/live";
import { refreshAccount, useAccount } from "@/lib/account";
import { ADMIN_URL, getSellerSummary, ROLE_LABEL, SHOP_URL, type Account } from "@/lib/shop";
import { useKept, useLoad } from "@/lib/use-load";

function Seller({ a }: { a: Account }) {
  const [at, go] = useSection(SECTIONS);
  const { data, error, retry } = useLoad(`summary${at}`, getSellerSummary);
  const s = useKept(data);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState<{ text: string } | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [unread, setUnread] = useState(0);
  const recountChat = useCallback(() => {
    getStoreUnread().then(
      (r) => setUnread(r.so),
      () => setUnread(0), // máy chủ chưa có tin nhắn (chưa chạy migration 010): không hiện số
    );
  }, []);
  useEffect(() => {
    recountChat();
    const timer = setInterval(() => document.visibilityState === "visible" && recountChat(), 30000);
    return () => clearInterval(timer);
  }, [recountChat]);
  useLive((e) => e.type === "thread" && recountChat()); // khách vừa nhắn: số trên menu đổi ngay
  return (
    <>
      <Workspace
        name="Kênh người bán"
        owner={
          <>
            <p className="truncate text-base font-bold">{a.ten_cua_hang}</p>
            <p className="text-xs text-muted">
              {s?.so_sao_tb != null && `${s.so_sao_tb.toLocaleString("vi-VN")} / 5 sao, `}
              <Link href={`${SHOP_URL}/cua-hang?id=${a.cua_hang_id}`} className="underline hover:text-brand">
                xem cửa hàng
              </Link>
            </p>
          </>
        }
        at={at}
        go={go}
        items={[
          { key: "tong-quan", label: "Tổng quan", icon: "home" },
          { key: "tin-nhan", label: "Tin nhắn", icon: "chat", count: unread },
          { key: "don-hang", label: "Đơn hàng", icon: "truck", count: s?.cho_xac_nhan },
          { key: "tra-hang", label: "Trả hàng", icon: "undo", count: s?.tra_hang_cho },
          { key: "san-pham", label: "Sản phẩm", icon: "box" },
          { key: "ma-giam-gia", label: "Mã giảm giá", icon: "ticket" },
          { key: "danh-gia", label: "Đánh giá", icon: "chat" },
          { key: "khach-hang", label: "Khách hàng", icon: "users" },
          { key: "bao-cao", label: "Báo cáo", icon: "chart" },
          { key: "cua-hang", label: "Thiết lập cửa hàng", icon: "store" },
        ]}
        action={
          at === "san-pham" && (
            <button onClick={() => setEditing("new")} className="btn btn-brand">
              <Icon name="plus" size={17} /> Thêm sản phẩm
            </button>
          )
        }
      >
        {at === "tin-nhan" && <MessagesTab onRead={recountChat} />}
        {at === "don-hang" && <OrdersTab onChange={retry} />}
        {at === "tra-hang" && <ReturnsTab onChange={retry} />}
        {at === "san-pham" && <ProductsTab editing={editing} setEditing={setEditing} />}
        {at === "ma-giam-gia" && <VouchersTab />}
        {at === "danh-gia" && <ReviewsTab />}
        {at === "khach-hang" && <CustomersTab />}
        {at === "bao-cao" && <ReportTab />}
        {at === "cua-hang" && <StoreTab />}
        {at === "tong-quan" &&
          (error ? (
            <Failed message={error.message} onRetry={retry} />
          ) : !s ? (
            <div aria-label="Đang tải" className="space-y-4">
              <div className="skeleton h-24" />
              <div className="skeleton h-96" />
            </div>
          ) : (
            <Dashboard
              s={s}
              go={go}
              ask={(text) => {
                setQuestion({ text });
                setAsking(true);
              }}
            />
          ))}
      </Workspace>
      <Assistant open={asking} setOpen={setAsking} question={question} scope={`Dữ liệu của ${a.ten_cua_hang ?? "cửa hàng bạn"}`} suggestions={QUESTIONS} />
    </>
  );
}

const STEPS: [string, string][] = [
  ["Gửi đơn mở cửa hàng", "Điền tên cửa hàng, nơi gửi hàng và mặt hàng bạn bán."],
  ["Admin duyệt", "Khi đơn được duyệt, tài khoản của bạn thành tài khoản người bán."],
  ["Đăng sản phẩm", "Thêm ảnh, giá, tồn kho. Khách thấy ngay trên trang tìm kiếm."],
  ["Xử lý đơn", "Xác nhận, chọn đơn vị vận chuyển và theo dõi đến lúc giao xong."],
];

/** Người chưa có cửa hàng vẫn xem được Kênh người bán có gì và làm sao để vào. */
function Landing({ a }: { a?: Account }) {
  const staff = a?.role === "admin" || a?.role === "quan_ly";
  const waiting = a?.don_mo_cua_hang?.trang_thai === "Chờ duyệt";
  return (
    <>
      <WorkBar name="Kênh người bán" />
      <section className="grid bg-[#24343a] text-white lg:min-h-112 lg:grid-cols-2">
        <div className="flex flex-col items-start justify-center px-5 py-12 sm:px-10 lg:ml-auto lg:w-full lg:max-w-160 lg:pr-14">
          <h1 className="text-4xl leading-[1.12] font-extrabold text-balance lg:text-5xl">Mở cửa hàng trên Chợ Mây</h1>
          <p className="mt-4 max-w-110 text-base leading-7 text-white/85">
            Quản lý sản phẩm, đơn hàng và doanh thu ở một nơi. Muốn biết số liệu nào, hỏi trợ lý bằng tiếng Việt.
          </p>
          {staff ? (
            <p className="mt-7 max-w-110 rounded-md bg-white/10 px-4 py-3">
              Bạn đang dùng tài khoản {ROLE_LABEL[a.role]}. Kênh này dành cho tài khoản người bán; số liệu toàn sàn nằm ở{" "}
              <a href={ADMIN_URL} className="font-semibold underline">
                trang quản trị
              </a>
              .
            </p>
          ) : waiting ? (
            <p className="mt-7 rounded-md bg-white/10 px-4 py-3">Đơn mở cửa hàng “{a.don_mo_cua_hang?.ten_cua_hang}” của bạn đang chờ duyệt.</p>
          ) : (
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href={`${SHOP_URL}/mo-cua-hang`} className="btn btn-brand min-h-12! px-6!">
                {a ? "Gửi đơn mở cửa hàng" : "Đăng ký bán hàng"}
              </Link>
              {!a && (
                <Link href="/dang-nhap" className="btn min-h-12! border-white/50! bg-transparent! px-6! text-white! hover:bg-white/10!">
                  Tôi đã có cửa hàng
                </Link>
              )}
            </div>
          )}
        </div>
        <div className="relative h-64 lg:h-auto">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=1100&q=80&auto=format&fit=crop"
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 size-full object-cover"
          />
        </div>
      </section>
      <section className="wrap py-12">
        <h2 className="text-2xl font-bold">Từ đăng ký đến đơn đầu tiên</h2>
        <ol className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="border-t-2 border-ink pt-4">
              <p className="text-base font-bold">
                {i + 1}. {t}
              </p>
              <p className="mt-1 leading-6 text-muted">{d}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function SellerGate() {
  const { status, account, message } = useAccount();
  if (status === "error")
    return (
      <>
        <WorkBar name="Kênh người bán" />
        <div className="wrap py-8">
          <Failed message={`Không tải được tài khoản: ${message}`} onRetry={() => void refreshAccount()} />
        </div>
      </>
    );
  if (status === "guest") return <Landing />;
  if (!account)
    return (
      <>
        <WorkBar name="Kênh người bán" />
        <div aria-label="Đang tải" className="skeleton m-7 h-96" />
      </>
    );
  return account.role === "nguoi_ban" ? <Seller a={account} /> : <Landing a={account} />;
}

export default function SellerPage() {
  return (
    <Suspense>
      <SellerGate />
    </Suspense>
  );
}
