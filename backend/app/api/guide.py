"""Giúp người dùng biết hỏi gì: trang "Hỏi được gì" và gợi ý câu hỏi ngay khi gõ.

Cả hai không gọi AI. Nguồn là kho câu mẫu đã kiểm chứng (data/few_shot.jsonl), Semantic Layer
và các câu chính người đó từng hỏi hoặc đã lưu. Mọi thứ đều lọc theo quyền của người hỏi:
câu mẫu chạm bảng người đó không được xem thì không hiện.
Câu mẫu học từ câu trả lời của người khác (retrieval._learned) không bao giờ hiện ở đây.
"""
from __future__ import annotations

import re
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import text

from ai import semantic
from ai.retrieval import _file_examples, _fill, strip_accents, tables_in
from ai.types import UserContext
from backend.app.auth import get_current_user
from backend.app.db import app_engine, many, quick
from backend.app.services import crosscheck

router = APIRouter(tags=["tro-ly"])

# Chủ đề hiện cho người dùng. Một câu mẫu thuộc chủ đề đầu tiên khớp (thứ tự quan trọng:
# chủ đề hẹp đứng trước, "Sản phẩm" và "Cửa hàng" hay bị JOIN kèm nên để cuối).
TOPICS: list[dict] = [
    # Doanh thu nhận câu theo chữ trong câu hỏi: view doanh thu còn được dùng để đếm đơn, tính tỷ lệ trả hàng.
    {"id": "doanh-thu", "title": "Doanh thu", "about": "Doanh thu theo tháng, theo cửa hàng, theo danh mục, so sánh các kỳ",
     "tables": {"v_doanh_thu_theo_thang", "v_doanh_thu_theo_cua_hang", "v_doanh_thu_theo_danh_muc"},
     "words": ["doanh thu", "doanh so", "ban duoc bao nhieu tien", "thu duoc", "gmv", "aov"], "by_words_only": True},
    {"id": "giao-hang", "title": "Giao hàng", "about": "Đơn vị vận chuyển, thời gian giao, đơn giao trễ",
     "tables": {"van_chuyen", "v_giao_hang"}, "words": ["giao", "van chuyen"]},
    {"id": "danh-gia", "title": "Đánh giá", "about": "Số sao, sản phẩm được khen hay chê",
     "tables": {"danh_gia", "v_danh_gia_san_pham"}, "words": ["danh gia", "sao"]},
    {"id": "thanh-toan", "title": "Thanh toán", "about": "COD, ví điện tử, thẻ, chuyển khoản",
     "tables": {"thanh_toan"}, "words": ["thanh toan", "cod"]},
    {"id": "ma-giam-gia", "title": "Mã giảm giá", "about": "Mã còn hạn, mã được dùng nhiều",
     "tables": {"ma_giam_gia"}, "words": ["ma giam gia", "voucher"]},
    {"id": "khach-hang", "title": "Khách hàng", "about": "Khách mới, khách mua nhiều, theo tỉnh thành",
     "tables": {"khach_hang"}, "words": ["khach"]},
    {"id": "don-hang", "title": "Đơn hàng", "about": "Số đơn, trạng thái đơn, đơn hủy và trả hàng, món bán chạy",
     "tables": {"don_hang", "v_don_hang", "chi_tiet_don_hang", "v_doanh_thu_theo_thang", "v_doanh_thu_theo_cua_hang",
                "v_doanh_thu_theo_danh_muc"}, "words": ["don"]},
    {"id": "cua-hang", "title": "Cửa hàng", "about": "Cửa hàng Mall, theo tỉnh thành, ngày tham gia",
     "tables": {"cua_hang"}, "words": ["cua hang", "shop"]},
    {"id": "san-pham", "title": "Sản phẩm", "about": "Giá, tồn kho, danh mục, thương hiệu, hàng đang giảm giá",
     "tables": {"san_pham", "danh_muc"}, "words": ["san pham", "danh muc"]},
]
EXAMPLES_PER_TOPIC = 4
# Bảng RLS chỉ cho người bán, người mua thấy dòng của chính họ. Câu mẫu chung trên các bảng này
# (ví dụ "3 cửa hàng nhiều đơn nhất") sẽ ra kết quả sai nghĩa với họ, nên chỉ hiện câu mẫu viết riêng cho họ.
OWN_ROWS = {"khach_hang", "don_hang", "chi_tiet_don_hang", "thanh_toan", "van_chuyen", "v_don_hang", "v_giao_hang",
            "v_doanh_thu_theo_thang", "v_doanh_thu_theo_cua_hang", "v_doanh_thu_theo_danh_muc"}
