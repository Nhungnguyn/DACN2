"""Validate model output against the PDF catalog without retaining rejected text."""

import json
import re
import unicodedata

from pydantic import ValidationError

from app.schemas.study_curriculum import (
    CurriculumValidation, DynamicGroundedLesson, GroundedLesson, SinglePassTopic, TopicMapOutput, TopicReduction, ValidationIssue,
)
from app.services.ai_provider import AIProviderError


MESSAGES = {
    "invalid_json": "Gemini trả JSON không đọc được hoặc có khóa trùng.",
    "invalid_structure": "Cấu trúc hoặc kiểu dữ liệu của phản hồi không đúng.",
    "missing_field": "Phản hồi thiếu trường bắt buộc.",
    "unknown_chunk": "Mã đoạn nằm ngoài danh mục nguồn được phép.",
    "invalid_page": "Trang trích dẫn không khớp khoảng trang của đoạn trong PDF.",
    "source_mismatch": "Trích đoạn hoặc nội dung không khớp bằng chứng đã kiểm tra.",
    "missing_topic": "Còn chủ đề đã xác minh chưa có bài học phù hợp.",
    "insufficient_detail": "Bài học chưa có giải thích hoặc phần tự kiểm tra đủ chi tiết.",
    "invalid_prerequisite": "Bài tiên quyết phải đứng trước và đã vượt kiểm tra.",
}
FIELDS = frozenset({"lessons", "topics", "title", "summary", "kind", "objective", "explanation", "concepts",
                    "example", "takeaway", "check_question", "check_answer", "source_refs", "requires", "topic_refs",
                    "evidence", "ref", "chunk_id", "quote", "page_start", "page_end", "blocks"})
COMMON_TERMS = frozenset("cac cua cho voi tren duoc trong theo bang nhung mot nay nay den neu khi can hoc bai kien thuc "
                         "the and with this from that into have for are not can how what why".split())
FRONT_MATTER = re.compile(r"^(?:muc luc|table of contents|contents|loi cam on|loi cam doan|loi mo dau|acknowledg(?:e)?ments|"
                          r"danh muc (?:hinh|bang|tu viet tat)|list of (?:figures|tables|abbreviations))\b")
BACK_MATTER = re.compile(r"^(?:phu luc|appendix|tai lieu tham khao|references|bibliography)\b")
PAGE_LEADER = re.compile(r"(?:\.\s*){5,}[1-9]\d{0,3}\b")


class CurriculumValidationError(AIProviderError):
    def __init__(self, stage, issues, valid_lessons=()):
        self.report = CurriculumValidation(stage=stage, issues=issues, valid_lessons=list(valid_lessons))
        super().__init__(MESSAGES[issues[0].code] + " Bản nháp chưa thể lưu.", status_code=502)


def folded(value):
    return "".join(char for char in unicodedata.normalize("NFD", value.casefold().replace("đ", "d"))
                   if unicodedata.category(char) != "Mn")


def normalized(value):
    return " ".join(unicodedata.normalize("NFC", value).split())


def terms(value):
    return {word for word in re.findall(r"[^\W_]+", folded(value)) if len(word) >= 3 and word not in COMMON_TERMS}


def study_pages(material):
    """Treat identifiable front/back matter as optional support, not required coverage."""
    if not material:
        return set()
    first_chunks = {}
    outline_leaders = {}
    for row in material:
        page = row["page_start"]
        first_chunks.setdefault(page, row["text"])
        # A continued table of contents often has no heading on later pages.
        if row["page_end"] == page:
            outline_leaders[page] = max(outline_leaders.get(page, 0), len(PAGE_LEADER.findall(row["text"])))
    beginnings = {page: folded(normalized(value)) for page, value in first_chunks.items()}
    first = min(beginnings)
    last = max(row["page_end"] for row in material)
    optional = set()
    for page, beginning in beginnings.items():
        if (outline_leaders.get(page, 0) >= 3 or (page - first < 8 and FRONT_MATTER.match(beginning)) or
                (page - first < 2 and re.match(r"^(?:truong|dai hoc|university|bo giao duc|bao cao do an)\b", beginning)) or
                (page >= first + (last - first) * 0.65 and BACK_MATTER.match(beginning))):
            optional.add(page)
    return {page for row in material for page in range(row["page_start"], row["page_end"] + 1)} - optional


