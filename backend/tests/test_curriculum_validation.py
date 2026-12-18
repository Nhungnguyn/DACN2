import json
from copy import deepcopy
from uuid import uuid4

import pytest

from app.services.curriculum_validation import CurriculumValidationError, study_pages, validate_lessons, verify_topics
from testing.curriculum_fixture import lesson_fixture, topic_fixture
from testing.pdf_fixture import pdf_bytes
from app.services.pdf_processing import extract_pdf, prepare_chunks


@pytest.fixture
def workbook():
    document = str(uuid4())
    material = [
        {"ref": i, "document_id": document, "chunk_id": str(uuid4()), "page_start": page, "page_end": page, "text": content}
        for i, (page, content) in enumerate([
            (1, "BỘ GIÁO DỤC VÀ ĐÀO TẠO — Báo cáo thử nghiệm"),
            (2, "Mục lục — cơ sở dữ liệu"),
            (3, "Primary keys uniquely identify each database row."),
            (4, "A laboratory exercise demonstrates optional syntax."),
            (5, "Transactions group related database changes into one atomic operation."),
            (8, "Phụ lục — danh sách màn hình tham khảo"),
        ], 1)
    ]
    key, transaction = material[2], material[4]
    topics = [topic_fixture(key, "Primary keys"), topic_fixture(transaction, "Transactions")]
    lessons = [lesson_fixture(key, topics[0]), lesson_fixture(transaction, topics[1])]
    lessons[1].update(topic_refs=[2], requires=[1])
    return material, topics, {"lessons": lessons}


def test_topics_cover_knowledge_without_requiring_every_page(workbook):
    material, topics, raw = workbook
    assert study_pages(material) == {3, 4, 5}
    result, report = validate_lessons(json.dumps(raw), material, material, topics=topics)
    assert report.valid_lessons == [1, 2] and not report.issues
    assert [lesson["sources"][0]["page_start"] for lesson in result] == [3, 5]


def test_continued_contents_page_is_auxiliary_but_a_single_leader_does_not_exclude_a_lesson():
    source = {"page_start": 7, "page_end": 7}
    outline = source | {"text": "3.1 Introduction .............. 12 3.2 Design .............. 14 3.3 System architecture .............. 15"}
    chapter = source | {"text": "Exercise .............. 12. The system verifies permission before opening a document. "}
    assert study_pages([outline]) == set()
    assert study_pages([chapter]) == {7}


@pytest.mark.parametrize("topic,pdf_text,blocks,types", [
    ("Circle area", "Circle area formula: A = pi * r^2. The radius determines the circle area.", [
        {"type": "formula", "text": "A = pi * r^2", "refs": [1]},
        {"type": "paragraph", "text": "The radius determines the circle area.", "refs": [1]},
    ], ["formula", "paragraph"]),
    ("Python loop", "Python loop syntax: for item in values: print(item). A loop visits each item in order.", [
        {"type": "heading", "text": "Python loop"},
        {"type": "code", "language": "Python", "text": "for item in values:\n    print(item)", "refs": [1]},
        {"type": "list", "items": ["A loop visits each item in order."], "refs": [1]},
    ], ["heading", "code", "list"]),
    ("Independence timeline", "Independence timeline: The declaration was signed in 1776. The treaty was signed in 1783.", [
        {"type": "timeline", "items": ["1776: declaration signed", "1783: treaty signed"], "refs": [1]},
        {"type": "summary", "text": "The independence timeline runs from the declaration to the treaty.", "refs": [1]},
        {"type": "example", "origin": "ai", "text": "Imagine a classroom timeline with one marker for each milestone."},
    ], ["timeline", "summary", "example"]),
])
def test_dynamic_lesson_varies_by_extracted_pdf_and_keeps_verified_sources(tmp_path, topic, pdf_text, blocks, types):
    path = tmp_path / "study.pdf"
    path.write_bytes(pdf_bytes(pdf_text))
    extracted = extract_pdf(path, max_pages=2, timeout=20)
    chunk, = prepare_chunks(extracted["pages"])
    source = chunk | {"ref": 1, "chunk_id": str(uuid4()), "document_id": str(uuid4())}
    evidence = {"ref": 1, "page_start": 1, "page_end": 1, "quote": source["text"][:70]}
    output = {"topics": [{"title": topic, "summary": topic, "concepts": [topic], "evidence": [evidence]}],
              "lessons": [{"title": topic, "kind": "core", "source_refs": [1], "topic_refs": [1],
                           "requires": [], "evidence": [evidence], "blocks": blocks}]}
    lessons, _ = validate_lessons(json.dumps(output), [source], [source], dynamic=True)
    assert [block["type"] for block in lessons[0]["blocks"]] == types
    assert lessons[0]["sources"] == [{"document_id": source["document_id"], "page_start": 1, "page_end": 1}]
    assert "objective" not in lessons[0]
    forged = deepcopy(output)
    forged["lessons"][0]["blocks"].append({"type": "formula", "text": "invented = 12345", "refs": [1]})
    with pytest.raises(CurriculumValidationError) as error:
        validate_lessons(json.dumps(forged), [source], [source], dynamic=True)
    assert any(issue.code == "source_mismatch" and issue.field == "blocks" for issue in error.value.report.issues)


