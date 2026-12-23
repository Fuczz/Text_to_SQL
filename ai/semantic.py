"""Đọc semantic layer (data/semantic_layer.yaml) và dựng phần mô tả lược đồ cho prompt."""
from __future__ import annotations

import datetime as dt
import os
from functools import lru_cache
from pathlib import Path
from typing import Optional

import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent


VN = dt.timezone(dt.timedelta(hours=7))


def today() -> dt.date:
    return dt.datetime.now(VN).date()


def fill_years(text: str) -> str:
    """{nam_nay}, {nam_ngoai}, {nam_sau} trong Semantic Layer và câu mẫu → năm thật lúc hỏi."""
    year = today().year
    return text.replace("{nam_nay}", str(year)).replace("{nam_ngoai}", str(year - 1)).replace("{nam_sau}", str(year + 1))


def _path() -> Path:
    p = Path(os.getenv("SEMANTIC_LAYER_PATH", "data/semantic_layer.yaml"))
    return p if p.is_absolute() else REPO_ROOT / p


_overlay: dict = {}
_version = 0


def _apply(layer: dict, overlay: dict) -> dict:
    """Chồng phần admin đã sửa lên file YAML. Chỉ nhận mô tả, từ khóa, chỉ số và từ đồng nghĩa: cấu trúc bảng, quyền theo
    vai trò và cờ dữ liệu cá nhân luôn lấy từ file, để không ai nới quyền được qua giao diện."""
    for name, change in (overlay.get("tables") or {}).items():
        table = (layer.get("tables") or {}).get(name)
        if not table:
            continue            # bảng đã bị bỏ khỏi file
        for key in ("description", "tu_khoa"):
            if change.get(key):
                table[key] = change[key]
        for column, description in (change.get("columns") or {}).items():
            if column in (table.get("columns") or {}):
                table["columns"][column] = {**(table["columns"][column] or {}), "description": description}
    for key in ("metrics", "synonyms"):
        if overlay.get(key) is not None:
            layer[key] = overlay[key]
    return layer


@lru_cache(maxsize=1)
def load_semantic_layer() -> dict:
    with open(_path(), encoding="utf-8") as f:
        return _apply(yaml.safe_load(f) or {}, _overlay)


def set_overlay(overlay: dict, version: int) -> None:
    """Backend gọi lúc khởi động và sau mỗi lần admin lưu."""
    global _overlay, _version
    _overlay, _version = overlay or {}, version
    load_semantic_layer.cache_clear()


def version() -> int:
    return _version


def overlay() -> dict:
    return _overlay


def all_table_names() -> set[str]:
    return {name.lower() for name in (load_semantic_layer().get("tables") or {})}


def allowed_tables_for_role(role: str) -> Optional[list[str]]:
    """None = mọi bảng; [] = không được hỏi bảng nào (vai trò lạ)."""
    spec = (load_semantic_layer().get("roles") or {}).get(role)
    if spec is None:
        return []
    tables = spec.get("tables", [])
    if tables == "*" or tables == ["*"]:
        return None
    return [str(t) for t in tables]


def approval_tables_for_role(role: str) -> list[str]:
    """Bảng nhạy cảm mà vai trò này phải xin duyệt mới được truy vấn."""
    return [str(t) for t in ((load_semantic_layer().get("roles") or {}).get(role) or {}).get("can_duyet") or []]


def pii_columns(table: str) -> set[str]:
    columns = ((load_semantic_layer().get("tables") or {}).get(table) or {}).get("columns") or {}
    return {name for name, spec in columns.items() if (spec or {}).get("pii")}


def render_schema(allowed: Optional[list[str]], others: Optional[list[str]] = None, need_approval: Optional[list[str]] = None) -> str:
    """Mô tả các bảng mà người dùng được hỏi, kèm chỉ số và từ đồng nghĩa.

    others: bảng cũng được phép dùng nhưng ít liên quan, chỉ ghi tên cột để AI còn dùng được khi cần.
    """
    sl = load_semantic_layer()
    allowed_set = None if allowed is None else {t.lower() for t in allowed}
    lines: list[str] = []

    for name, table in (sl.get("tables") or {}).items():
        if allowed_set is not None and name.lower() not in allowed_set:
            continue
        table = table or {}
        lines.append(f"TABLE demo.{name} -- {table.get('description', '')}")
        for col, spec in (table.get("columns") or {}).items():
            spec = spec or {}
            extra = [str(spec["type"])] if spec.get("type") else []
            if spec.get("fk"):
                extra.append(f"FK -> demo.{spec['fk']}")
            desc = spec.get("description", "")
            head = f"  - {col} ({', '.join(extra)})" if extra else f"  - {col}"
            lines.append(f"{head}: {desc}" if desc else head)
        lines.append("")

    if others:
        lines.append("CÁC BẢNG KHÁC CŨNG ĐƯỢC DÙNG (chỉ ghi tên cột):")
        lines += [f"  - demo.{n}({', '.join((sl['tables'][n] or {}).get('columns') or {})})" for n in others]
        lines.append("")

    if need_approval:
        lines.append("BẢNG NHẠY CẢM, PHẢI CHỜ ADMIN DUYỆT (chỉ dùng khi các bảng ở trên thật sự không trả lời được). Cần tới các bảng"
                     " này thì VẪN viết SQL với status \"ok\": hệ thống tự giữ câu SQL lại và gửi admin duyệt. Không trả về"
                     " needs_clarification chỉ vì bảng phải chờ duyệt:")
        lines += [f"  - demo.{n}({', '.join((sl['tables'][n] or {}).get('columns') or {})})" for n in need_approval]
        lines.append("")

    metrics = sl.get("metrics") or {}
    if metrics:
        lines.append("METRICS (khi người dùng nhắc tới, dùng ĐÚNG công thức này):")
        for name, spec in metrics.items():
            lines.append(f"  - {name}: {spec.get('description', '')} => {spec.get('sql', '')}")
        lines.append("")

    synonyms = sl.get("synonyms") or {}
    if synonyms:
        lines.append("SYNONYMS (cách người dùng nói -> ý nghĩa trong CSDL):")
        for k, v in synonyms.items():
            lines.append(f"  - {k} -> {v}")

    return fill_years("\n".join(lines).strip())
