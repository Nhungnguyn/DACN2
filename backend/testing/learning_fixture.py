"""Public synthetic study material for a SEPARATELY approved Summary/Quiz test.

This is NOT the ORCHID RAG fixture and must never use its HTTP budget.
Generating these bytes does not call AI or connect any database.
"""
import io
import textwrap

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject


PAGES = (
    (
        'STUDYAI SYNTHETIC LEARNING FIXTURE - PAGE 1',
        'Controlled public test material. No personal information.',
        '1. A relational table stores records in rows and attributes in columns.',
        '2. A primary key uniquely identifies a row in its table.',
        '3. A primary key cannot contain a null value.',
        '4. A foreign key references a key in another or the same table.',
        '5. A unique constraint prevents duplicate values for its constrained key.',
        '6. A not-null constraint requires a column to contain a value.',
        '7. SELECT reads rows; INSERT adds rows to a table.',
        '8. UPDATE changes existing rows; DELETE removes selected rows.',
        '9. WHERE restricts which rows are selected or modified.',
        '10. ORDER BY specifies the ordering of query results.',
        '11. An inner join returns matching rows from its input tables.',
        '12. An index can accelerate lookup but also adds write and storage work.',
        '13. COUNT computes the number of rows or non-null expression values.',
        '14. GROUP BY partitions rows into groups for aggregate calculations.',
        '15. A table alias gives a temporary name within a query.',
    ),
    (
        'STUDYAI SYNTHETIC LEARNING FIXTURE - PAGE 2',
        'Controlled public test material. No external provider is required to read it.',
        '16. A transaction groups database operations into one unit of work.',
        '17. COMMIT makes a successful transaction persistent.',
        '18. ROLLBACK cancels changes that have not been committed.',
        '19. Atomicity means a transaction succeeds as a whole or not at all.',
        '20. Isolation controls interactions between concurrent transactions.',
        '21. Durability preserves committed changes after a successful commit.',
        '22. Authentication verifies identity; authorization checks permissions.',
        '23. Passwords should be stored as secure hashes rather than plaintext.',
        '24. A database backup is a separate copy used for recovery.',
        '25. A PDF with selectable text can be processed without OCR.',
        '26. A scanned image without a text layer needs OCR to obtain text.',
        '27. Text chunks retain their source page to support later citations.',
        '28. An embedding represents text as a numerical vector.',
        '29. RAG retrieves relevant source text before generating an answer.',
        '30. A citation should point to a source that supports the answer.',
        '31. If selected sources lack evidence, the answer should say so.',
        '32. A quiz score must be calculated by the server, not trusted from a client.',
    ),
)


def learning_pdf_bytes() -> bytes:
    writer = PdfWriter()
    for paragraphs in PAGES:
        page = writer.add_blank_page(width=612, height=792)
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): DictionaryObject({
            NameObject('/F1'): DictionaryObject({NameObject('/Type'): NameObject('/Font'),
                NameObject('/Subtype'): NameObject('/Type1'),NameObject('/BaseFont'): NameObject('/Helvetica')})})})
        lines = [line for paragraph in paragraphs for line in textwrap.wrap(paragraph, width=83)]
        commands = ['BT /F1 10 Tf 14 TL 40 750 Td']
        for index, line in enumerate(lines):
            if index:
                commands.append('T*')
            escaped = line.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
            commands.append(f'({escaped}) Tj')
        commands.append('ET')
        stream = DecodedStreamObject()
        stream.set_data('\n'.join(commands).encode('ascii'))
        page[NameObject('/Contents')] = writer._add_object(stream)
    result = io.BytesIO()
    writer.write(result)
    return result.getvalue()
