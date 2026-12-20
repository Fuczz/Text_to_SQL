"""Phân tích nguyên nhân chạy trên CSDL thử ở máy mình. Dữ liệu mẫu cài sẵn: tháng 2/2026 Tốc Hành 24h giao trễ hàng loạt."""
from __future__ import annotations

import json

import pytest
from sqlalchemy import text

from backend.tests.test_assistant import _ask, _user, ai, client  # noqa: F401 — dùng chung fixture, tự bỏ qua khi không có CSDL thử
from ai import analyze
from backend.app.db import app_engine


@pytest.fixture(autouse=True)
def no_ai(monkeypatch):
    def called(*_a, **_k):
        raise AssertionError("câu này không được gọi AI")
    monkeypatch.setattr(analyze.llm_gateway, "chat", called)


def _seller(shop: int) -> dict[str, str]:
    who = _user("nguoi_ban")
    with app_engine.begin() as conn:
        conn.execute(text("UPDATE app.profiles SET cua_hang_id = :c WHERE user_id = :u"), {"c": shop, "u": who["X-Test-User"]})
    return who


def test_finds_the_planted_cause(client, ai):
    for who in (_user("admin"), _user("quan_ly")):
        out = _ask(client, who, "Vì sao tỷ lệ giao trễ tháng 3/2026 giảm?")
        assert out["status"] == "ok" and ai.calls == 0 and out["query_id"]
        first = out["analysis"]["dimensions"][0]
        assert first["name"] == "Đơn vị vận chuyển" and first["groups"][0]["name"] == "Tốc Hành 24h" and first["groups"][0]["standout"]
        assert "Tốc Hành 24h" in out["explanation"]


def test_parts_match_the_total(client):
    out = _ask(client, _user("admin"), "Vì sao doanh thu tháng 2/2026 giảm?")["analysis"]
    change = out["total"]["change"]
    assert change < 0 and sum(f["contribution"] for f in out["factors"]) == pytest.approx(change)
    by_name = {d["name"]: d for d in out["dimensions"]}
    for name in ("Cửa hàng", "Tỉnh thành nhận hàng", "Kênh đặt hàng"):
        assert by_name[name]["change"] == pytest.approx(change)
    assert {d["period"] for d in out["days"]} == {"now", "then"}


def test_buyers_take_the_normal_road(client, ai):
    out = _ask(client, _user("khach_hang"), "Vì sao số đơn tháng 2 giảm?")
    assert ai.calls == 1 and out["analysis"] is None


def test_each_role_stays_inside_its_rights(client):
    everyone = _ask(client, _user("admin"), "Vì sao doanh thu tháng 11/2026 tăng?")["analysis"]
    seller = _ask(client, _seller(1), "Vì sao doanh thu tháng 11/2026 tăng?")["analysis"]
    assert 0 < seller["total"]["after"] < everyone["total"]["after"] and "Cửa hàng" not in [d["name"] for d in seller["dimensions"]]
    manager = _ask(client, _user("quan_ly"), "Vì sao doanh thu tháng 11/2026 tăng?")["analysis"]
    assert manager["total"]["after"] == everyone["total"]["after"]
    assert not any("demo.v_don_hang" in q or "demo.don_hang" in q for q in manager["queries"])      # bảng phải xin duyệt


def test_seller_cannot_point_at_another_shop(client):
    who, body = _seller(1), {"metric": "doanh_thu", "current": ["2026-11", "2026-11"], "baseline": ["2026-10", "2026-10"]}
    mine = client.post("/analysis", json=body, headers=who).json()["analysis"]["total"]
    assert client.post("/analysis", json={**body, "shop": "Thịnh Vượng"}, headers=who).json()["analysis"]["total"] == mine


def test_scope_uses_real_values_only(client):
    admin, body = _user("admin"), {"metric": "doanh_thu", "current": ["2026-11", "2026-11"], "baseline": ["2026-10", "2026-10"]}
    one = client.post("/analysis", json={**body, "shop": "thinh vuong", "province": "ha noi"}, headers=admin).json()
    assert one["status"] in ("ok", "needs_clarification")
    out = client.post("/analysis", json={**body, "province": "ha noi"}, headers=admin).json()
    assert out["analysis"]["scope"] == ["Hà Nội"] and "Tỉnh thành nhận hàng" not in [d["name"] for d in out["analysis"]["dimensions"]]
    late = client.post("/analysis", json={**body, "metric": "ty_le_tre_han", "province": "ha noi"}, headers=admin).json()
    assert late["status"] == "ok"
    for field in ("shop", "province", "channel"):
        bad = client.post("/analysis", json={**body, field: "x' OR '1'='1"}, headers=admin).json()
        assert bad["status"] == "needs_clarification" and "Không tìm thấy" in bad["clarification"]


@pytest.mark.parametrize("metric", list(analyze.METRICS))
def test_every_metric_runs_for_every_role(client, metric):
    body = {"metric": metric, "current": ["2026-07", "2026-09"], "baseline": ["2026-04", "2026-06"]}
    for who in (_user("admin"), _user("quan_ly"), _seller(1)):
        out = client.post("/analysis", json=body, headers=who).json()
        assert out["status"] == "ok" and out["analysis"]["conclusion"] and out["analysis"]["days"] == []


def test_bad_periods_are_refused(client):
    admin = _user("admin")
    for current, baseline in ((["2026-02", "2026-02"], ["2026-03", "2026-03"]), (["2026-02", "2026-03"], ["2026-01", "2026-01"]), (["x", "y"], ["2026-01"] * 2)):
        r = client.post("/analysis", json={"metric": "so_don", "current": current, "baseline": baseline}, headers=admin)
        assert r.status_code == 422
    empty = client.post("/analysis", json={"metric": "so_don", "current": ["2020-02"] * 2, "baseline": ["2020-01"] * 2}, headers=admin).json()
    assert empty["status"] == "needs_clarification"


def test_stream_and_history(client):
    admin = _user("admin")
    with client.stream("POST", "/ask/stream", json={"question": "Vì sao số đơn tháng 11/2026 tăng?"}, headers=admin) as r:
        events = [json.loads(line[6:]) for line in r.iter_lines() if line.startswith("data: ")]
    assert [e["step"] for e in events[:-1]] == ["lap_ke_hoach", "phan_tich"] and events[-1]["result"]["analysis"]
    assert client.get("/history", headers=admin).json()[0]["question"].startswith("Vì sao số đơn")


def test_monthly_table_suggests_the_why_question(client, ai):
    ai.sql = "SELECT thang, doanh_thu FROM demo.v_doanh_thu_theo_thang WHERE thang >= '2026-01' AND thang <= '2026-06' ORDER BY thang"
    assert _ask(client, _user("admin"), "Doanh thu nửa đầu 2026")["suggestions"][0] == "Vì sao doanh thu tháng 2/2026 giảm?"
