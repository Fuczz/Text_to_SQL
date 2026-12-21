"""RAG: chọn câu mẫu và bảng liên quan để đưa vào prompt.

- Câu mẫu nằm trong data/few_shot.jsonl (đã kiểm chứng, không trùng bộ dev và bộ test).
  SQL có thể chứa {cua_hang_id} / {ma_kh}: được điền theo người hỏi, và chỉ đưa cho đúng vai trò đó.
- Mặc định so câu hỏi theo từ (TF-IDF), không gọi API nào. Đặt FEW_SHOT_EMBEDDING_MODEL để so theo nghĩa bằng
  pgvector trong app.few_shot_examples (nạp bằng `python data/load_few_shot.py`); lỗi thì tự quay về cách so theo từ.
- RETRIEVAL=off: đưa toàn bộ lược đồ và không có câu mẫu, dùng để đo ablation.

Đo chất lượng: python eval/run_retrieval.py (không gọi LLM).
"""
from __future__ import annotations

import json
import logging
import math
import os
import re
import unicodedata
from collections import Counter
from functools import lru_cache
from typing import Optional

from ..semantic import REPO_ROOT, fill_years, load_semantic_layer
from ..types import UserContext

log = logging.getLogger("ai.retrieval")

EXAMPLES_FILE = REPO_ROOT / "data" / "few_shot.jsonl"
MIN_SCORE = 0.08           # dưới mức này câu mẫu gần như không liên quan
OWN_SCOPE_BOOST = 1.25     # người bán / khách hàng: ưu tiên câu mẫu có lọc theo chính họ


def enabled() -> bool:
    return os.getenv("RETRIEVAL", "on").strip().lower() != "off"


# --- Xử lý chữ ---------------------------------------------------------------
def strip_accents(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower().replace("đ", "d").replace("Đ", "d"))
    return "".join(ch for ch in s if not unicodedata.combining(ch))


def _words(s: str) -> list[str]:
    return re.findall(r"\w+", unicodedata.normalize("NFC", s.lower()))


def _features(s: str) -> Counter:
    """Từ đơn và cụm hai từ, bỏ dấu (người dùng hay gõ không dấu); con số cụ thể không nói lên dạng câu hỏi."""
    w = [x for x in _words(strip_accents(s)) if not x.isdigit()]
    return Counter(w + [f"{a} {b}" for a, b in zip(w, w[1:])])


# --- Câu mẫu -----------------------------------------------------------------
_learned: tuple[dict, ...] = ()


def set_learned(examples: list[dict]) -> None:
    """Câu mẫu lấy từ câu trả lời đã được xác nhận đúng ([{'question', 'sql'}]). Backend gọi lúc khởi động và khi có câu mới."""
    global _learned
    _learned = tuple(examples)
    _index.cache_clear()


def load_examples() -> tuple[dict, ...]:
    return _file_examples() + _learned


@lru_cache(maxsize=1)
def _file_examples() -> tuple[dict, ...]:
    if not EXAMPLES_FILE.exists():
        log.warning("Không thấy %s, chạy không có câu mẫu", EXAMPLES_FILE)
        return ()
    lines = EXAMPLES_FILE.read_text(encoding="utf-8").splitlines()
    return tuple(json.loads(line) for line in lines if line.strip())


def tables_in(sql: str) -> set[str]:
    return {m.lower() for m in re.findall(r"\bdemo\.(\w+)", sql)}


@lru_cache(maxsize=1)
def _index() -> tuple[dict[str, float], list[tuple[dict[str, float], float]]]:
    docs = [_features(e["question"]) for e in load_examples()]
    df = Counter(t for d in docs for t in d)
    idf = {t: math.log((1 + len(docs)) / (1 + n)) + 1 for t, n in df.items()}
    vectors = []
    for d in docs:
        v = {t: n * idf[t] for t, n in d.items()}
        vectors.append((v, math.sqrt(sum(x * x for x in v.values())) or 1.0))
    return idf, vectors


def _lexical_scores(question: str) -> list[float]:
    idf, vectors = _index()
    unseen = math.log(1 + len(vectors)) + 1     # từ lạ làm câu hỏi "xa" mọi câu mẫu hơn
    q = {t: n * idf.get(t, unseen) for t, n in _features(question).items()}
    norm = math.sqrt(sum(x * x for x in q.values())) or 1.0
    return [sum(x * v.get(t, 0.0) for t, x in q.items()) / (norm * length) for v, length in vectors]


def embed(texts: list[str], model: str) -> list[list[float]]:
    from litellm import embedding  # nạp lười: chỉ cần khi bật embedding
    data = embedding(model=model, input=texts, timeout=10).data
    return [d["embedding"] for d in data]


