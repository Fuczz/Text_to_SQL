"""Test bộ câu hỏi đánh giá (NV3.10): file JSONL khớp nguồn, chia dev/test đúng quy tắc.

Không cần CSDL. Việc chạy từng gold_sql trên CSDL nằm ở eval/verify_questions.py.
"""
import json
from collections import Counter
from pathlib import Path

import pytest

from eval import build_questions

ROOT = Path(__file__).resolve().parents[2]


def _load(split: str) -> list[dict]:
    path = ROOT / "eval" / f"questions_{split}.jsonl"
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


@pytest.fixture(scope="module")
def files() -> dict[str, list[dict]]:
    return {"dev": _load("dev"), "test": _load("test")}


def test_file_jsonl_khop_voi_nguon(files):
    built = build_questions.build()
    for split in ("dev", "test"):
        expected = [{k: it[k] for k in build_questions.FIELDS if k in it} for it in built if it["split"] == split]
        assert files[split] == expected, "Chạy lại: python eval/build_questions.py"


def test_phan_bo_do_kho(files):
    allq = files["dev"] + files["test"]
    assert Counter(q["difficulty"] for q in allq) == {"easy": 45, "medium": 60, "hard": 45}
    assert Counter(q["difficulty"] for q in files["test"]) == {"easy": 15, "medium": 20, "hard": 15}


def test_dev_va_test_khong_trung_nhau(files):
    def norm(s: str) -> str:
        return " ".join(s.lower().split())
    dev_ids = {q["id"] for q in files["dev"]}
    assert not dev_ids & {q["id"] for q in files["test"]}
    assert not {norm(q["question"]) for q in files["dev"]} & {norm(q["question"]) for q in files["test"]}


def test_bien_the_cung_tap_voi_cau_goc(files):
    split_of = {q["id"]: s for s, qs in files.items() for q in qs}
    for s, qs in files.items():
        for q in qs:
            if "variant_of" in q:
                assert split_of[q["variant_of"]] == s, q["id"]


def test_vai_tro_co_du_thong_tin(files):
    for q in files["dev"] + files["test"]:
        if q["role"] == "can_bo_khoa":
            assert isinstance(q.get("khoa_id"), int), q["id"]
        if q["role"] == "sinh_vien":
            assert q.get("ma_sv"), q["id"]
