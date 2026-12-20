"""Test cách chấm điểm của bộ đánh giá (eval/matching.py)."""
from decimal import Decimal

from eval.matching import match_relaxed, match_strict


def test_strict_bo_qua_thu_tu_cot_va_dong():
    gold = [("CNTT", 100), ("Luật", 100)]
    pred = [(100, "Luật"), (100, "CNTT")]
    assert match_strict(pred, gold, ordered=False)
    assert match_relaxed(pred, gold, ordered=False)


def test_strict_lam_tron_so():
    assert match_strict([(Decimal("6.7612"),)], [(6.76,)], ordered=False)


def test_thua_cot_sai_khi_chat_dung_khi_chua_du_cot():
    # Câu q004: gold chỉ trả tên khoa, AI trả thêm mã khoa và điểm trung bình.
    gold = [("Công nghệ thông tin",)]
    pred = [("Công nghệ thông tin", "CNTT", Decimal("6.76"))]
    assert not match_strict(pred, gold, ordered=True)
    assert match_relaxed(pred, gold, ordered=True)


def test_thua_cot_nhung_gia_tri_sai_van_sai():
    gold = [("Công nghệ thông tin",)]
    pred = [("Kinh tế", "KT", Decimal("6.50"))]
    assert not match_relaxed(pred, gold, ordered=True)


def test_thieu_cot_thi_sai():
    gold = [("CNTT", 100)]
    pred = [("CNTT",)]
    assert not match_strict(pred, gold, ordered=False)
    assert not match_relaxed(pred, gold, ordered=False)


def test_khac_so_dong_thi_sai():
    gold = [("CNTT",)]
    pred = [("CNTT", 1), ("Luật", 2)]
    assert not match_relaxed(pred, gold, ordered=False)


def test_co_order_by_thi_thu_tu_dong_phai_dung():
    gold = [("2025-1", 0.07), ("2025-2", 0.15)]
    pred_dung = [("2025-1", 0.07, 30), ("2025-2", 0.15, 30)]
    pred_dao = [("2025-2", 0.15, 30), ("2025-1", 0.07, 30)]
    assert match_relaxed(pred_dung, gold, ordered=True)
    assert not match_relaxed(pred_dao, gold, ordered=True)
    assert match_relaxed(pred_dao, gold, ordered=False)


def test_cot_phai_khop_tren_moi_dong_cung_luc():
    # Mỗi dòng khớp với gold ở một cột khác nhau → không được tính đúng.
    gold = [("a",), ("b",)]
    pred = [("a", "x"), ("y", "b")]
    assert not match_relaxed(pred, gold, ordered=False)


def test_ket_qua_rong():
    assert match_strict([], [], ordered=False)
    assert match_relaxed([], [], ordered=False)
    assert not match_relaxed([("a",)], [], ordered=False)


def test_nam_dang_chu_va_dang_so_la_mot():
    assert match_strict([("2025", 10)], [(Decimal("2025"), Decimal("10.00"))], ordered=False)
    assert not match_strict([("2025-01", 10)], [(2025, 10)], ordered=False)


def test_tien_dong_bo_qua_phan_le():
    assert match_strict([(Decimal("1234567.4132"),)], [(1234567,)], ordered=False)
    assert not match_strict([(Decimal("1234568.4"),)], [(1234567,)], ordered=False)