SCOPED_ROLES = ("nguoi_ban", "khach_hang")
METRIC_NAMES = {"doanh_thu": "Doanh thu", "gia_tri_don_trung_binh": "Giá trị đơn trung bình", "ty_le_huy": "Tỷ lệ hủy",
                "ty_le_tra_hang": "Tỷ lệ trả hàng", "ty_le_tre_han": "Tỷ lệ giao trễ"}
# Lời giải nghĩa cho người đọc, thay cho câu viết cho AI trong Semantic Layer.
PLAIN = {
    "mall": "cửa hàng Mall (chính hãng)", "GMV": "tổng tiền hàng của các đơn không bị hủy",
    "bán chạy": "bán được nhiều sản phẩm nhất trong các đơn đã giao", "hoàn hàng": "đơn bị trả hàng", "trả hàng": "đơn bị trả hàng",
    "hủy đơn": "đơn đã hủy", "COD": "thanh toán khi nhận hàng", "ví": "thanh toán bằng ví điện tử",
    "giao trễ": "đơn giao sau ngày hẹn", "giao trễ nhiều nhất": "so bằng tỷ lệ đơn giao trễ, không so số đơn trễ",
    "ngày hội 11/11": "ngày 11/11 của năm nay và năm ngoái", "tháng này": "tháng mới nhất có dữ liệu (có thể chưa hết tháng)",
    "giảm giá": "sản phẩm đang bán thấp hơn giá gốc", "hãng": "thương hiệu của sản phẩm",
    "TP.HCM": "TP. Hồ Chí Minh", "Sài Gòn": "TP. Hồ Chí Minh",
}
# Lời giải nghĩa trong Semantic Layer viết cho AI. Câu nào có tên cột, toán tử SQL thì người dùng khó đọc: chỉ hiện từ khóa.
TECHNICAL = re.compile(r"[a-z]+_[a-z_]+|=|::|\bIS\b|\bMAX\(|\bFILTER\b")


def _plain(text: str) -> str:
    """Bỏ phần ghi chú kỹ thuật trong ngoặc, ví dụ "(dùng v_giao_hang)"."""
    return re.sub(r"\s*\((?:[^()]*[a-z]_[a-z][^()]*)\)", "", text).strip()
SUGGEST_LIMIT = 6
OWN_HISTORY = 300   # số câu gần nhất của chính người hỏi đem ra so


def _allowed(user: UserContext) -> tuple[Optional[set[str]], set[str]]:
    """(bảng được hỏi thẳng, bảng phải chờ admin duyệt). None = mọi bảng."""
    allowed = None if user.allowed_tables is None else {t.lower() for t in user.allowed_tables}
    approval = {t.lower() for t in semantic.approval_tables_for_role(user.role)}
    return allowed, approval


def examples_for(user: UserContext) -> list[dict]:
    """Câu mẫu người này hỏi được: [{'question', 'tables', 'approval'}]."""
    allowed, approval = _allowed(user)
    out = []
    for e in _file_examples():
        sql = _fill(e["sql"], user)
        if sql is None:
            continue
        used = tables_in(sql)
        if allowed is not None and not used <= allowed | approval:
            continue
        if user.role in SCOPED_ROLES and used & OWN_ROWS and sql == e["sql"]:
            continue
        out.append({"question": e["question"], "tables": used, "approval": bool(allowed is not None and used - allowed)})
    return out


def _topic_of(example: dict) -> Optional[str]:
    words = strip_accents(example["question"])
    for t in TOPICS:
        if t.get("by_words_only"):
            if any(w in words for w in t["words"]):
                return t["id"]
        elif example["tables"] & t["tables"]:
            return t["id"]
    return None


def _glossary(allowed: Optional[set[str]]) -> list[dict]:
    """Từ người dùng hay nói và hệ thống hiểu thế nào. Bỏ từ nói về bảng người này không xem được."""
    layer = semantic.load_semantic_layer()
    known = {t.lower() for t in (layer.get("tables") or {})}
    out = []
    for word, meaning in (layer.get("synonyms") or {}).items():
        meaning = semantic.fill_years(str(meaning))
        named = {m.lower() for m in re.findall(r"\b([a-z_]+)\b", meaning)} & known
        if allowed is not None and named - allowed:
            continue
        plain = PLAIN.get(str(word)) or _plain(meaning)
        out.append({"word": str(word), "meaning": None if TECHNICAL.search(plain) else plain})
    return out


