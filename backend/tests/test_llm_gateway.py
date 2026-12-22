"""Thử lại và chuyển model khi nhà cung cấp lỗi, không gọi mạng."""
import types

import litellm
import pytest
from litellm import exceptions as ex

from ai import llm_gateway


def _reply():
    return types.SimpleNamespace(choices=[types.SimpleNamespace(message=types.SimpleNamespace(content="{}"))],
                                 usage=types.SimpleNamespace(prompt_tokens=1, completion_tokens=1))


@pytest.mark.parametrize("error,tries", [
    (lambda: ex.ServiceUnavailableError("503", "gemini", "a"), 3),
    (lambda: ex.Timeout("chậm", "a", "gemini"), 1),
    (lambda: ex.RateLimitError("You have no credits remaining", "openai", "a"), 1),
])
def test_when_to_retry_before_falling_back(monkeypatch, error, tries):
    calls = []

    def completion(**kw):
        calls.append(kw["model"])
        if kw["model"] == "a":
            raise error()
        return _reply()

    monkeypatch.setattr(litellm, "completion", completion)
    monkeypatch.setattr(llm_gateway.time, "sleep", lambda _s: None)
    monkeypatch.setattr(llm_gateway, "configured_models", lambda: ["a", "b"])
    monkeypatch.setattr(llm_gateway, "_resting", {})
    out = llm_gateway.chat("s", "u")
    assert calls == ["a"] * tries + ["b"] and out.used_fallback
    calls.clear()
    assert llm_gateway.chat("s", "u").used_fallback and calls == ["b"]        # a đang nghỉ
    with pytest.raises(llm_gateway.LLMError):
        llm_gateway.chat("s", "u", model="a")                                 # ép model (chạy đánh giá) thì không được tự đổi


def test_provider_errors_are_not_shown_to_the_user(monkeypatch):
    from ai import pipeline

    def down(*_a, **_k):
        raise llm_gateway.LLMError('Tất cả model đều lỗi: gemini: litellm.ServiceUnavailableError {"code": 503} https://platform.openai.com')

    monkeypatch.setattr(pipeline.llm_gateway, "chat", down)
    out = pipeline._call("câu hỏi", None)
    assert out.status == "error" and "hỏi lại" in out.explanation
    assert not any(word in out.explanation for word in ("litellm", "503", "http", "gemini"))


def test_all_models_share_one_waiting_time(monkeypatch):
    """Model đầu ăn gần hết thời gian thì model sau chỉ được phần còn lại; hết hẳn thì báo lỗi luôn."""
    clock, waits = [0.0], []

    def completion(**kw):
        waits.append((kw["model"], kw["timeout"]))
        clock[0] += {"a": 30, "b": 13.5}.get(kw["model"], 0)
        raise ex.Timeout("chậm", kw["model"], "gemini")

    monkeypatch.setattr(litellm, "completion", completion)
    monkeypatch.setattr(llm_gateway.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(llm_gateway, "configured_models", lambda: ["a", "b", "c"])
    monkeypatch.setattr(llm_gateway, "_resting", {})
    monkeypatch.setenv("LLM_TIMEOUT_SECONDS", "30")
    monkeypatch.setenv("LLM_TOTAL_SECONDS", "45")
    with pytest.raises(llm_gateway.LLMError, match="hết thời gian"):
        llm_gateway.chat("s", "u")
    assert waits == [("a", 30), ("b", 15)]


def test_no_money_rests_for_an_hour(monkeypatch):
    def completion(**kw):
        if kw["model"] == "a":
            raise ex.RateLimitError("You exceeded your current quota", "gemini", "a")
        return _reply()

    monkeypatch.setattr(litellm, "completion", completion)
    monkeypatch.setattr(llm_gateway, "configured_models", lambda: ["a", "b"])
    monkeypatch.setattr(llm_gateway, "_resting", {})
    llm_gateway.chat("s", "u")
    assert llm_gateway._resting["a"] - llm_gateway.time.monotonic() > 3000