def parse_output(raw, stage):
    def unique_object(pairs):
        value = dict(pairs)
        if len(value) != len(pairs):
            raise ValueError()
        return value

    try:
        value = json.loads(raw, object_pairs_hook=unique_object)
    except (ValueError, TypeError):
        raise CurriculumValidationError(stage, [ValidationIssue(code="invalid_json")]) from None
    if not isinstance(value, dict):
        raise CurriculumValidationError(stage, [ValidationIssue(code="invalid_structure")])
    return value


def schema_issues(error, *, lesson=None, topic=None):
    issues = []
    for detail in error.errors(include_input=False, include_context=False, include_url=False):
        loc = detail["loc"]
        fields = [part for part in loc if isinstance(part, str) and part in FIELDS]
        field = fields[-1] if fields else None
        index = loc[1] + 1 if len(loc) > 1 and loc[0] == "topics" and isinstance(loc[1], int) else topic
        code = "missing_field" if detail["type"] == "missing" else "invalid_structure"
        if code != "missing_field" and field in {"ref", "source_refs", "chunk_id"}:
            code = "unknown_chunk"
        if code != "missing_field" and field in {"page_start", "page_end"}:
            code = "invalid_page"
        issues.append(ValidationIssue(code=code, lesson=lesson, topic=index, field=field))
    return issues


def check_evidence(source, row, *, lesson=None, topic=None):
    if row is None:
        return ValidationIssue(code="unknown_chunk", lesson=lesson, topic=topic, field="evidence")
    if (source.page_start, source.page_end) != (row["page_start"], row["page_end"]):
        return ValidationIssue(code="invalid_page", lesson=lesson, topic=topic, field="evidence")
    if normalized(source.quote) not in normalized(row["text"]):
        return ValidationIssue(code="source_mismatch", lesson=lesson, topic=topic, field="quote")
    return None


def bind_evidence_pages(output, collection, source_catalog, source_key, key_type):
    entries = output.get(collection)
    if not isinstance(entries, list):
        return
    for entry in entries:
        if not isinstance(entry, dict) or not isinstance(entry.get("evidence"), list):
            continue
        for evidence in entry["evidence"]:
            if not isinstance(evidence, dict) or type(evidence.get(source_key)) is not key_type:
                continue
            source = source_catalog.get(evidence[source_key])
            if source is not None:
                evidence["page_start"] = source["page_start"]
                evidence["page_end"] = source["page_end"]


def evidence_key(evidence):
    return (evidence["chunk_id"], evidence["page_start"], evidence["page_end"], normalized(evidence["quote"]))


def topic_has_anchor(topic):
    original = terms(" ".join(item["quote"] for item in topic["evidence"]))
    concepts = [terms(value) for value in topic["concepts"]]
    return len(terms(topic["title"]) & original) >= 2 or any(words and words <= original for words in concepts)


def verify_topics(raw, material, *, reduction_inputs=None, canonical_pages=False):
    stage = "reduce" if reduction_inputs is not None else "map"
    schema = TopicReduction if reduction_inputs is not None else TopicMapOutput
    by_id = {row["chunk_id"]: row for row in material}
    parsed = parse_output(raw, stage)
    if canonical_pages:
        bind_evidence_pages(parsed, "topics", by_id, "chunk_id", str)
    try:
        output = schema.model_validate(parsed)
    except ValidationError as error:
        raise CurriculumValidationError(stage, schema_issues(error)) from None
    allowed = None if reduction_inputs is None else {
        evidence_key(item) for topic in reduction_inputs for item in topic["evidence"]
    }
    issues, topics, seen, retained = [], [], set(), set()
    for index, topic in enumerate(output.topics, 1):
        row = topic.model_dump(mode="json")
        for source, serialized in zip(topic.evidence, row["evidence"], strict=True):
            issue = check_evidence(source, by_id.get(str(source.chunk_id)), topic=index)
            key = evidence_key(serialized)
            if issue:
                issues.append(issue)
            elif allowed is not None and key not in allowed:
                issues.append(ValidationIssue(code="source_mismatch", topic=index, field="evidence"))
            else:
                retained.add(key)
        title = normalized(topic.title).casefold()
        if title in seen:
            issues.append(ValidationIssue(code="invalid_structure", topic=index, field="title"))
        seen.add(title)
        if not topic_has_anchor(row):
            issues.append(ValidationIssue(code="source_mismatch", topic=index, field="concepts"))
        topics.append(row)
    if reduction_inputs is not None:
        for index, topic in enumerate(reduction_inputs, 1):
            if not any(evidence_key(item) in retained for item in topic["evidence"]):
                issues.append(ValidationIssue(code="missing_topic", topic=index))
    if issues:
        raise CurriculumValidationError(stage, issues)
    return topics


