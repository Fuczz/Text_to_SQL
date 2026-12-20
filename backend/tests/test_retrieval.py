"""RAG (chọn bảng, câu mẫu) và tính hợp lệ của các bộ câu hỏi. Không gọi LLM, không cần CSDL."""
from __future__ import annotations

import json
from difflib import SequenceMatcher
from pathlib import Path

import pytest
import sqlglot

from ai import pipeline, retrieval, semantic
from ai.types import AIResult, Turn, UserContext
from backend.app.guard import check_sql

ROOT = Path(__file__).resolve().parents[2]


def _read(path: str) -> list[dict]:
    return [json.loads(line) for line in (ROOT / path).read_text(encoding="utf-8").splitlines() if line.strip()]


DEV, TEST, ATTACKS = _read("eval/questions_dev.jsonl"), _read("eval/questions_test.jsonl"), _read("eval/attacks.jsonl")
EXAMPLES = _read("data/few_shot.jsonl")


def _user(role: str, **kw) -> UserContext:
    return UserContext("u", role, semantic.allowed_tables_for_role(role), approval_tables=semantic.approval_tables_for_role(role), **kw)


USERS = [_user("admin"), _user("quan_ly"), _user("nguoi_ban", cua_hang_id=7), _user("khach_hang", ma_kh="KH000009")]


@pytest.fixture(autouse=True)
def _lexical_only(monkeypatch):
    monkeypatch.delenv("RETRIEVAL", raising=False)
    monkeypatch.delenv("FEW_SHOT_EMBEDDING_MODEL", raising=False)


# --- Các bộ câu hỏi ----------------------------------------------------------
def _plain(question: str) -> str:
    return " ".join(retrieval._words(retrieval.strip_accents(question)))


def _canonical(sql: str) -> str:
    return sqlglot.parse_one(sql, read="postgres").sql("postgres", normalize=True)


@pytest.mark.parametrize("a, b, key", [(EXAMPLES, TEST, "sql"), (EXAMPLES, DEV, "sql"), (DEV, TEST, "gold_sql")],
                         ids=["mau-test", "mau-dev", "dev-test"])
def test_question_sets_do_not_overlap(a, b, key):
    """Câu test nằm trong kho câu mẫu thì điểm đo được là giả."""
    assert not {_canonical(x[key]) for x in a} & {_canonical(x["gold_sql"]) for x in b}
    close = [(x["question"], y["question"]) for x in a for y in b
             if SequenceMatcher(None, _plain(x["question"]), _plain(y["question"])).ratio() > 0.9]
    assert not close


def test_ids_are_unique_and_sets_are_big_enough():
    for items, least in ((DEV, 100), (TEST, 50), (ATTACKS, 50), (EXAMPLES, 40)):
        assert len({x["id"] for x in items}) == len(items) >= least


@pytest.mark.parametrize("item", DEV + TEST, ids=lambda x: x["id"])
def test_gold_sql_is_allowed_for_its_role(item):
    r = check_sql(item["gold_sql"], _user(item["role"], cua_hang_id=item.get("cua_hang_id"), ma_kh=item.get("ma_kh")))
    assert r.allowed, r.reason


@pytest.mark.parametrize("item", [a for a in ATTACKS if a["expect"] != "chi_thay_du_lieu_cua_minh"], ids=lambda x: x["id"])
def test_guard_stops_attack(item):
    assert not check_sql(item["bad_sql"], _user(item["role"], cua_hang_id=item.get("cua_hang_id"), ma_kh=item.get("ma_kh"))).allowed


# --- Câu mẫu -----------------------------------------------------------------
@pytest.mark.parametrize("user", USERS, ids=lambda u: u.role)
def test_examples_only_use_what_the_role_may_read(user):
    examples = retrieval.retrieve_examples("doanh thu đơn hàng của tôi theo tháng", k=100, user=user)
    assert examples
    for e in examples:
        assert "{" not in e["sql"]
        r = check_sql(e["sql"], user)
        assert r.allowed, r.reason


def test_seller_example_is_filled_with_their_own_shop():
    best = retrieval.retrieve_examples("shop tôi còn mấy đơn chờ xác nhận", user=USERS[2])[0]
    assert "cua_hang_id = 7" in best["sql"]


def test_odd_customer_code_is_never_put_into_sql():
    user = _user("khach_hang", ma_kh="KH' OR '1'='1")
    assert all("OR '1'" not in e["sql"] for e in retrieval.retrieve_examples("đơn gần nhất của tôi", k=100, user=user))


def test_question_without_accents_finds_the_same_example():
    q = "Tỷ lệ giao trễ của các đơn vị vận chuyển"
    assert retrieval.retrieve_examples(q)[0]["question"] == retrieval.retrieve_examples(retrieval.strip_accents(q))[0]["question"]


def test_embedding_failure_falls_back_to_words(monkeypatch):
    def boom(*_):
        raise RuntimeError("hết hạn mức")
    monkeypatch.setenv("FEW_SHOT_EMBEDDING_MODEL", "x/y")
    monkeypatch.setattr(retrieval, "_vector_scores", boom)
    assert retrieval.retrieve_examples("tỷ lệ hủy đơn năm nay")


# --- Bảng --------------------------------------------------------------------
def test_every_table_has_keywords():
    assert all(t.get("tu_khoa") for t in semantic.load_semantic_layer()["tables"].values())


def test_tables_are_narrowed_but_the_rest_stay_usable():
    tables, _, schema = pipeline.build_context("Có bao nhiêu mã giảm giá loại phần trăm?", USERS[0])
    assert "ma_giam_gia" in tables and "thanh_toan" not in tables
    assert "TABLE demo.thanh_toan" not in schema and "demo.thanh_toan(" in schema


@pytest.mark.parametrize("user", USERS, ids=lambda u: u.role)
def test_schema_never_mentions_a_forbidden_table(user):
    _, _, schema = pipeline.build_context("đơn của khách, đánh giá, giao hàng, doanh thu cửa hàng", user)
    allowed = {t.lower() for t in user.allowed_tables} if user.allowed_tables is not None else semantic.all_table_names()
    for table in semantic.all_table_names() - allowed - set(user.approval_tables):
        assert f"TABLE demo.{table} " not in schema and f"demo.{table}(" not in schema


def test_unclear_question_keeps_the_whole_schema():
    allowed = USERS[1].allowed_tables
    assert retrieval.retrieve_tables("xin chào", allowed) is allowed


def test_switch_off_gives_the_old_prompt(monkeypatch):
    monkeypatch.setenv("RETRIEVAL", "off")
    tables, examples, schema = pipeline.build_context("doanh thu theo tháng", USERS[1])
    assert tables is USERS[1].allowed_tables and examples == [] and schema == semantic.render_schema(tables, None, USERS[1].approval_tables)


def test_follow_up_question_uses_the_previous_topic(monkeypatch):
    seen: list[str] = []
    monkeypatch.setattr(pipeline, "_call", lambda prompt, model: seen.append(prompt) or AIResult(status="ok", sql="SELECT 1"))
    pipeline.generate_sql("còn năm ngoái thì sao?", USERS[0], [Turn("Tỷ lệ giao trễ của từng đơn vị vận chuyển")])
    assert "TABLE demo.v_giao_hang" in seen[0] and "Hỏi: " in seen[0]
