import json
from copy import deepcopy
from uuid import uuid4

import pytest

from app.services.curriculum_validation import CurriculumValidationError, study_pages, validate_lessons, verify_topics
from testing.curriculum_fixture import lesson_fixture, topic_fixture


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