def single_topics(values, sources, eligible):
    issues, topics, seen = [], [], set()
    for index, value in enumerate(values, 1):
        try:
            topic = SinglePassTopic.model_validate(value)
        except ValidationError as error:
            issues.extend(schema_issues(error, topic=index))
            topics.append(None)
            continue
        evidence = []
        for source in topic.evidence:
            row = sources.get(source.ref)
            issue = check_evidence(source, row, topic=index)
            if issue:
                issues.append(issue)
            elif row["page_start"] not in eligible:
                issues.append(ValidationIssue(code="source_mismatch", topic=index, field="evidence"))
            else:
                evidence.append(source.model_dump(exclude={"ref"}) | {"chunk_id": row["chunk_id"]})
        title = normalized(topic.title).casefold()
        if title in seen:
            issues.append(ValidationIssue(code="invalid_structure", topic=index, field="title"))
        seen.add(title)
        verified = topic.model_dump(exclude={"evidence"}) | {"objective": topic.summary, "evidence": evidence}
        if not topic_has_anchor(verified):
            issues.append(ValidationIssue(code="source_mismatch", topic=index, field="concepts"))
        topics.append(verified)
    return topics, issues


def lesson_issues(lesson, index, sources, topics, valid_lessons):
    issues = []
    cited = {sources[ref]["chunk_id"] for ref in lesson.source_refs if ref in sources}
    if any(ref not in sources for ref in lesson.source_refs):
        issues.append(ValidationIssue(code="unknown_chunk", lesson=index, field="source_refs"))
    if any(number >= index or number not in valid_lessons for number in lesson.requires):
        issues.append(ValidationIssue(code="invalid_prerequisite", lesson=index, field="requires"))
    dynamic = isinstance(lesson, DynamicGroundedLesson)
    if not dynamic and (len(lesson.explanation.split()) < 14 or len(lesson.check_answer.split()) < 4 or
            normalized(lesson.explanation).casefold() == normalized(lesson.objective).casefold() or
            any(not concept.strip() or len(concept) > 160 for concept in lesson.concepts)):
        issues.append(ValidationIssue(code="insufficient_detail", lesson=index, field="explanation"))
    verified_excerpts = set()
    verified_refs = set()
    for evidence in lesson.evidence:
        row = sources.get(evidence.ref)
        issue = check_evidence(evidence, row, lesson=index)
        if issue:
            issues.append(issue)
        elif evidence.ref not in lesson.source_refs:
            issues.append(ValidationIssue(code="source_mismatch", lesson=index, field="evidence"))
        else:
            verified_excerpts.add((row["chunk_id"], normalized(evidence.quote)))
            verified_refs.add(evidence.ref)
    if dynamic:
        if set(lesson.source_refs) != verified_refs:
            issues.append(ValidationIssue(code="source_mismatch", lesson=index, field="source_refs"))
        block_terms = []
        for block in lesson.blocks:
            if not set(block.refs).issubset(verified_refs):
                issues.append(ValidationIssue(code="unknown_chunk", lesson=index, field="blocks"))
                continue
            verbatim = block.type in {"code", "formula"} or block.origin == "pdf"
            if verbatim and not any(
                normalized(block.text or "") in normalized(sources[ref]["text"]) for ref in block.refs
            ):
                issues.append(ValidationIssue(code="source_mismatch", lesson=index, field="blocks"))
            if block.refs:
                copy = " ".join([block.text or "", *block.items, *(cell for row in block.rows for cell in row)])
                numbers = set(re.findall(r"(?<!\w)\d+(?:[.,]\d+)?", copy + " " + (block.answer or "")))
                source_numbers = {number for ref in block.refs for number in
                                  re.findall(r"(?<!\w)\d+(?:[.,]\d+)?", sources[ref]["text"])}
                if numbers - source_numbers:
                    issues.append(ValidationIssue(code="source_mismatch", lesson=index, field="blocks"))
            if block.refs and block.type not in {"heading", "source_reference", "question"}:
                vocabulary = terms(copy)
                if not vocabulary and block.type == "formula":
                    vocabulary = set().union(*(terms(sources[ref]["text"]) for ref in block.refs))
                block_terms.append((set(block.refs), vocabulary))
        if not block_terms:
            issues.append(ValidationIssue(code="insufficient_detail", lesson=index, field="blocks"))
    else:
        explanation_terms = terms(lesson.explanation)
    declared_sources = set()
    for ref in set(lesson.topic_refs):
        if ref > len(topics) or topics[ref - 1] is None:
            issues.append(ValidationIssue(code="missing_topic", lesson=index, field="topic_refs"))
            continue
        topic = topics[ref - 1]
        evidence = {(item["chunk_id"], normalized(item["quote"])) for item in topic["evidence"]}
        declared_sources.update(chunk_id for chunk_id, _ in evidence)
        topic_terms = terms(" ".join([topic["title"], *topic["concepts"]]))
        matches = evidence & verified_excerpts
        if dynamic:
            topic_chunk_ids = {chunk_id for chunk_id, _ in matches}
            covered = any(vocabulary & topic_terms and any(sources[key]["chunk_id"] in topic_chunk_ids for key in keys)
                          for keys, vocabulary in block_terms)
        else:
            covered = bool(explanation_terms & topic_terms)
        if not (matches and covered):
            issues.append(ValidationIssue(code="source_mismatch", lesson=index, topic=ref))
    if cited - declared_sources:
        issues.append(ValidationIssue(code="source_mismatch", lesson=index, field="source_refs"))
    return issues


