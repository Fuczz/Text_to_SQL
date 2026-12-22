"""API của trợ lý ngoài câu hỏi cơ bản: hỏi có hiện tiến trình, sửa SQL, xuất file, câu thường dùng, ghim kết quả,
phê duyệt truy vấn nhạy cảm, sửa Semantic Layer và duyệt câu mẫu."""
from __future__ import annotations

import json
import logging
import queue
import threading
import time
from typing import Any, Iterator, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, ProgrammingError
from typing_extensions import Annotated

from ai import analyze, describe, llm_gateway, semantic
from ai.types import Turn, UserContext
from backend.app.api import ops
from backend.app.api.manage import require_manager
from backend.app.api.routes import check_daily_limit, prepare_question
from backend.app.auth import get_current_user, require_admin
from backend.app.config import settings
from backend.app.db import QueryError, app_engine, many, quick, run_readonly
from backend.app.guard import check_sql
from backend.app.schemas import AskRequest, AskResponse, Question
from backend.app.services import analysis, ask_service, boards, crosscheck, export, knowledge, memory, reports, runner, slots

router = APIRouter(tags=["tro-ly"])
log = logging.getLogger("backend.assistant")

Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


def _missing(what: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Không tìm thấy {what}")


def _show(sql: str, user: UserContext, chart: Optional[dict] = None) -> dict[str, Any]:
    """Chạy câu đã lưu, đổi lỗi thành thông báo cho người dùng."""
    try:
        return ask_service.show(sql, user, chart)
    except runner.NeedsApproval as exc:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=f"{exc.reason}. Lượt duyệt cũ đã hết hạn hoặc chưa có.") from exc
    except runner.Blocked as exc:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=f"Bạn không còn chạy được câu này: {exc.reason}") from exc
    except QueryError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"CSDL báo lỗi: {exc}") from exc


# ---------------------------------------------------------------- hỏi có hiện tiến trình

