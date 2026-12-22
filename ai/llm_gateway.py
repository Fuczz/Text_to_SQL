"""LLM gateway: mọi lời gọi LLM trong dự án đều đi qua đây.

- Gọi OpenAI hoặc Gemini qua LiteLLM, cùng một giao diện.
- Model chính lỗi → tự chuyển sang model dự phòng.
- Ghi log số token và độ trễ để theo dõi chi phí.

Cấu hình trong .env:
    LLM_PRIMARY_MODEL=gemini/<tên model>     (cú pháp LiteLLM: <nhà cung cấp>/<model>)
    LLM_FALLBACK_MODEL=openai/<tên model>    (nhiều model: cách nhau bằng dấu phẩy)
    GEMINI_API_KEY=...   OPENAI_API_KEY=...  (LiteLLM tự đọc)
"""
from __future__ import annotations

import logging
import os
import time
from dataclasses import dataclass
from typing import Optional

log = logging.getLogger("ai.llm")


class LLMError(RuntimeError):
    pass


@dataclass
class LLMResponse:
    text: str
    model: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int
    used_fallback: bool
    cost_usd: Optional[float] = None   # None = LiteLLM chưa có giá của model này

    @property
    def total_tokens(self) -> int:
        return self.prompt_tokens + self.completion_tokens


def _cost(model: str, prompt_tokens: int, completion_tokens: int) -> Optional[float]:
    from litellm import cost_per_token
    try:
        return round(sum(cost_per_token(model=model, prompt_tokens=prompt_tokens, completion_tokens=completion_tokens)), 6)
    except Exception:  # noqa: BLE001 — model mới chưa có trong bảng giá
        return None


REST_SECONDS = 120
REST_NO_MONEY = 3600                # hết tiền, hết hạn mức ngày: thử lại sau vài phút cũng vô ích
_NO_MONEY = ("no credits", "insufficient_quota", "exceeded your current quota", "credit balance", "payment required")
_resting: dict[str, float] = {}     # model vừa lỗi → nghỉ đến lúc nào; trong lúc đó câu hỏi đi thẳng model dự phòng


def _available(models: list[str]) -> list[str]:
    ready = [m for m in models if _resting.get(m, 0) < time.monotonic()]
    return ready or models


def _complete(completion, kwargs: dict, retries: int = 2):
    """Lỗi tạm thời (quá tải, quá hạn mức phút) trả về rất nhanh nên đáng thử lại. Quá thời gian chờ thì không:
    người dùng đã đợi đủ lâu, chuyển luôn sang model dự phòng. Hết tiền thì thử lại cũng vô ích."""
    from litellm import exceptions as ex
    started = time.perf_counter()
    for attempt in range(retries + 1):
        try:
            return completion(**kwargs)
        except ex.Timeout:
            raise
        except (ex.ServiceUnavailableError, ex.RateLimitError, ex.InternalServerError) as exc:
            if attempt == retries or time.perf_counter() - started > 8 or "no credits" in str(exc) or "insufficient_quota" in str(exc):
                raise
            time.sleep(1.5 * (attempt + 1))


def configured_models() -> list[str]:
    """Model chính rồi tới các model dự phòng (cách nhau bằng dấu phẩy), theo thứ tự thử."""
    names = [os.getenv("LLM_PRIMARY_MODEL", ""), *os.getenv("LLM_FALLBACK_MODEL", "").split(",")]
    return list(dict.fromkeys(n.strip() for n in names if n.strip()))


def other_model(used: Optional[str]) -> Optional[str]:
    """Một model khác với model vừa dùng và không đang nghỉ vì lỗi. None = chỉ có một model."""
    return next((m for m in configured_models() if m != used and _resting.get(m, 0) < time.monotonic()), None)


def warm_up() -> None:
    """Nạp sẵn LiteLLM lúc khởi động. Để tới câu hỏi đầu tiên mới nạp thì người hỏi phải chờ, trên máy chủ yếu tới hơn 30 giây.
    Gọi thử với câu trả lời giả nên không ra mạng, không tốn token."""
    models = configured_models()
    if not models:
        return
    started = time.perf_counter()
    try:
        from litellm import completion
        completion(model=models[0], messages=[{"role": "user", "content": "a"}], mock_response="ok", drop_params=True)
        _cost(models[0], 1, 1)
        log.info("Đã nạp sẵn LiteLLM sau %.1f giây", time.perf_counter() - started)
    except Exception:  # noqa: BLE001 — chỉ để chạy nhanh hơn; hỏng thật thì câu hỏi đầu tiên sẽ báo lỗi
        log.warning("Chưa nạp sẵn được LiteLLM", exc_info=True)


def chat(
    system: str,
    user: str,
    *,
    model: Optional[str] = None,
    temperature: float = 0.0,
    json_mode: bool = False,
) -> LLMResponse:
    """Gửi một lượt hội thoại. `model` dùng để ép một model cụ thể (ví dụ khi chạy so sánh)."""
    from litellm import completion  # import lười: test backend không cần LiteLLM

    models = [model] if model else _available(configured_models())
    if not models:
        raise LLMError("Chưa cấu hình LLM_PRIMARY_MODEL trong .env")

    timeout = float(os.getenv("LLM_TIMEOUT_SECONDS", "30"))
    # Tổng thời gian cho mọi model: model đầu chậm thì model sau chỉ còn phần còn lại, người hỏi không phải chờ 30 giây
    # nhân với số model rồi mới thấy lỗi.
    deadline = time.monotonic() + float(os.getenv("LLM_TOTAL_SECONDS", "45"))
    errors: list[str] = []

    for index, current in enumerate(models):
        left = deadline - time.monotonic()
        if index and left < 3:
            errors.append(f"{current}: bỏ qua vì đã hết thời gian chờ")
            break
        kwargs = dict(
            model=current,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            temperature=temperature,   # 0 để kết quả ổn định khi chạy đánh giá
            timeout=min(timeout, max(left, 3)),
            num_retries=0,             # tự thử lại ở _complete
            drop_params=True,          # bỏ tham số mà model không hỗ trợ thay vì báo lỗi
        )
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}

        start = time.perf_counter()
        try:
            resp = _complete(completion, kwargs)
        except Exception as exc:  # noqa: BLE001 — model nào lỗi cũng chuyển sang model sau
            log.warning("LLM %s lỗi: %s", current, exc)
            errors.append(f"{current}: {exc}")
            broke = any(words in str(exc).lower() for words in _NO_MONEY)
            _resting[current] = time.monotonic() + (REST_NO_MONEY if broke else REST_SECONDS)
            continue

        usage = getattr(resp, "usage", None)
        result = LLMResponse(
            text=resp.choices[0].message.content or "",
            model=current,
            prompt_tokens=int(getattr(usage, "prompt_tokens", 0) or 0),
            completion_tokens=int(getattr(usage, "completion_tokens", 0) or 0),
            latency_ms=int((time.perf_counter() - start) * 1000),
            used_fallback=not model and current != configured_models()[0],
        )
        result.cost_usd = _cost(current, result.prompt_tokens, result.completion_tokens)
        log.info(
            "llm model=%s in=%s out=%s latency_ms=%s fallback=%s",
            result.model, result.prompt_tokens, result.completion_tokens,
            result.latency_ms, result.used_fallback,
        )
        return result

    raise LLMError("Tất cả model đều lỗi: " + " | ".join(errors))
