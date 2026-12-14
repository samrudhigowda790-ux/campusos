from dataclasses import dataclass
from io import BytesIO
from pypdf import PdfReader
from docx import Document as DocxDocument

PDF_MAGIC = b"%PDF-"
ZIP_MAGIC = b"PK\x03\x04"  # DOCX is a ZIP container


@dataclass
class ExtractedPage:
    page_number: int
    text: str


@dataclass
class DocumentChunkData:
    chunk_index: int
    page_number: int
    section_title: str | None
    content: str
    token_count: int


def validate_document_upload(filename: str, content_bytes: bytes, max_size_mb: int = 15) -> str:
    """Validate file size, extension, and magic bytes for untrusted uploads."""
    if not content_bytes:
        raise ValueError("Uploaded file is empty.")

    max_bytes = max_size_mb * 1024 * 1024
    if len(content_bytes) > max_bytes:
        raise ValueError(f"File exceeds maximum allowed size of {max_size_mb} MB.")

    lower = filename.lower()
    if lower.endswith(".pdf"):
        if not content_bytes.startswith(PDF_MAGIC):
            raise ValueError("Invalid PDF file signature.")
        return "pdf"
    if lower.endswith(".docx"):
        if not content_bytes.startswith(ZIP_MAGIC):
            raise ValueError("Invalid DOCX file signature.")
        return "docx"

    raise ValueError("Unsupported file type. Only PDF and DOCX are allowed.")


def extract_pages(file_type: str, content_bytes: bytes) -> list[ExtractedPage]:
    """Extract text page-by-page from PDF or paragraph-grouped from DOCX."""
    if file_type == "pdf":
        reader = PdfReader(BytesIO(content_bytes))
        pages: list[ExtractedPage] = []
        for idx, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                pages.append(ExtractedPage(page_number=idx, text=text))
        return pages

    if file_type == "docx":
        doc = DocxDocument(BytesIO(content_bytes))
        paragraphs = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
        if not paragraphs:
            return []
        # Group paragraphs into pseudo-pages of ~1800 chars for consistent referencing
        pages = []
        current_lines: list[str] = []
        current_len = 0
        page_num = 1
        for para in paragraphs:
            current_lines.append(para)
            current_len += len(para)
            if current_len >= 1800:
                pages.append(ExtractedPage(page_number=page_num, text="\n".join(current_lines)))
                page_num += 1
                current_lines = []
                current_len = 0
        if current_lines:
            pages.append(ExtractedPage(page_number=page_num, text="\n".join(current_lines)))
        return pages

    raise ValueError(f"Unsupported file type: {file_type}")


def chunk_pages(
    pages: list[ExtractedPage],
    chunk_size_chars: int = 1000,
    overlap_chars: int = 150,
) -> list[DocumentChunkData]:
    """Split extracted pages into overlapping chunks preserving page numbers."""
    chunks: list[DocumentChunkData] = []
    chunk_idx = 0

    for page in pages:
        text = page.text.strip()
        if not text:
            continue

        start = 0
        while start < len(text):
            end = min(start + chunk_size_chars, len(text))
            segment = text[start:end].strip()
            if segment:
                first_line = segment.splitlines()[0][:80] if segment.splitlines() else None
                chunks.append(
                    DocumentChunkData(
                        chunk_index=chunk_idx,
                        page_number=page.page_number,
                        section_title=first_line,
                        content=segment,
                        token_count=max(1, len(segment.split())),
                    )
                )
                chunk_idx += 1
            if end == len(text):
                break
            start = max(end - overlap_chars, start + 1)

    return chunks