@router.post("/ask/stream")
def ask_stream(req: AskRequest, user: UserContext = Depends(get_current_user)) -> StreamingResponse:
    """Như /ask nhưng gửi dần: {"step": "..."} khi sang bước mới, cuối cùng là {"result": AskResponse} hoặc {"error": "..."}."""
    slots.take(user.user_id)
    try:
        history, cid = prepare_question(req, user)
    except BaseException:
        slots.give_back(user.user_id)
        raise
    events: queue.Queue = queue.Queue()

    def work() -> None:
        try:
            resp = ask_service.ask(req.question, user, history, cid, on_step=lambda name: events.put({"step": name}))
            events.put({"result": resp.model_dump()})
        except Exception:  # noqa: BLE001 — luồng riêng: không bắt ở đây thì người dùng chờ mãi
            log.exception("Lỗi khi trả lời câu hỏi")
            events.put({"error": "Máy chủ gặp lỗi khi trả lời. Hãy thử lại."})
        finally:
            slots.give_back(user.user_id)
            events.put(None)

    try:        # chạy ngay ở đây: người dùng ngắt kết nối trước khi nhận dòng đầu thì chỗ vẫn được trả lại
        threading.Thread(target=work, daemon=True).start()
    except RuntimeError:
        slots.give_back(user.user_id)
        raise

    def send() -> Iterator[str]:
        while (event := events.get()) is not None:
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

    return StreamingResponse(send(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ---------------------------------------------------------------- phân tích nguyên nhân

class AnalysisIn(BaseModel):
    """Đổi chỉ số hay kỳ so sánh trên màn hình kết quả: không cần AI hiểu lại câu hỏi."""
    metric: Literal["doanh_thu", "so_don", "ty_le_huy", "ty_le_tra_hang", "ty_le_tre_han"]
    current: list[str] = Field(min_length=2, max_length=2)
    baseline: list[str] = Field(min_length=2, max_length=2)
    shop: Optional[Annotated[str, StringConstraints(max_length=100)]] = None
    province: Optional[Annotated[str, StringConstraints(max_length=100)]] = None
    channel: Optional[Annotated[str, StringConstraints(max_length=100)]] = None


@router.post("/analysis", response_model=AskResponse)
def analyse(body: AnalysisIn, user: UserContext = Depends(get_current_user)) -> AskResponse:
    current, baseline = analyze.valid_period(body.current), analyze.valid_period(body.baseline)
    if not current or not baseline or not analyze.comparable(current, baseline):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Hai kỳ phải dài bằng nhau, tối đa 12 tháng, và kỳ so sánh phải ở trước.")
    plan = analyze.Plan(body.metric, current, baseline, body.shop or None, body.province or None, body.channel or None)
    question = f"Vì sao {analyze.METRICS[body.metric].lower()} {analysis.period_name(current)} thay đổi so với {analysis.period_name(baseline)}?"
    return ask_service.explain_change(plan, question, user)


# ---------------------------------------------------------------- kiểm tra chéo

class CheckIn(BaseModel):
    query_id: UUID


@router.post("/check")
def check_answer(body: CheckIn, user: UserContext = Depends(get_current_user)) -> dict:
    """Nhờ AI viết lại câu truy vấn từ đầu rồi so kết quả. Tính vào hạn mức câu hỏi trong ngày."""
    with quick(app_engine) as conn:
        asked, before = many(
            conn,
            ("SELECT question, sql, status, model FROM app.query_logs WHERE id = :q AND user_id = :u", {"q": body.query_id, "u": user.user_id}),
            ("SELECT p.question, p.sql FROM app.query_logs q JOIN app.query_logs p ON p.conversation_id = q.conversation_id AND p.created_at < q.created_at"
             " WHERE q.id = :q AND q.user_id = :u AND NOT p.hidden AND p.status IN ('ok', 'needs_clarification') ORDER BY p.created_at DESC LIMIT 3",
             {"q": body.query_id, "u": user.user_id}),
        )
    if not asked:
        raise _missing("câu hỏi")
    query = asked[0]
    if query["status"] != "ok" or not query["sql"]:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Chỉ kiểm tra được câu đã có kết quả")
    try:
        with slots.slot(user.user_id):
            if user.role != "admin":
                check_daily_limit(user)
            return crosscheck.check(query["question"], query["sql"], query["model"], user, [Turn(**t) for t in reversed(before)])
    except crosscheck.CannotCheck as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc


# ---------------------------------------------------------------- tạo cả bảng bằng một câu

class BoardIn(BaseModel):
    request: Annotated[Question, Field(min_length=3, max_length=500)]


@router.post("/boards/draft")
def draft_board(body: BoardIn, user: UserContext = Depends(get_current_user)) -> dict:
    """Bản nháp: chưa ghim gì. Người dùng xem, bỏ ô không cần rồi ghim qua /pins."""
    with slots.slot(user.user_id):
        if user.role != "admin":
            check_daily_limit(user)
        return boards.draft(body.request, user)


# ---------------------------------------------------------------- sửa SQL

class SqlIn(BaseModel):
    sql: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10_000)]
    question: Question


@router.post("/sql", response_model=AskResponse)
def run_edited_sql(body: SqlIn, user: UserContext = Depends(require_manager)) -> AskResponse:
    return ask_service.run_sql(body.sql.rstrip("; \n"), body.question, user)


# ---------------------------------------------------------------- xuất file

class ExportIn(BaseModel):
    query_id: UUID
    format: Literal["csv", "xlsx"]


def _own_query(query_id: UUID, user: UserContext) -> dict:
    with quick(app_engine) as conn:
        row = conn.execute(
            text("SELECT question, sql, status FROM app.query_logs WHERE id = :q AND user_id = :u"),
            {"q": query_id, "u": user.user_id},
        ).mappings().first()
    if row is None:
        raise _missing("câu hỏi")
    return dict(row)


@router.post("/export")
def export_result(body: ExportIn, user: UserContext = Depends(get_current_user)) -> Response:
    """Chạy lại câu SQL với quyền hiện tại rồi trả file. Trình duyệt không gửi dữ liệu lên, nên không xuất được thứ mình không thấy."""
    query = _own_query(body.query_id, user)
    if not query["sql"] or query["status"] == "blocked":
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Câu này không có kết quả để xuất")
    try:
        out = runner.run(query["sql"], user, settings.max_export_rows)
    except runner.NeedsApproval as exc:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=exc.reason) from exc
    except (runner.Blocked, QueryError) as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Không xuất được: {exc}") from exc
    note = f"{len(out.rows)} dòng" + (f" đầu tiên (giới hạn {settings.max_export_rows} dòng mỗi file)" if out.truncated else ", đủ kết quả")
    if user.role in ("admin", "quan_ly"):
        with app_engine.begin() as conn:
            ops.log(conn, user.user_id, "Xuất kết quả trợ lý", query["question"][:200], f"{body.format}, {note}")
    data = export.to_csv(out.columns, out.rows) if body.format == "csv" else export.to_xlsx(out.columns, out.rows, query["question"], note)
    return Response(data, media_type="text/csv; charset=utf-8" if body.format == "csv" else export.XLSX, headers={
        "Content-Disposition": f'attachment; filename="ket-qua.{body.format}"',
        "X-Row-Count": str(len(out.rows)), "X-Truncated": str(out.truncated).lower(),
        "Access-Control-Expose-Headers": "X-Row-Count, X-Truncated",
    })


