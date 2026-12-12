"""Parse untrusted PDFs in a short-lived process, never in the API worker."""

import json
import multiprocessing
import tempfile
from pathlib import Path

from fastapi import HTTPException

from app.services.text_chunking import prepare_chunks

MAX_EXTRACTED_CHARS = 2_000_000


def _extract_worker(source: str, result_file: str, max_pages: int) -> None:
    from pypdf import PdfReader
    from pypdf import overwrite_configuration

    try:
        # Bound individual decompression outputs; the parent also imposes a timeout.
        overwrite_configuration(zlib_maximum_output_length=8 * 1024 * 1024,
            maximum_declared_stream_length=16 * 1024 * 1024,
            stream_decoding_work_maximum_length=32 * 1024 * 1024,
            stream_parsing_work_maximum_count=500_000,
            xform_maximum_invocations_per_extraction=512)
        reader = PdfReader(source, strict=True)
        if reader.is_encrypted:
            raise ValueError("PDF được mã hóa hoặc có mật khẩu chưa được hỗ trợ.")
        count = len(reader.pages)
        if not 1 <= count <= max_pages:
            raise ValueError(f"PDF phải có từ 1 đến {max_pages} trang.")
        pages = []
        total = 0
        for page in reader.pages:
            contents = page.get_contents()
            if contents is not None and len(contents.get_data()) > 8 * 1024 * 1024:
                raise ValueError("Nội dung trang PDF vượt giới hạn xử lý.")
            value = (page.extract_text() or "").replace("\x00", "")
            total += len(value)
            if total > MAX_EXTRACTED_CHARS:
                raise ValueError("Văn bản PDF vượt giới hạn xử lý.")
            pages.append(value)
        result = {"pages": pages, "page_count": count}
    except ValueError as error:
        result = {"error": str(error)}
    except Exception:
        result = {"error": "PDF lỗi, cấu trúc không hợp lệ hoặc không thể đọc nội dung."}
    Path(result_file).write_text(json.dumps(result, ensure_ascii=True), encoding="utf-8")


def extract_pdf(source: Path, max_pages: int, timeout: int) -> dict:
    result_file = source.with_suffix(".result.json")
    process = multiprocessing.get_context("spawn").Process(
        target=_extract_worker, args=(str(source), str(result_file), max_pages), daemon=True
    )
    try:
        process.start()
        process.join(timeout)
        if process.is_alive():
            process.terminate()
            process.join(5)
            raise HTTPException(422, "PDF mất quá nhiều thời gian xử lý. Hãy thử file nhỏ hơn.")
        if process.exitcode != 0 or not result_file.exists():
            raise HTTPException(422, "Không thể xử lý PDF này.")
        if result_file.stat().st_size > MAX_EXTRACTED_CHARS * 8:
            raise HTTPException(422, "Kết quả trích xuất vượt giới hạn.")
        result = json.loads(result_file.read_text(encoding="utf-8"))
        if "error" in result:
            raise HTTPException(422, result["error"])
        return result
    finally:
        if process.is_alive():
            process.terminate()
            process.join(5)
        result_file.unlink(missing_ok=True)
        if process.exitcode is not None:
            process.close()


def _page_worker(source: str, output: str, error_file: str, page: int, max_pages: int, max_bytes: int):
    from pypdf import PdfReader, PdfWriter, overwrite_configuration
    try:
        overwrite_configuration(zlib_maximum_output_length=8 * 1024 * 1024,
            maximum_declared_stream_length=16 * 1024 * 1024,
            stream_decoding_work_maximum_length=32 * 1024 * 1024,
            stream_parsing_work_maximum_count=500_000)
        reader = PdfReader(source, strict=True)
        if reader.is_encrypted or not 1 <= len(reader.pages) <= max_pages:
            raise ValueError()
        if not 1 <= page <= len(reader.pages):
            Path(error_file).write_text('page_out_of_range', encoding='ascii')
            return
        writer = PdfWriter()
        writer.add_page(reader.pages[page-1])
        with Path(output).open('wb') as target:
            writer.write(target)
        if Path(output).stat().st_size > max_bytes:
            raise ValueError()
    except Exception:
        Path(error_file).write_text('invalid_pdf', encoding='ascii')


def pdf_page_bytes(source: Path, page: int, max_pages: int, max_bytes: int, timeout: int) -> bytes:
    """Read-only source; bounded subprocess renders one actual PDF page for citations."""
    with tempfile.TemporaryDirectory(prefix='studyai-page-') as directory:
        output = Path(directory) / 'page.pdf'
        error = Path(directory) / 'error.txt'
        process = multiprocessing.get_context('spawn').Process(target=_page_worker,
            args=(str(source),str(output),str(error),page,max_pages,max_bytes),daemon=True)
        try:
            process.start()
            process.join(timeout)
            if process.is_alive():
                raise HTTPException(504,'Mở trang PDF quá thời gian chờ. Tài liệu gốc không thay đổi.')
            if error.exists() and error.read_text(encoding='ascii') == 'page_out_of_range':
                raise HTTPException(422,'Trang nguồn không nằm trong PDF.')
            if process.exitcode != 0 or error.exists() or not output.exists() or output.stat().st_size > max_bytes:
                raise HTTPException(422,'Không thể mở trang PDF. Bạn có thể thử mở tài liệu gốc.')
            return output.read_bytes()
        finally:
            if process.is_alive():
                process.terminate()
                process.join(5)
            if process.exitcode is not None:
                process.close()


