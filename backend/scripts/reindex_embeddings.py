"""Resumable batch re-indexing script for migrating document_chunks to BAAI/bge-base-en-v1.5."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings
from app.core.supabase_client import get_supabase_admin
from app.services.ai_service import generate_embedding


def main(batch_size: int = 25) -> None:
    settings = get_settings()
    target_model = settings.embedding_model
    supabase = get_supabase_admin()

    processed = 0
    failed = 0

    while True:
        res = (
            supabase.table("document_chunks")
            .select("id, content, embedding, embedding_model, embedding_backup")
            .neq("embedding_model", target_model)
            .limit(batch_size)
            .execute()
        )
        rows = res.data or []
        if not rows:
            break

        batch_processed = 0
        for row in rows:
            chunk_id = row["id"]
            new_emb = generate_embedding(row["content"], is_query=False)
            if new_emb is None:
                failed += 1
                print(f"[SKIP] chunk={chunk_id}: embedding generation returned None")
                continue

            update_payload = {
                "embedding": new_emb,
                "embedding_model": target_model,
            }
            if row.get("embedding") is not None and row.get("embedding_backup") is None:
                update_payload["embedding_backup"] = row["embedding"]
                update_payload["embedding_backup_model"] = row.get("embedding_model") or "gemini-embedding-001"

            try:
                supabase.table("document_chunks").update(update_payload).eq("id", chunk_id).execute()
                processed += 1
                batch_processed += 1
            except Exception as exc:
                failed += 1
                print(f"[FAIL] chunk={chunk_id}: {type(exc).__name__}")

        print(f"Progress: processed={processed}, failed={failed}")
        if batch_processed == 0:
            print("Aborting batch: no chunks succeeded in this pass.")
            break

    print(f"Done. processed={processed}, failed={failed}")


if __name__ == "__main__":
    main()