# ---------------------------------------------------------------- câu thường dùng

class QuestionIn(BaseModel):
    question: Question


@router.get("/favorites")
def favorites(user: UserContext = Depends(get_current_user)) -> dict:
    """saved: câu tự lưu; frequent: câu đã hỏi từ hai lần trở lên mà chưa lưu."""
    with quick(app_engine) as conn:
        saved, frequent = many(
            conn,
            ("SELECT id, question FROM app.favorite_questions WHERE user_id = :u ORDER BY created_at DESC", {"u": user.user_id}),
            ("SELECT min(question) AS question, count(*) AS times, (array_agg(sql ORDER BY created_at DESC))[1] AS sql FROM app.query_logs q"
             " WHERE user_id = :u AND status = 'ok' AND NOT hidden AND NOT dismissed AND question NOT LIKE :check"
             " AND NOT EXISTS (SELECT 1 FROM app.favorite_questions f WHERE f.user_id = :u AND lower(f.question) = lower(q.question))"
             " GROUP BY lower(question) HAVING count(*) >= 2 ORDER BY 2 DESC, max(created_at) DESC LIMIT 30",
             {"u": user.user_id, "check": crosscheck.LOG_PREFIX + "%"}),
        )
    # Câu hỏi về bảng không còn trong hệ thống thì bấm vào cũng không ra gì.
    shown = [{"question": f["question"], "times": f["times"]} for f in frequent if memory.on_known_tables(f["sql"])]
    return {"saved": saved, "frequent": shown[:5]}


@router.post("/favorites/dismiss")
def dismiss_frequent(body: QuestionIn, user: UserContext = Depends(get_current_user)) -> dict:
    """Bỏ một câu khỏi mục "Bạn hay hỏi". Hỏi lại thêm hai lần nữa thì câu đó hiện lại."""
    with quick(app_engine) as conn:
        conn.execute(text("UPDATE app.query_logs SET dismissed = true WHERE user_id = :u AND lower(question) = lower(:q)"),
                     {"u": user.user_id, "q": body.question})
    return {"status": "ok"}


@router.post("/favorites", status_code=status.HTTP_201_CREATED)
def add_favorite(body: QuestionIn, user: UserContext = Depends(get_current_user)) -> dict:
    with app_engine.begin() as conn:
        count = conn.execute(text("SELECT count(*) FROM app.favorite_questions WHERE user_id = :u"), {"u": user.user_id}).scalar_one()
        if count >= 50:
            raise HTTPException(status.HTTP_409_CONFLICT, detail="Đã lưu 50 câu. Bỏ bớt câu cũ rồi lưu tiếp.")
        conn.execute(text("INSERT INTO app.favorite_questions (user_id, question) VALUES (:u, :q) ON CONFLICT (user_id, question) DO NOTHING"),
                     {"u": user.user_id, "q": body.question})
    return {"status": "ok"}


@router.delete("/favorites/{favorite_id}")
def remove_favorite(favorite_id: UUID, user: UserContext = Depends(get_current_user)) -> dict:
    with quick(app_engine) as conn:
        conn.execute(text("DELETE FROM app.favorite_questions WHERE id = :i AND user_id = :u"), {"i": favorite_id, "u": user.user_id})
    return {"status": "ok"}


# ---------------------------------------------------------------- ghim lên Dashboard cá nhân

class PinIn(BaseModel):
    query_id: UUID
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    chart: Optional[dict[str, Annotated[str, StringConstraints(max_length=100)]]] = None


class PinOrder(BaseModel):
    ids: list[UUID] = Field(max_length=50)


