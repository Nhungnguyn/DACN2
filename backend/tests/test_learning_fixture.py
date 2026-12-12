import io

from pypdf import PdfReader

from testing.learning_fixture import PAGES,learning_pdf_bytes


def test_learning_fixture_has_two_readable_pages_and_all_reviewable_facts():
    raw=learning_pdf_bytes()
    assert raw==learning_pdf_bytes()
    reader=PdfReader(io.BytesIO(raw))
    assert len(reader.pages)==2
    for index,paragraphs in enumerate(PAGES):
        text=' '.join(reader.pages[index].extract_text().split())
        for paragraph in paragraphs:
            assert paragraph in text
    assert '32.' in reader.pages[1].extract_text()
    assert 'ORCHID-824' not in ''.join(page.extract_text() for page in reader.pages)
