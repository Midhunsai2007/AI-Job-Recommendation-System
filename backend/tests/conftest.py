import pytest

from app.ai import llm_advisor


@pytest.fixture(autouse=True)
def _keep_pytest_offline_from_llm_quotas(monkeypatch):
    """Prevent automated pytest runs from consuming the user's free-tier Gemini daily quota."""
    monkeypatch.setattr(llm_advisor.settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(llm_advisor.settings, "GEMINI_API_KEYS", "")
    monkeypatch.setattr(llm_advisor.settings, "OPENAI_API_KEY", "")