@router.get("/pins")
def pins(user: UserContext = Depends(get_current_user)) -> list[dict]:
    with quick(app_engine) as conn:
        rows = conn.execute(text("SELECT id, title, question, sql, chart, created_at FROM app.pins WHERE user_id = :u ORDER BY position, created_at"),
                            {"u": user.user_id}).mappings().all()
    return [{**r, "id": str(r["id"]), "created_at": r["created_at"].isoformat()} for r in rows]


@router.post("/pins", status_code=status.HTTP_201_CREATED)
def add_pin(body: PinIn, user: UserContext = Depends(get_current_user)) -> dict:
    query = _own_query(body.query_id, user)
    if query["status"] != "ok":
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Chỉ ghim được câu đã có kết quả")
    with app_engine.begin() as conn:
        count = conn.execute(text("SELECT count(*) FROM app.pins WHERE user_id = :u"), {"u": user.user_id}).scalar_one()
        if count >= 20:
            raise HTTPException(status.HTTP_409_CONFLICT, detail="Đã ghim 20 ô. Bỏ bớt rồi ghim tiếp.")
        new = conn.execute(
            text("INSERT INTO app.pins (user_id, title, question, sql, chart, position) VALUES (:u, :t, :q, :s, CAST(:c AS jsonb),"
                 " (SELECT coalesce(max(position), 0) + 1 FROM app.pins WHERE user_id = :u)) RETURNING id"),
            {"u": user.user_id, "t": body.title, "q": query["question"], "s": query["sql"], "c": json.dumps(body.chart) if body.chart else None},
        ).scalar_one()
    return {"id": str(new)}


@router.post("/pins/{pin_id}/run")
def run_pin(pin_id: UUID, user: UserContext = Depends(get_current_user)) -> dict:
    with quick(app_engine) as conn:
        pin = conn.execute(text("SELECT sql, chart FROM app.pins WHERE id = :i AND user_id = :u"), {"i": pin_id, "u": user.user_id}).mappings().first()
    if pin is None:
        raise _missing("ô đã ghim")
    return _show(pin["sql"], user, pin["chart"])


@router.put("/pins/order")
def order_pins(body: PinOrder, user: UserContext = Depends(get_current_user)) -> dict:
    with app_engine.begin() as conn:
        for position, pin_id in enumerate(body.ids):
            conn.execute(text("UPDATE app.pins SET position = :p WHERE id = :i AND user_id = :u"), {"p": position, "i": pin_id, "u": user.user_id})
    return {"status": "ok"}


@router.delete("/pins/{pin_id}")
def remove_pin(pin_id: UUID, user: UserContext = Depends(get_current_user)) -> dict:
    with quick(app_engine) as conn:
        conn.execute(text("DELETE FROM app.pins WHERE id = :i AND user_id = :u"), {"i": pin_id, "u": user.user_id})
    return {"status": "ok"}


# ---------------------------------------------------------------- báo cáo qua email

class ReportIn(BaseModel):
    weekly_day: Optional[int] = Field(default=None, ge=1, le=7)
    alerts: bool = False
    hour: int = Field(default=7, ge=0, le=23)


TEST_SECONDS = 60
_last_test: dict[str, float] = {}


@router.get("/reports")
def report_settings(user: UserContext = Depends(get_current_user)) -> dict:
    try:
        with quick(app_engine) as conn:
            row = conn.execute(text("SELECT weekly_day, alerts, hour, last_error FROM app.report_settings WHERE user_id = :u"),
                               {"u": user.user_id}).mappings().first()
    except ProgrammingError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail="Chưa chạy migration 006 nên chưa dùng được báo cáo qua email") from exc
    return {**(row or {"weekly_day": None, "alerts": False, "hour": 7, "last_error": None}),
            "email": reports.address_of(user.user_id), "ready": reports.configured(),
            "telegram": reports.telegram_chat(user.user_id) is not None, "bot": bool(settings.telegram_bot_token)}


@router.put("/reports")
def save_report_settings(body: ReportIn, user: UserContext = Depends(get_current_user)) -> dict:
    with quick(app_engine) as conn:
        conn.execute(
            text("INSERT INTO app.report_settings (user_id, weekly_day, alerts, hour) VALUES (:u, :d, :a, :h) ON CONFLICT (user_id) DO UPDATE"
                 " SET weekly_day = :d, alerts = :a, hour = :h, retry_after = NULL, last_error = NULL, updated_at = now()"),
            {"u": user.user_id, "d": body.weekly_day, "a": body.alerts, "h": body.hour})
    return {"status": "ok"}