@pytest.mark.parametrize("case,code", [
    ("syntax", "invalid_json"), ("shape", "invalid_structure"), ("missing", "missing_field"),
    ("unknown", "unknown_chunk"), ("page", "invalid_page"), ("quote", "source_mismatch"),
    ("unrelated", "source_mismatch"), ("missing_topic", "missing_topic"), ("thin", "insufficient_detail"),
])
def test_reports_specific_issues_without_capturing_untrusted_text(workbook, case, code):
    material, topics, raw = workbook
    private = "private-text-do-not-retain"
    value = deepcopy(raw)
    lesson = value["lessons"][1]
    if case == "shape": value = {"lessons": private}
    if case == "missing": lesson.pop("objective")
    if case == "unknown": lesson["source_refs"] = [999]
    if case == "page": lesson["evidence"][0]["page_end"] = 6
    if case == "quote": lesson["evidence"][0]["quote"] = private
    if case == "unrelated": lesson["explanation"] = "Trong quang hợp, cây chuyển đổi ánh sáng thành năng lượng, sau đó sử dụng năng lượng để duy trì sự sống."
    if case == "missing_topic": value["lessons"].pop()
    if case == "thin": lesson["explanation"] = "Hãy đọc lại."
    with pytest.raises(CurriculumValidationError) as error:
        validate_lessons('{"lessons":'+private if case == "syntax" else json.dumps(value), material, material, topics=topics)
    report = error.value.report
    assert private not in report.model_dump_json() and private not in str(error.value)
    assert any(issue.code == code for issue in report.issues)
    if case not in {"syntax", "shape"}:
        assert report.valid_lessons == [1]
    if case in {"missing", "unknown", "page", "quote", "unrelated", "thin"}:
        assert any(issue.lesson == 2 and issue.code == code for issue in report.issues)
    if case == "missing_topic":
        assert any(issue.topic == 2 and issue.code == code for issue in report.issues)


def test_map_rejects_chunk_outside_batch_and_reduce_detects_lost_topic(workbook):
    material, topics, _ = workbook
    with pytest.raises(CurriculumValidationError) as outside:
        verify_topics(json.dumps({"topics":[topics[1]]}), material[:4])
    assert outside.value.report.issues[0].code == "unknown_chunk"
    with pytest.raises(CurriculumValidationError) as omitted:
        verify_topics(json.dumps({"topics":[topics[0]]}), material, reduction_inputs=topics)
    assert omitted.value.report.issues[0].code == "missing_topic"
    assert omitted.value.report.issues[0].topic == 2


def test_single_pass_cannot_found_topic_only_on_ancillary_pages(workbook):
    material, _, raw = workbook
    cover = material[0]
    topic = {"title":"Bộ Giáo dục", "summary":"Thông tin trên bìa", "concepts":["Giáo dục"], "evidence":[{
        "ref":cover["ref"], "page_start":1, "page_end":1, "quote":"BỘ GIÁO DỤC VÀ ĐÀO TẠO",
    }]}
    with pytest.raises(CurriculumValidationError) as error:
        validate_lessons(json.dumps(raw | {"topics":[topic]}), material, material)
    assert any(issue.code == "source_mismatch" and issue.topic == 1 for issue in error.value.report.issues)