def _vector_scores(question: str, model: str) -> list[float]:
    from sqlalchemy import text
    from backend.app.db import app_engine, quick
    vector = "[" + ",".join(f"{x:.6f}" for x in embed([question], model)[0]) + "]"
    with quick(app_engine) as conn:
        rows = conn.execute(text(
            "SELECT question, 1 - (embedding OPERATOR(extensions.<=>) CAST(:v AS extensions.vector)) AS diem"
            " FROM app.few_shot_examples WHERE verified AND embedding IS NOT NULL"
        ), {"v": vector}).all()
    found = {q: float(s) for q, s in rows}
    if not found:
        raise LookupError("app.few_shot_examples chưa có câu mẫu nào, chạy data/load_few_shot.py")
    words = _lexical_scores(question)       # câu mẫu chưa có vector thì vẫn so được theo từ
    return [found.get(e["question"], w) for e, w in zip(load_examples(), words)]


def _scores(question: str) -> list[float]:
    model = os.getenv("FEW_SHOT_EMBEDDING_MODEL", "").strip()
    if model:
        try:
            return _vector_scores(question, model)
        except Exception as exc:  # noqa: BLE001 — hết hạn mức hay mất mạng không được làm hỏng câu hỏi
            log.warning("Không so được bằng embedding (%s), chuyển sang so theo từ", type(exc).__name__)
    return _lexical_scores(question)


def _fill(sql: str, user: Optional[UserContext]) -> Optional[str]:
    """Điền cửa hàng / khách hàng của người hỏi vào SQL mẫu. None = câu mẫu không dành cho vai trò này."""
    if "{cua_hang_id}" in sql:
        if user is None or user.role != "nguoi_ban" or user.cua_hang_id is None:
            return None
        return sql.replace("{cua_hang_id}", str(int(user.cua_hang_id)))
    if "{ma_kh}" in sql:
        if user is None or user.role != "khach_hang" or not re.fullmatch(r"[A-Za-z0-9]+", user.ma_kh or ""):
            return None
        return sql.replace("{ma_kh}", user.ma_kh)
    return sql


def retrieve_examples(question: str, k: int = 5, user: Optional[UserContext] = None) -> list[dict]:
    """k câu mẫu gần nhất mà người hỏi được phép dùng: [{'question', 'sql', 'score'}, ...]."""
    if not enabled():
        return []
    allowed = None if user is None or user.allowed_tables is None else {t.lower() for t in user.allowed_tables}
    found = []
    for example, score in zip(load_examples(), _scores(question)):
        sql = _fill(example["sql"], user)
        if sql is None or (allowed is not None and not tables_in(sql) <= allowed):
            continue
        if sql != example["sql"]:
            score *= OWN_SCOPE_BOOST
        if score >= MIN_SCORE:
            found.append({"question": example["question"], "sql": fill_years(sql), "score": round(score, 4)})
    return sorted(found, key=lambda e: -e["score"])[:k]


# --- Bảng --------------------------------------------------------------------
def _mentions(question: str, keywords: list[str]) -> bool:
    """Câu hỏi có dấu thì so có dấu ("năm" khác "nam"); gõ không dấu thì so không dấu."""
    text = " ".join(_words(question))
    plain = text == strip_accents(text)
    padded = f" {text} "
    for keyword in keywords:
        key = " ".join(_words(strip_accents(keyword) if plain else keyword))
        if f" {key} " in padded:
            return True
    return False


def retrieve_tables(question: str, allowed: Optional[list[str]], examples: Optional[list[dict]] = None) -> Optional[list[str]]:
    """Các bảng cần mô tả đầy đủ trong prompt. Trả về đúng `allowed` khi không đủ căn cứ để thu hẹp."""
    if not enabled():
        return allowed
    tables = load_semantic_layer().get("tables") or {}
    permitted = [t for t in tables if allowed is None or t.lower() in {a.lower() for a in allowed}]
    hit = {t for t in permitted if _mentions(question, (tables[t] or {}).get("tu_khoa") or [])}
    if not hit:
        return allowed
    for e in (examples or [])[:3]:
        hit |= tables_in(e["sql"])

    parents = {t: {str(c["fk"]).split(".")[0] for c in ((tables[t] or {}).get("columns") or {}).values() if c and c.get("fk")}
               for t in permitted}
    # Bảng nối: có khóa ngoại tới từ hai bảng đã chọn trở lên (chi_tiet_don_hang nối đơn với sản phẩm).
    hit |= {t for t in permitted if len(parents[t] & hit) >= 2}
    # Bảng cha của bảng đã chọn: cần để lấy tên thay vì mã số.
    hit |= {p for t in list(hit) for p in parents.get(t, ())}
    return [t for t in permitted if t in hit]