@router.get("/reports/preview")
def preview_report(user: UserContext = Depends(get_current_user)) -> dict:
    subject, html, _ = reports.compose(reports.collect(user))
    return {"subject": subject, "html": html}


@router.post("/reports/test")
def send_test_report(user: UserContext = Depends(get_current_user)) -> dict:
    """Gửi ngay một bản tới email của chính mình."""
    if not reports.configured():
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Máy chủ chưa cấu hình gửi email")
    to = reports.address_of(user.user_id)
    if to is None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Tài khoản chưa có email đã xác nhận")
    if time.monotonic() - _last_test.get(user.user_id, -TEST_SECONDS) < TEST_SECONDS:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail="Vừa gửi rồi. Chờ một phút rồi gửi lại.")
    _last_test[user.user_id] = time.monotonic()
    try:
        reports.send(to, *reports.compose(reports.collect(user)))
    except reports.MailError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    return {"status": "ok"}


# ---------------------------------------------------------------- phê duyệt truy vấn nhạy cảm

class ApprovalIn(BaseModel):
    query_id: UUID
    reason: Short


class DecisionIn(BaseModel):
    approve: bool
    show_pii: bool = False
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


APPROVAL_COLUMNS = """a.id, a.question, a.sql, a.tables, a.reason, a.show_pii, a.note, a.created_at, a.decided_at, a.expires_at,
  CASE WHEN a.status = 'da_duyet' AND a.expires_at <= now() THEN 'het_han' ELSE a.status END AS status"""


@router.post("/approvals", status_code=status.HTTP_201_CREATED)
def request_approval(body: ApprovalIn, user: UserContext = Depends(get_current_user)) -> dict:
    query = _own_query(body.query_id, user)
    if query["status"] != "needs_approval":
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Câu này không cần duyệt")
    tables = check_sql(query["sql"], user).needs_approval
    if not tables:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Câu này không cần duyệt nữa, hãy hỏi lại")
    try:
        with app_engine.begin() as conn:
            new = conn.execute(
                text("INSERT INTO app.approval_requests (user_id, query_id, question, sql, tables, reason)"
                     " VALUES (:u, :q, :question, :s, :t, :r) RETURNING id"),
                {"u": user.user_id, "q": body.query_id, "question": query["question"], "s": query["sql"], "t": tables, "r": body.reason},
            ).scalar_one()
    except IntegrityError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Câu này đang chờ duyệt rồi") from exc
    return {"id": str(new)}


@router.get("/approvals")
def approvals(user: UserContext = Depends(get_current_user)) -> list[dict]:
    """Admin thấy mọi yêu cầu, người khác chỉ thấy yêu cầu của mình."""
    with quick(app_engine) as conn:
        found = many(
            conn,
            (f"SELECT {APPROVAL_COLUMNS}, p.full_name AS requester, p.role, a.user_id = :u AS mine"
             " FROM app.approval_requests a LEFT JOIN app.profiles p ON p.user_id = a.user_id"
             " WHERE :all OR a.user_id = :u ORDER BY (a.status = 'cho_duyet') DESC, a.created_at DESC LIMIT 200",
             {"u": user.user_id, "all": user.role == "admin"}),
        )[0]
    return found


@router.post("/approvals/{request_id}/decide")
def decide(request_id: UUID, body: DecisionIn, admin: UserContext = Depends(require_admin)) -> dict:
    if not body.approve and not body.note:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Hãy ghi lý do từ chối")
    with app_engine.begin() as conn:
        question = conn.execute(
            text("UPDATE app.approval_requests SET status = :s, show_pii = :p, note = nullif(:n, ''), decided_by = :a, decided_at = now(),"
                 " expires_at = CASE WHEN :ok THEN now() + make_interval(hours => :h) END"
                 " WHERE id = :i AND status = 'cho_duyet' RETURNING question"),
            {"s": "da_duyet" if body.approve else "tu_choi", "p": body.approve and body.show_pii, "n": body.note, "a": admin.user_id,
             "ok": body.approve, "h": settings.approval_hours, "i": request_id},
        ).scalar_one_or_none()
        if question is None:
            raise HTTPException(status.HTTP_409_CONFLICT, detail="Yêu cầu không còn chờ duyệt")
        action = ("Duyệt truy vấn, cho xem thông tin cá nhân" if body.show_pii else "Duyệt truy vấn") if body.approve else "Từ chối truy vấn"
        ops.log(conn, admin.user_id, action, question[:200], body.note or None)
    return {"status": "ok"}


