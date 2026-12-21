from types import SimpleNamespace
from scripts import reindex_embeddings


class _FakeChunksTable:
    def __init__(self, rows):
        self.rows = rows
        self._neq = None
        self._eq_id = None
        self._limit = None
        self._update_payload = None

    def select(self, *_a, **_kw):
        return self

    def neq(self, col, val):
        self._neq = (col, val)
        return self

    def eq(self, col, val):
        if col == "id":
            self._eq_id = val
        return self

    def limit(self, n):
        self._limit = n
        return self

    def update(self, payload):
        self._update_payload = payload
        return self

    def execute(self):
        if self._update_payload is not None:
            for r in self.rows:
                if r["id"] == self._eq_id:
                    r.update(self._update_payload)
            self._update_payload = None
            return SimpleNamespace(data=[])

        filtered = self.rows
        if self._neq:
            col, val = self._neq
            filtered = [r for r in filtered if r.get(col) != val]
        if self._limit is not None:
            filtered = filtered[: self._limit]
        return SimpleNamespace(data=[dict(r) for r in filtered])


class _FakeSupabase:
    def __init__(self, rows):
        self.rows = rows

    def table(self, name):
        assert name == "document_chunks"
        return _FakeChunksTable(self.rows)


def test_reindex_backup_retry_and_resume(monkeypatch):
    rows = [
        {"id": "c1", "content": "doc 1", "embedding": [0.1, 0.2], "embedding_model": "gemini-embedding-001", "embedding_backup": None},
        {"id": "c2", "content": "doc 2", "embedding": [0.3, 0.4], "embedding_model": "gemini-embedding-001", "embedding_backup": None},
    ]
    fake_sb = _FakeSupabase(rows)
    monkeypatch.setattr(reindex_embeddings, "get_supabase_admin", lambda: fake_sb)

    # First run: c2 fails (returns None), c1 succeeds and backs up Gemini embedding
    monkeypatch.setattr(reindex_embeddings, "generate_embedding", lambda txt, is_query=False: [0.9, 0.9] if txt == "doc 1" else None)
    reindex_embeddings.main(batch_size=10)

    assert rows[0]["embedding"] == [0.9, 0.9]
    assert rows[0]["embedding_model"] == "BAAI/bge-base-en-v1.5"
    assert rows[0]["embedding_backup"] == [0.1, 0.2]
    assert rows[0]["embedding_backup_model"] == "gemini-embedding-001"
    # c2 remained unmigrated for retry
    assert rows[1]["embedding_model"] == "gemini-embedding-001"

    # Second run (resume): c2 now succeeds; c1 is skipped and its backup is untouched
    monkeypatch.setattr(reindex_embeddings, "generate_embedding", lambda txt, is_query=False: [0.8, 0.8])
    reindex_embeddings.main(batch_size=10)

    assert rows[1]["embedding"] == [0.8, 0.8]
    assert rows[1]["embedding_model"] == "BAAI/bge-base-en-v1.5"
    assert rows[1]["embedding_backup"] == [0.3, 0.4]
    assert rows[0]["embedding_backup"] == [0.1, 0.2]
