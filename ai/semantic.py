"""Đọc semantic layer (data/semantic_layer.yaml) và dựng phần mô tả lược đồ cho prompt."""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Optional

import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent


def _path() -> Path:
    p = Path(os.getenv("SEMANTIC_LAYER_PATH", "data/semantic_layer.yaml"))
    return p if p.is_absolute() else REPO_ROOT / p


@lru_cache(maxsize=1)
def load_semantic_layer() -> dict:
    with open(_path(), encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def reload_semantic_layer() -> dict:
    """Gọi sau khi admin sửa file semantic layer."""
    load_semantic_layer.cache_clear()
    return load_semantic_layer()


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


def render_schema(allowed: Optional[list[str]]) -> str:
    """Mô tả các bảng mà người dùng được hỏi, kèm chỉ số và từ đồng nghĩa."""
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

    return "\n".join(lines).strip()
