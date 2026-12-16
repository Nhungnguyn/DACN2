"""Grounded responses for synthetic documents, never used by a live provider."""


def topic_fixture(source, term):
    return {"title": term, "objective": f"Giải thích {term}.", "summary": f"Khái niệm {term} trong tài liệu thử.", "concepts": [term],
            "evidence": [{"chunk_id": source["chunk_id"], "page_start": source["page_start"],
                          "page_end": source["page_end"], "quote": source["text"][:80].strip()}]}


def lesson_fixture(source, topic, *, title=None):
    term = topic["concepts"][0]
    return {"title": title or term, "kind": "foundation", "objective": f"Giải thích khái niệm {term}.",
            "explanation": f"Tài liệu đặt {term} trong quan hệ với các yếu tố đã nêu. Hãy đọc đoạn nguồn và giải thích quan hệ đó bằng lời của bạn.",
            "concepts": [term], "example": None, "takeaway": f"Ghi nhớ vai trò của {term} trong nguồn.",
            "check_question": f"Nguồn mô tả {term} thế nào?", "check_answer": "Đối chiếu giải thích với đoạn nguồn đã dẫn.",
            "source_refs": [source["ref"]], "topic_refs": [1], "requires": [],
            "evidence": [{"ref": source["ref"], "page_start": source["page_start"],
                          "page_end": source["page_end"], "quote": topic["evidence"][0]["quote"]}]}
