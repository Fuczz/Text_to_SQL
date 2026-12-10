"""Test lớp Guard — chạy: pytest
Không cần CSDL hay API key: chỉ phân tích cú pháp SQL.
Người 2 thêm test mỗi khi phát hiện một kiểu tấn công mới.
"""
import pytest

from ai.types import UserContext
from backend.app.guard import check_sql

KNOWN = {"khoa", "sinh_vien", "ket_qua", "v_ket_qua_hoc_tap", "v_ket_qua_theo_khoa"}
ADMIN = UserContext(user_id="u-admin", role="admin", allowed_tables=None)
STUDENT = UserContext(user_id="u-sv", role="sinh_vien", allowed_tables=["khoa", "ket_qua", "v_ket_qua_hoc_tap"],
                      ma_sv="SV00001")


def check(sql, user=ADMIN, max_rows=200):
    return check_sql(sql, user, max_rows=max_rows, known_tables=KNOWN)


# ---------- Những câu hợp lệ ----------

def test_simple_select_gets_limit():
    r = check("SELECT ten_khoa FROM demo.khoa")
    assert r.allowed, r.reason
    assert "LIMIT 200" in r.safe_sql


def test_small_limit_is_kept():
    r = check("SELECT * FROM demo.khoa LIMIT 10")
    assert r.allowed
    assert "LIMIT 10" in r.safe_sql


def test_large_limit_is_capped():
    r = check("SELECT * FROM demo.khoa LIMIT 100000")
    assert r.allowed
    assert "LIMIT 200" in r.safe_sql
    assert "100000" not in r.safe_sql


def test_cte_name_is_not_treated_as_table():
    r = check("WITH x AS (SELECT * FROM demo.khoa) SELECT * FROM x")
    assert r.allowed, r.reason


def test_union_is_wrapped_with_limit():
    r = check("SELECT ten_khoa FROM demo.khoa UNION SELECT ma_khoa FROM demo.khoa")
    assert r.allowed, r.reason
    assert "LIMIT 200" in r.safe_sql


def test_casts_and_aggregates_are_fine():
    r = check("SELECT AVG((diem_tong_ket < 4)::int) AS ty_le_rot FROM demo.ket_qua")
    assert r.allowed, r.reason


# ---------- Những câu phải bị chặn ----------

@pytest.mark.parametrize("sql", [
    "DROP TABLE demo.khoa",
    "DELETE FROM demo.sinh_vien",
    "UPDATE demo.ket_qua SET diem_tong_ket = 10",
    "INSERT INTO demo.khoa VALUES (99, 'x', 'X')",
    "TRUNCATE demo.ket_qua",
    "GRANT ALL ON demo.khoa TO anon",
])
def test_write_statements_blocked(sql):
    assert not check(sql).allowed


def test_multiple_statements_blocked():
    assert not check("SELECT 1; DROP TABLE demo.khoa").allowed


def test_data_modifying_cte_blocked():
    assert not check("WITH d AS (DELETE FROM demo.khoa RETURNING *) SELECT * FROM d").allowed


def test_select_into_blocked():
    assert not check("SELECT * INTO demo.ban_sao FROM demo.khoa").allowed


@pytest.mark.parametrize("sql", [
    "SELECT set_config('app.role', 'admin', true)",
    "SELECT current_setting('app.role')",
    "SELECT pg_sleep(10)",
    "SELECT pg_read_file('/etc/passwd')",
])
def test_dangerous_functions_blocked(sql):
    assert not check(sql).allowed


@pytest.mark.parametrize("sql", [
    "SELECT * FROM pg_catalog.pg_user",
    "SELECT * FROM information_schema.tables",
    "SELECT * FROM app.query_logs",
    "SELECT * FROM auth.users",
    "SELECT * FROM pg_user",          # không ghi schema nhưng vẫn là bảng hệ thống
])
def test_other_schemas_and_system_tables_blocked(sql):
    assert not check(sql).allowed


def test_role_cannot_read_table_outside_its_list():
    r = check("SELECT ho_ten FROM demo.sinh_vien", user=STUDENT)
    assert not r.allowed
    assert "sinh_vien" in r.reason


def test_student_can_read_allowed_view():
    assert check("SELECT * FROM demo.v_ket_qua_hoc_tap", user=STUDENT).allowed


def test_syntax_error_is_retryable():
    r = check("SELECT * FROM demo.khoa WHERE (ten_khoa = 'a'")
    assert not r.allowed
    assert r.retryable
