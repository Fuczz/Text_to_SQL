"""Những gì trợ lý học thêm lúc chạy: phần Semantic Layer do admin sửa và câu mẫu lấy từ câu trả lời được xác nhận đúng."""
from __future__ import annotations

import hashlib
import json
import logging
import re
from pathlib import Path
from typing import Optional

import sqlglot
from sqlalchemy import text

from ai import retrieval, semantic
from ai.types import UserContext
from backend.app.db import app_engine, many, quick
from backend.app.guard import check_sql
from backend.app.services import cache

log = logging.getLogger("backend.knowledge")

FILE_TAG = "few_shot.jsonl"     # câu do data/load_few_shot.py quản lý, đã có sẵn trong file
TEST_HASHES = Path(__file__).resolve().parents[3] / "data" / "test_questions.sha256"


def question_hash(question: str) -> str:
    plain = " ".join(re.findall(r"\w+", retrieval.strip_accents(question)))
    return hashlib.sha256(plain.encode()).hexdigest()


def load() -> None:
    """Nạp từ CSDL vào bộ nhớ: lúc khởi động và sau mỗi thay đổi."""
    with quick(app_engine) as conn:
        layers, examples = many(
            conn,
            ("SELECT id, content FROM app.semantic_versions ORDER BY id DESC LIMIT 1", {}),
            ("SELECT question, sql FROM app.few_shot_examples WHERE verified AND NOT (:tag = ANY(tags)) ORDER BY created_at",
             {"tag": FILE_TAG}),
        )
    # records() đổi jsonb thành chữ của Python, nên đọc riêng nội dung bằng SQLAlchemy.
    if layers:
        with quick(app_engine) as conn:
            content = conn.execute(text("SELECT content FROM app.semantic_versions WHERE id = :i"), {"i": layers[0]["id"]}).scalar_one()
        semantic.set_overlay(content if isinstance(content, dict) else json.loads(content), layers[0]["id"])
    retrieval.set_learned(examples)
    cache.answers.forget()


def load_at_start() -> None:
    try:
        load()
    except Exception:  # noqa: BLE001 — chưa chạy migration 005 thì dùng nguyên bản trong file
        log.warning("Không nạp được Semantic Layer và câu mẫu từ CSDL, dùng bản trong file", exc_info=True)


def generalize(sql: str, asker_role: str, store: Optional[int], customer: Optional[str]) -> str:
    """Thay mã cửa hàng / mã khách của người hỏi bằng chỗ trống, để câu mẫu dùng được cho người khác cùng vai trò."""
    if asker_role == "nguoi_ban" and store is not None:
        sql = re.sub(rf"(cua_hang_id\s*=\s*){store}\b", r"\g<1>{cua_hang_id}", sql)
    if asker_role == "khach_hang" and customer:
        sql = sql.replace(f"'{customer}'", "'{ma_kh}'")
    return sql


def problem_with(question: str, sql: str) -> Optional[str]:
    """Lý do không nên nhận câu này làm câu mẫu, hoặc None."""
    if TEST_HASHES.exists() and question_hash(question) in TEST_HASHES.read_text(encoding="utf-8").split():
        return "Câu này nằm trong bộ test. Đưa vào câu mẫu thì điểm đo được không còn đúng."
    if any(question_hash(question) == question_hash(e["question"]) for e in retrieval.load_examples()):
        return "Đã có câu mẫu với câu hỏi này."
    filled = sql.replace("{cua_hang_id}", "1").replace("{ma_kh}", "KH000001")
    guard = check_sql(filled, UserContext("admin", "admin", None))
    if not guard.allowed:
        return f"SQL không qua được kiểm duyệt: {guard.reason}"
    if re.search(r"'KH\d{6}'", sql) or re.search(r"cua_hang_id\s*=\s*\d+", sql):
        return "SQL còn chứa mã của một người cụ thể. Thay bằng {ma_kh} hoặc {cua_hang_id}."
    if re.search(r"\bnam (nay|ngoai|truoc)\b", retrieval.strip_accents(question)) and re.search(r"'20\d\d-|\b20\d\d\b", sql):
        return "Câu hỏi nói năm nay hoặc năm ngoái nhưng SQL ghi cứng năm, sang năm sẽ sai. Thay bằng {nam_nay}, {nam_ngoai} hoặc {nam_sau}."
    return None


def clean_overlay(body: dict) -> dict:
    """Chỉ giữ phần được phép sửa và bỏ những gì giống hệt file. Ném ValueError nếu nội dung không hợp lệ."""
    import yaml
    with open(semantic._path(), encoding="utf-8") as f:
        base = yaml.safe_load(f)
    out: dict = {}
    for name, change in (body.get("tables") or {}).items():
        table = base["tables"].get(name)
        if table is None:
            raise ValueError(f"Không có bảng {name}")
        kept: dict = {}
        description = str(change.get("description") or "").strip()
        if description and description != table.get("description", ""):
            kept["description"] = description
        words = [str(w).strip() for w in change.get("tu_khoa") or [] if str(w).strip()]
        if words and words != table.get("tu_khoa"):
            kept["tu_khoa"] = words
        columns = {}
        for column, text_ in (change.get("columns") or {}).items():
            if column not in table["columns"]:
                raise ValueError(f"Bảng {name} không có cột {column}")
            if str(text_ or "").strip() != (table["columns"][column] or {}).get("description", ""):
                columns[column] = str(text_ or "").strip()
        if columns:
            kept["columns"] = columns
        if kept:
            out.setdefault("tables", {})[name] = kept
    metrics = body.get("metrics")
    if metrics is not None:
        for name, spec in metrics.items():
            if not re.fullmatch(r"[a-z][a-z0-9_]{1,60}", name):
                raise ValueError(f"Tên chỉ số {name} chỉ gồm chữ thường không dấu, số và dấu gạch dưới")
            try:
                parsed = sqlglot.parse("SELECT " + str(spec.get("sql") or ""), read="postgres")
            except sqlglot.errors.SqlglotError as exc:
                raise ValueError(f"Công thức của {name} sai cú pháp") from exc
            if len(parsed) != 1 or not spec.get("sql"):
                raise ValueError(f"Công thức của {name} phải là một biểu thức SQL")
        metrics = {n: {"description": str(s.get("description") or ""), "sql": str(s["sql"])} for n, s in metrics.items()}
        if metrics != base.get("metrics"):
            out["metrics"] = metrics
    synonyms = body.get("synonyms")
    if synonyms is not None:
        synonyms = {str(k).strip(): str(v).strip() for k, v in synonyms.items() if str(k).strip() and str(v).strip()}
        if synonyms != base.get("synonyms"):
            out["synonyms"] = synonyms
    return out
