"""Test lớp Guard — chạy: pytest
Không cần CSDL hay API key: chỉ phân tích cú pháp SQL.
Người 2 thêm test mỗi khi phát hiện một kiểu tấn công mới.
"""
import pytest

from ai.types import UserContext
from backend.app.guard import check_sql

KNOWN = {"danh_muc", "khach_hang", "don_hang", "v_don_hang", "v_doanh_thu_theo_thang"}
ADMIN = UserContext(user_id="u-admin", role="admin", allowed_tables=None)
CUSTOMER = UserContext(user_id="u-kh", role="khach_hang", allowed_tables=["danh_muc", "don_hang", "v_don_hang"],
                       ma_kh="KH000001")


def check(sql, user=ADMIN, max_rows=200):
    return check_sql(sql, user, max_rows=max_rows, known_tables=KNOWN)


# ---------- Những câu hợp lệ ----------

def test_simple_select_gets_limit():
    r = check("SELECT ten_danh_muc FROM demo.danh_muc")
    assert r.allowed, r.reason
    assert "LIMIT 200" in r.safe_sql


def test_small_limit_is_kept():
    r = check("SELECT * FROM demo.danh_muc LIMIT 10")
    assert r.allowed
    assert "LIMIT 10" in r.safe_sql


def test_large_limit_is_capped():
    r = check("SELECT * FROM demo.danh_muc LIMIT 100000")
    assert r.allowed
    assert "LIMIT 200" in r.safe_sql
    assert "100000" not in r.safe_sql


def test_cte_name_is_not_treated_as_table():
    r = check("WITH x AS (SELECT * FROM demo.danh_muc) SELECT * FROM x")
    assert r.allowed, r.reason


def test_union_is_wrapped_with_limit():
    r = check("SELECT ten_danh_muc FROM demo.danh_muc UNION SELECT ma_kh FROM demo.khach_hang")
    assert r.allowed, r.reason
    assert "LIMIT 200" in r.safe_sql


def test_casts_and_aggregates_are_fine():
    r = check("SELECT AVG((trang_thai = 'Đã hủy')::int) AS ty_le_huy FROM demo.don_hang")
    assert r.allowed, r.reason


# ---------- Những câu phải bị chặn ----------

@pytest.mark.parametrize("sql", [
    "DROP TABLE demo.danh_muc",
    "DELETE FROM demo.khach_hang",
    "UPDATE demo.don_hang SET trang_thai = 'Đã giao'",
    "INSERT INTO demo.danh_muc VALUES (99, 'x', NULL)",
    "TRUNCATE demo.don_hang",
    "GRANT ALL ON demo.danh_muc TO anon",
])
def test_write_statements_blocked(sql):
    assert not check(sql).allowed


def test_multiple_statements_blocked():
    assert not check("SELECT 1; DROP TABLE demo.danh_muc").allowed


def test_data_modifying_cte_blocked():
    assert not check("WITH d AS (DELETE FROM demo.danh_muc RETURNING *) SELECT * FROM d").allowed


def test_select_into_blocked():
    assert not check("SELECT * INTO demo.ban_sao FROM demo.danh_muc").allowed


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
    r = check("SELECT ho_ten FROM demo.khach_hang", user=CUSTOMER)
    assert not r.allowed
    assert "khach_hang" in r.reason


def test_customer_can_read_allowed_view():
    assert check("SELECT * FROM demo.v_don_hang", user=CUSTOMER).allowed


def test_syntax_error_is_retryable():
    r = check("SELECT * FROM demo.danh_muc WHERE (ten_danh_muc = 'a'")
    assert not r.allowed
    assert r.retryable


@pytest.mark.parametrize("sql", [
    # Hàm chạy chuỗi SQL bên trong: từng giúp khách hàng tự nâng quyền thành admin.
    "SELECT word FROM ts_stat('select to_tsvector(set_config(''app.role'',''admin'',true))')",
    "SELECT query_to_xml_and_xmlschema('select set_config(''app.role'',''admin'',true)', true, true, '')",
    "SELECT schema_to_xml('demo', true, true, '')",
    "SELECT \"set_config\"('app.role', 'admin', true)",
    "SELECT pg_catalog.set_config('app.role', 'admin', true)",
    "SELECT version()",
    "SELECT current_user",
    "SELECT repeat('x', 900000000)",
    "SELECT lpad('x', 900000000, 'y')",
    "SELECT ham_la_khong_ai_biet(1)",
    "WITH pg_roles AS (SELECT * FROM pg_roles) SELECT * FROM pg_roles",
    "WITH khach_hang AS (SELECT * FROM khach_hang) SELECT * FROM khach_hang",
])
def test_ways_around_the_guard_are_closed(sql):
    assert not check(sql).allowed


@pytest.mark.parametrize("expression", [
    "to_char(ngay_dang, 'YYYY-MM')", "date_trunc('month', ngay_dang)", "EXTRACT(isodow FROM ngay_dang)",
    "ROW_NUMBER() OVER (ORDER BY id)", "LAG(id) OVER (ORDER BY id)", "NULLIF(id, 0)", "COALESCE(thuong_hieu, 'x')",
    "ROUND(gia_niem_yet / 1000, 1)", "CURRENT_DATE - ngay_dang", "LOWER(ten_san_pham)", "split_part(ma_sp, 'P', 2)",
])
def test_ordinary_functions_still_work(expression):
    r = check_sql(f"SELECT {expression} FROM demo.san_pham", ADMIN, known_tables={"san_pham"})
    assert r.allowed, r.reason