def validate_lessons(raw, source_catalog, material, *, topics=None, dynamic=False):
    output = parse_output(raw, "lesson")
    single = topics is None
    fields = {"lessons", "topics"} if single else {"lessons"}
    missing = fields - output.keys()
    if missing:
        raise CurriculumValidationError("lesson", [ValidationIssue(code="missing_field", field=field) for field in sorted(missing)])
    if set(output) != fields or not isinstance(output["lessons"], list) or not 1 <= len(output["lessons"]) <= 16:
        raise CurriculumValidationError("lesson", [ValidationIssue(code="invalid_structure", field="lessons")])
    sources = {row["ref"]: {**row, "document_id": source_catalog[row["ref"] - 1]["document_id"]} for row in material}
    if dynamic:
        bind_evidence_pages(output, "lessons", sources, "ref", int)
        if single:
            bind_evidence_pages(output, "topics", sources, "ref", int)
    issues = []
    if single:
        if not isinstance(output["topics"], list) or not 1 <= len(output["topics"]) <= 16:
            raise CurriculumValidationError("lesson", [ValidationIssue(code="missing_topic", field="topics")])
        topics, issues = single_topics(output["topics"], sources, study_pages(material))
    lessons, valid, covered, seen = [], [], set(), set()
    for index, value in enumerate(output["lessons"], 1):
        try:
            lesson = (DynamicGroundedLesson if dynamic else GroundedLesson).model_validate(value)
        except ValidationError as error:
            issues.extend(schema_issues(error, lesson=index))
            continue
        found = lesson_issues(lesson, index, sources, topics, valid)
        title = normalized(lesson.title).casefold()
        if title in seen:
            found.append(ValidationIssue(code="invalid_structure", lesson=index, field="title"))
        seen.add(title)
        if found:
            issues.extend(found)
            continue
        valid.append(index)
        covered.update(lesson.topic_refs)
        citations = list({
            (source["document_id"], source["page_start"], source["page_end"]):
            {key: source[key] for key in ("document_id", "page_start", "page_end")}
            for source in (sources[ref] for ref in sorted(set(lesson.source_refs)))
        }.values())
        lessons.append(lesson.model_dump() | {"sources": citations, "source_chunk_ids": [
            sources[ref]["chunk_id"] for ref in sorted(set(lesson.source_refs))
        ]})
    issues.extend(ValidationIssue(code="missing_topic", topic=ref)
                  for ref, topic in enumerate(topics, 1) if topic is not None and ref not in covered)
    if issues:
        raise CurriculumValidationError("lesson", issues, valid)
    return lessons, CurriculumValidation(stage="lesson", valid_lessons=valid)