@router.get("/guide")
def guide(user: UserContext = Depends(get_current_user)) -> dict:
    """Những gì người này hỏi được, chia theo chủ đề, kèm câu ví dụ bấm vào là hỏi."""
    allowed, approval = _allowed(user)
    by_topic: dict[str, list[dict]] = {}
    for e in examples_for(user):
        topic = _topic_of(e)
        if topic:
            by_topic.setdefault(topic, []).append(e)

    topics = []
    for t in TOPICS:
        reachable = t["tables"] if allowed is None else t["tables"] & (allowed | approval)
        if not reachable:
            continue
        found = by_topic.get(t["id"], [])
        if not found:      # chủ đề không có câu ví dụ nào hợp vai trò này thì cũng khó mà hỏi trúng
            continue
        topics.append({
            "id": t["id"], "title": t["title"], "about": t["about"],
            "approval": allowed is not None and not (t["tables"] & allowed),
            "examples": [{"question": e["question"], "approval": e["approval"]} for e in found[:EXAMPLES_PER_TOPIC]],
        })

    layer = semantic.load_semantic_layer()
    # Chỉ số là số liệu toàn sàn hoặc cả cửa hàng; khách hàng chỉ hỏi về đơn của chính mình nên không cần.
    metrics = []
    if user.role != "khach_hang":
        known = {t.lower() for t in (layer.get("tables") or {})}
        for name, spec in (layer.get("metrics") or {}).items():
            about = str(spec.get("description", ""))
            named = {m.lower() for m in re.findall(r"\b([a-z_]+)\b", about)} & known
            if allowed is None or not named - allowed:
                metrics.append({"name": METRIC_NAMES.get(name, name.replace("_", " ")), "about": _plain(about)})
    return {"role": user.role, "topics": topics, "metrics": metrics, "glossary": _glossary(allowed)}


# ---------------------------------------------------------------- gợi ý khi gõ

def _words(s: str) -> list[str]:
    return re.findall(r"\w+", strip_accents(s))


def matches(typed: str, candidate: str) -> Optional[float]:
    """Mọi từ đã gõ phải có trong câu gợi ý (từ cuối chỉ cần là phần đầu của một từ, vì người dùng đang gõ dở).

    Không phân biệt dấu. Trả về điểm (cao hơn = khớp sát hơn) hoặc None nếu không khớp."""
    typed_words = _words(typed)
    if not typed_words:
        return None
    words = _words(candidate)
    *whole, last = typed_words
    if any(w not in words for w in whole):
        return None
    if not any(w.startswith(last) for w in words):
        return None
    folded = " ".join(words)
    phrase = " ".join(typed_words)
    score = 1.0
    if folded.startswith(phrase):
        score += 1.0
    elif phrase in folded:
        score += 0.5
    return score - len(words) / 100   # câu ngắn hơn đứng trước khi điểm bằng nhau


class Typed(BaseModel):
    q: str = Field("", max_length=200)


# POST chứ không GET: chữ đang gõ có thể là thông tin riêng, không được nằm trên địa chỉ (nhật ký máy chủ ghi địa chỉ).
@router.post("/suggest")
def suggest(body: Typed, user: UserContext = Depends(get_current_user)) -> list[dict]:
    """Tối đa 6 câu hỏi khớp với chữ đang gõ: câu đã lưu, câu chính mình từng hỏi, rồi câu mẫu."""
    q = body.q
    if len(q.strip()) < 2:
        return []
    with quick(app_engine) as conn:
        saved, asked = many(
            conn,
            ("SELECT question FROM app.favorite_questions WHERE user_id = :u ORDER BY created_at DESC LIMIT 100", {"u": user.user_id}),
            ("SELECT question FROM (SELECT DISTINCT ON (lower(question)) question, created_at FROM app.query_logs"
             " WHERE user_id = :u AND status = 'ok' AND NOT hidden AND question NOT LIKE :check"
             " ORDER BY lower(question), created_at DESC) x ORDER BY created_at DESC LIMIT :n",
             {"u": user.user_id, "check": crosscheck.LOG_PREFIX + "%", "n": OWN_HISTORY}),
        )
    sources = [
        ("saved", 3.0, [r["question"] for r in saved]),
        ("history", 2.0, [r["question"] for r in asked]),
        ("example", 0.0, [e["question"] for e in examples_for(user)]),
    ]
    found: dict[str, dict] = {}
    for source, bonus, questions in sources:
        for question in questions:
            score = matches(q, question)
            key = " ".join(_words(question))
            if score is None or key in found:
                continue
            found[key] = {"question": question, "source": source, "score": score + bonus}
    best = sorted(found.values(), key=lambda s: -s["score"])[:SUGGEST_LIMIT]
    return [{"question": s["question"], "source": s["source"]} for s in best]