@router.post("/approvals/{request_id}/run")
def run_approved(request_id: UUID, user: UserContext = Depends(get_current_user)) -> dict:
    """Chỉ người xin mới chạy được. Guard, quyền và hạn duyệt được kiểm tra lại ngay lúc chạy (runner.run)."""
    with quick(app_engine) as conn:
        sql = conn.execute(text("SELECT sql FROM app.approval_requests WHERE id = :i AND user_id = :u AND status = 'da_duyet'"),
                           {"i": request_id, "u": user.user_id}).scalar_one_or_none()
    if sql is None:
        raise _missing("yêu cầu đã duyệt")
    return _show(sql, user)


# ---------------------------------------------------------------- Semantic Layer

class LayerIn(BaseModel):
    base_version: int
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    tables: dict[str, dict[str, Any]] = {}
    metrics: Optional[dict[str, dict[str, Any]]] = None
    synonyms: Optional[dict[str, str]] = None


def _save_layer(content: dict, note: str, admin: UserContext, base: Optional[int] = None) -> int:
    """base: phiên bản mà người sửa đang xem. Khóa bảng rồi mới so, để hai người lưu cùng lúc không đè lên nhau."""
    with app_engine.begin() as conn:
        conn.execute(text("LOCK TABLE app.semantic_versions IN EXCLUSIVE MODE"))
        if base is not None and base != conn.execute(text("SELECT coalesce(max(id), 0) FROM app.semantic_versions")).scalar_one():
            raise HTTPException(status.HTTP_409_CONFLICT, detail="Có người vừa sửa Semantic Layer. Tải lại trang rồi sửa tiếp.")
        new = conn.execute(
            text("INSERT INTO app.semantic_versions (content, note, created_by) VALUES (CAST(:c AS jsonb), nullif(:n, ''), :u) RETURNING id"),
            {"c": json.dumps(content, ensure_ascii=False), "n": note, "u": admin.user_id},
        ).scalar_one()
        ops.log(conn, admin.user_id, "Sửa Semantic Layer", f"Phiên bản {new}", note or None)
    knowledge.load()
    return new


@router.put("/semantic-layer")
def put_layer(body: LayerIn, admin: UserContext = Depends(require_admin)) -> dict:
    try:
        content = knowledge.clean_overlay(body.model_dump(include={"tables", "metrics", "synonyms"}))
    except (ValueError, AttributeError) as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    return {"version": _save_layer(content, body.note, admin, body.base_version)}


@router.get("/semantic-layer/versions")
def layer_versions(_: UserContext = Depends(require_admin)) -> dict:
    with quick(app_engine) as conn:
        found = many(conn, ("SELECT v.id, v.note, v.created_at, p.full_name AS author FROM app.semantic_versions v"
                            " LEFT JOIN app.profiles p ON p.user_id = v.created_by ORDER BY v.id DESC LIMIT 50", {}))[0]
    return {"current": semantic.version(), "versions": found}


@router.post("/semantic-layer/versions/{version}/restore")
def restore_layer(version: int, admin: UserContext = Depends(require_admin)) -> dict:
    """Phiên bản 0 là nguyên bản trong file. Khôi phục tạo ra phiên bản mới, không xóa lịch sử."""
    content: Any = {}
    if version:
        with quick(app_engine) as conn:
            content = conn.execute(text("SELECT content FROM app.semantic_versions WHERE id = :i"), {"i": version}).scalar_one_or_none()
        if content is None:
            raise _missing("phiên bản")
    return {"version": _save_layer(content, f"Khôi phục {'bản gốc' if not version else f'phiên bản {version}'}", admin)}


class TableIn(BaseModel):
    table: Annotated[str, StringConstraints(max_length=100)]


