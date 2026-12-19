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

    @property
    def total_tokens(self) -> int:
        return self.prompt_tokens + self.completion_tokens


def configured_models() -> list[str]:
    """Model chính rồi tới các model dự phòng (cách nhau bằng dấu phẩy), theo thứ tự thử."""
    names = [os.getenv("LLM_PRIMARY_MODEL", ""), *os.getenv("LLM_FALLBACK_MODEL", "").split(",")]
    return list(dict.fromkeys(n.strip() for n in names if n.strip()))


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

    models = [model] if model else configured_models()
    if not models:
        raise LLMError("Chưa cấu hình LLM_PRIMARY_MODEL trong .env")

    timeout = float(os.getenv("LLM_TIMEOUT_SECONDS", "30"))
    errors: list[str] = []

    for index, current in enumerate(models):
        kwargs = dict(
            model=current,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            temperature=temperature,   # 0 để kết quả ổn định khi chạy đánh giá
            timeout=timeout,
            num_retries=2,             # tự thử lại khi lỗi tạm thời (429, 5xx)
            drop_params=True,          # bỏ tham số mà model không hỗ trợ thay vì báo lỗi
        )
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}

        start = time.perf_counter()
        try:
            resp = completion(**kwargs)
        except Exception as exc:  # noqa: BLE001 — model nào lỗi cũng chuyển sang model sau
            log.warning("LLM %s lỗi: %s", current, exc)
            errors.append(f"{current}: {exc}")
            continue

        usage = getattr(resp, "usage", None)
        result = LLMResponse(
            text=resp.choices[0].message.content or "",
            model=current,
            prompt_tokens=int(getattr(usage, "prompt_tokens", 0) or 0),
            completion_tokens=int(getattr(usage, "completion_tokens", 0) or 0),
            latency_ms=int((time.perf_counter() - start) * 1000),
            used_fallback=index > 0,
        )
        log.info(
            "llm model=%s in=%s out=%s latency_ms=%s fallback=%s",
            result.model, result.prompt_tokens, result.completion_tokens,
            result.latency_ms, result.used_fallback,
        )
        return result

    raise LLMError("Tất cả model đều lỗi: " + " | ".join(errors))
