import re
import unicodedata

from fastapi import HTTPException

MAX_CHUNKS = 4000


def clean_page_text(value: str) -> str:
    value = unicodedata.normalize("NFC", value).replace("\x00", "").replace("\ufeff", "")
    return re.sub(r"\s+", " ", value).strip()


def prepare_chunks(
    pages: list[str], size: int = 1200, overlap: int = 150
) -> list[dict[str, int | str]]:
    if size <= 0 or overlap < 0 or overlap >= size:
        raise ValueError("Invalid chunk size/overlap")

    chunks: list[dict[str, int | str]] = []
    for page_number, page_text in enumerate(pages, start=1):
        text = clean_page_text(page_text)
        start = 0
        while start < len(text):
            end = min(start + size, len(text))
            chunks.append(
                {
                    "chunk_index": len(chunks),
                    "text": text[start:end],
                    "page_start": page_number,
                    "page_end": page_number,
                }
            )
            if len(chunks) > MAX_CHUNKS:
                raise HTTPException(422, "PDF tạo quá nhiều đoạn văn bản.")
            if end == len(text):
                break
            start = end - overlap
    return chunks