@router.post("/semantic-layer/suggest")
def suggest_descriptions(body: TableIn, admin: UserContext = Depends(require_admin)) -> dict:
    """AI đọc tên cột và vài giá trị mẫu rồi đề xuất mô tả. Không lưu gì; cột dữ liệu cá nhân không gửi giá trị."""
    spec = (semantic.load_semantic_layer().get("tables") or {}).get(body.table)
    if spec is None:
        raise _missing("bảng")
    columns = [c for c in spec["columns"] if c not in semantic.pii_columns(body.table)]
    picks = ", ".join(f"(SELECT array_agg(v) FROM (SELECT DISTINCT left({c}::text, 60) AS v FROM demo.{body.table} WHERE {c} IS NOT NULL LIMIT 8) s) AS {c}"
                      for c in columns)
    try:
        _, rows, _ = run_readonly(f"SELECT {picks}", admin, 1)
        suggestion, meta = describe.suggest(body.table, spec, dict(zip(columns, rows[0])))
    except (QueryError, llm_gateway.LLMError, ValueError) as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, detail=f"AI chưa đề xuất được: {str(exc)[:200]}") from exc
    return {"suggestion": suggestion, "model": meta["model"], "cost_usd": meta["cost_usd"]}


# ---------------------------------------------------------------- câu mẫu lấy từ phản hồi

class ExampleIn(BaseModel):
    query_id: UUID
    question: Question
    sql: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10_000)]


@router.get("/admin/examples")
def examples(_: UserContext = Depends(require_admin)) -> dict:
    """waiting: câu được người dùng bấm Đúng mà chưa thành câu mẫu; learned: câu mẫu đã nhận từ phản hồi."""
    with quick(app_engine) as conn:
        waiting, learned = many(
            conn,
            ("""
             SELECT DISTINCT ON (lower(l.question)) l.id, l.question, l.sql, l.created_at, p.role, p.cua_hang_id, p.ma_kh, f.comment
             FROM app.feedback f JOIN app.query_logs l ON l.id = f.query_id LEFT JOIN app.profiles p ON p.user_id = l.user_id
             WHERE f.rating = 1 AND l.status = 'ok' AND l.sql IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM app.few_shot_examples e WHERE e.query_id = l.id OR lower(e.question) = lower(l.question))
               AND NOT EXISTS (SELECT 1 FROM app.feedback g WHERE g.query_id = l.id AND g.rating = -1 AND g.created_at > f.created_at)
             ORDER BY lower(l.question), l.created_at DESC LIMIT 100
             """, {}),
            ("SELECT id, question, sql, verified, created_at FROM app.few_shot_examples WHERE NOT (:tag = ANY(tags)) ORDER BY created_at DESC",
             {"tag": knowledge.FILE_TAG}),
        )
    for w in waiting:
        w["sql"] = knowledge.generalize(w["sql"], w["role"], w.pop("cua_hang_id"), w.pop("ma_kh"))
        w["problem"] = knowledge.problem_with(w["question"], w["sql"])
    return {"waiting": waiting, "learned": learned}


@router.post("/admin/examples", status_code=status.HTTP_201_CREATED)
def accept_example(body: ExampleIn, admin: UserContext = Depends(require_admin)) -> dict:
    sql = body.sql.rstrip("; \n")
    problem = knowledge.problem_with(body.question, sql)
    if problem:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail=problem)
    try:
        with app_engine.begin() as conn:
            new = conn.execute(
                text("INSERT INTO app.few_shot_examples (question, sql, tags, verified, query_id) VALUES (:q, :s, ARRAY['phan_hoi'], true, :i) RETURNING id"),
                {"q": body.question, "s": sql, "i": body.query_id},
            ).scalar_one()
            ops.log(conn, admin.user_id, "Nhận câu mẫu cho AI", body.question[:200])
    except IntegrityError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Câu này đã là câu mẫu hoặc không còn trong nhật ký") from exc
    knowledge.load()
    return {"id": str(new)}


@router.delete("/admin/examples/{example_id}")
def drop_example(example_id: UUID, admin: UserContext = Depends(require_admin)) -> dict:
    with app_engine.begin() as conn:
        question = conn.execute(text("DELETE FROM app.few_shot_examples WHERE id = :i AND NOT (:tag = ANY(tags)) RETURNING question"),
                                {"i": example_id, "tag": knowledge.FILE_TAG}).scalar_one_or_none()
        if question is None:
            raise _missing("câu mẫu")
        ops.log(conn, admin.user_id, "Bỏ câu mẫu của AI", question[:200])
    knowledge.load()
    return {"status": "ok"}
