"""Tesseract OCR service for extracting text from uploaded suspicious message screenshots."""

import asyncio
import io
import logging

import pytesseract
from fastapi import HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError

logger = logging.getLogger("phishguard.ocr")

MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 MB
ALLOWED_FORMATS = {"PNG", "JPEG", "WEBP"}


def _extract_text_sync(raw_bytes: bytes) -> str:
    """Validate image bytes, strip EXIF via re-encoding, preprocess, and run Tesseract OCR."""
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            if img.format not in ALLOWED_FORMATS:
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="Unsupported image format. Please upload PNG, JPEG, or WEBP.",
                )
            # Re-encode to grayscale RGB-stripped image to drop EXIF/ICC metadata and aid OCR
            gray = ImageOps.grayscale(img.convert("RGB"))
            gray = ImageOps.autocontrast(gray)
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or corrupted image file.",
        ) from exc

    try:
        extracted = pytesseract.image_to_string(gray, lang="eng")
    except pytesseract.TesseractNotFoundError as exc:
        logger.error("Tesseract OCR binary not found on system PATH.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="OCR engine (Tesseract) is not installed on this server.",
        ) from exc
    except Exception as exc:
        logger.warning("OCR extraction failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Could not extract readable text from screenshot.",
        ) from exc

    cleaned = " ".join(extracted.split()).strip()
    if len(cleaned) < 4:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No readable message text detected in the uploaded screenshot.",
        )
    return extracted.strip()[:10000]


async def extract_text_from_upload(file: UploadFile) -> str:
    """Read uploaded screenshot safely and extract text via Tesseract."""
    raw = await file.read(MAX_IMAGE_BYTES + 1)
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image exceeds the 8 MB size limit.",
        )
    return await asyncio.to_thread(_extract_text_sync, raw)
