import { Buffer } from "node:buffer";
import * as XLSX from "@e965/xlsx";
import { OfficeParser } from "officeparser";
import WordExtractor from "word-extractor";
import { fromBufferPromise } from "yauzl";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_FILE_BYTES = 12 * 1024 * 1024;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 32 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 1_000;
const MAX_ATTACHMENT_COUNT = 5;
const MAX_EXTRACTED_TEXT = 30_000;

const SUPPORTED_MIME_TYPES: Record<string, readonly string[]> = {
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  webp: ["image/webp"],
  pdf: ["application/pdf"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/zip"],
  doc: ["application/msword", "application/octet-stream"],
  txt: ["text/plain"],
  csv: ["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/zip"],
  xls: ["application/vnd.ms-excel", "application/octet-stream"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/zip"],
};

const OFFICE_ARCHIVE_ENTRIES: Record<string, string> = {
  docx: "word/document.xml",
  xlsx: "xl/workbook.xml",
  pptx: "ppt/presentation.xml",
};

export type ProcessedAttachment =
  | { name: string; kind: "image"; mimeType: string; data: Buffer }
  | { name: string; kind: "document"; mimeType: string; text: string };

export class AttachmentProcessingError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "AttachmentProcessingError";
    this.status = status;
  }
}

function getExtension(name: string) {
  const index = name.lastIndexOf(".");
  return index < 0 ? "" : name.slice(index + 1).toLowerCase();
}

function cleanFileName(name: string) {
  const safeName = name.replace(/[\u0000-\u001f\u007f]/g, "").split(/[\\/]/).pop()?.trim();
  return safeName ? safeName.slice(0, 120) : "attachment";
}

function hasSignature(extension: string, data: Buffer) {
  if (extension === "jpg" || extension === "jpeg") {
    return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  }
  if (extension === "png") return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (extension === "webp") {
    return data.length >= 12 &&
      data.toString("ascii", 0, 4) === "RIFF" &&
      data.toString("ascii", 8, 12) === "WEBP";
  }
  if (extension === "pdf") return data.subarray(0, 5).toString("ascii") === "%PDF-";
  if (extension === "doc" || extension === "xls") {
    return data.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  }
  if (extension === "docx" || extension === "xlsx" || extension === "pptx") {
    return data[0] === 0x50 && data[1] === 0x4b;
  }
  if (extension === "txt" || extension === "csv") {
    return data.length > 0 && !data.includes(0);
  }
  return false;
}

function validateMimeType(file: File, extension: string) {
  const declaredType = file.type.trim().toLowerCase();
  if (
    declaredType &&
    declaredType !== "application/octet-stream" &&
    !SUPPORTED_MIME_TYPES[extension].includes(declaredType)
  ) {
    throw new AttachmentProcessingError(`“${cleanFileName(file.name)}” has a file type that does not match its extension.`);
  }
}

function decodeText(data: Buffer, name: string) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data).replace(/^\uFEFF/, "");
  } catch {
    throw new AttachmentProcessingError(`“${name}” is not valid UTF-8 text.`);
  }
}

async function validateOfficeArchive(extension: string, data: Buffer) {
  const expectedEntry = OFFICE_ARCHIVE_ENTRIES[extension];
  if (!expectedEntry) return;

  try {
    const archive = await fromBufferPromise(data, {
      lazyEntries: true,
      strictFileNames: true,
      validateEntrySizes: true,
    });
    let totalUncompressedBytes = 0;
    let entryCount = 0;
    let hasExpectedEntry = false;
    try {
      for await (const entry of archive.eachEntry()) {
        entryCount += 1;
        if (entryCount > MAX_ARCHIVE_ENTRIES) {
          throw new AttachmentProcessingError("This Office document contains too many internal files.");
        }
        if (entry.isEncrypted() || !entry.canDecodeFileData()) {
          throw new AttachmentProcessingError("Encrypted or unsupported Office documents cannot be read.");
        }
        if (entry.fileName.startsWith("/") || /(^|\/)\.\.(\/|$)/.test(entry.fileName)) {
          throw new AttachmentProcessingError("This Office document contains an unsafe internal file path.");
        }
        totalUncompressedBytes += entry.uncompressedSize;
        if (totalUncompressedBytes > MAX_ARCHIVE_BYTES) {
          throw new AttachmentProcessingError("This Office document expands beyond the safe processing limit.", 413);
        }
        if (entry.fileName.toLowerCase() === expectedEntry) hasExpectedEntry = true;
      }
    } finally {
      archive.close();
    }
    if (!hasExpectedEntry) {
      throw new AttachmentProcessingError(`“${extension.toUpperCase()}” content was not found in this Office document.`);
    }
  } catch (error) {
    if (error instanceof AttachmentProcessingError) throw error;
    throw new AttachmentProcessingError("This Office document is damaged or could not be safely opened.");
  }
}

async function extractLegacySpreadsheet(data: Buffer, name: string) {
  const workbook = XLSX.read(data, { type: "buffer", cellFormula: false, sheetRows: 1_000 });
  if (workbook.SheetNames.length === 0) {
    throw new AttachmentProcessingError(`No worksheets were found in “${name}”.`);
  }
  const sheets = workbook.SheetNames.slice(0, 5).map((sheetName) => {
    const worksheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      raw: false,
      blankrows: false,
      range: "A1:AX1000",
    });
    const table = rows
      .map((row) => Array.isArray(row) ? row.map((cell) => String(cell ?? "")).join(" | ") : "")
      .join("\n");
    return `Sheet: ${sheetName}\n${table}`;
  });
  if (workbook.SheetNames.length > 5) {
    sheets.push(`[Only the first 5 worksheets are included; this workbook has ${workbook.SheetNames.length}.]`);
  }
  return sheets.join("\n\n");
}

async function extractDocument(extension: string, data: Buffer, name: string) {
  if (extension === "txt" || extension === "csv") return decodeText(data, name);
  if (extension === "xls") return extractLegacySpreadsheet(data, name);
  if (extension === "doc") {
    const document = await new WordExtractor().extract(data);
    return document.getBody();
  }

  if (extension !== "docx" && extension !== "xlsx" && extension !== "pptx" && extension !== "pdf") {
    throw new AttachmentProcessingError(`“${name}” is not a supported document type.`);
  }
  const document = await OfficeParser.parseOffice(data, {
    fileType: extension,
    extractAttachments: false,
    includeRawContent: false,
    ocr: false,
    decompressionLimits: {
      maxUncompressedBytes: MAX_ARCHIVE_BYTES,
      maxZipEntries: MAX_ARCHIVE_ENTRIES,
      maxTableCells: 80_000,
      maxXmlElements: 100_000,
      maxRawContentLength: 0,
      maxRepeatedContent: MAX_EXTRACTED_TEXT,
    },
  });
  const text = (await document.to("text")).value;
  if (extension !== "xlsx") return text;
  const sheetNames = document.content
    .filter((node) => node.type === "sheet")
    .map((node, index) => `Sheet ${index + 1}: ${node.metadata?.sheetName ?? "Unnamed"}`);
  return `${sheetNames.join("\n")}\n${text}`;
}

export async function processAttachments(files: File[]): Promise<ProcessedAttachment[]> {
  if (files.length > MAX_ATTACHMENT_COUNT) {
    throw new AttachmentProcessingError(`Attach up to ${MAX_ATTACHMENT_COUNT} files at a time.`);
  }

  let totalBytes = 0;
  let totalImageBytes = 0;
  let imageCount = 0;
  let remainingText = MAX_EXTRACTED_TEXT;
  const processed: ProcessedAttachment[] = [];

  for (const file of files) {
    const name = cleanFileName(file.name);
    const extension = getExtension(name);
    if (!Object.hasOwn(SUPPORTED_MIME_TYPES, extension)) {
      throw new AttachmentProcessingError(`“${name}” is not a supported file type.`);
    }
    if (file.size === 0) throw new AttachmentProcessingError(`“${name}” is empty.`);
    if (file.size > MAX_FILE_BYTES) {
      throw new AttachmentProcessingError(`“${name}” is larger than the 8 MB per-file limit.`, 413);
    }

    totalBytes += file.size;
    if (totalBytes > MAX_TOTAL_FILE_BYTES) {
      throw new AttachmentProcessingError("The combined attachment size exceeds 12 MB.", 413);
    }
    validateMimeType(file, extension);

    const data = Buffer.from(await file.arrayBuffer());
    if (!hasSignature(extension, data)) {
      throw new AttachmentProcessingError(`“${name}” does not contain a valid ${extension.toUpperCase()} file.`);
    }

    const isImage = extension === "jpg" || extension === "jpeg" || extension === "png" || extension === "webp";
    if (isImage) {
      imageCount += 1;
      totalImageBytes += data.byteLength;
      if (imageCount > 3) throw new AttachmentProcessingError("Attach up to 3 images at a time.");
      if (data.byteLength > MAX_IMAGE_BYTES || totalImageBytes > MAX_TOTAL_IMAGE_BYTES) {
        throw new AttachmentProcessingError("Each image must be 4 MB or smaller, with up to 8 MB of images per request.", 413);
      }
      processed.push({
        name,
        kind: "image",
        mimeType: extension === "jpg" || extension === "jpeg" ? "image/jpeg" : `image/${extension}`,
        data,
      });
      continue;
    }

    if (OFFICE_ARCHIVE_ENTRIES[extension]) await validateOfficeArchive(extension, data);
    let text: string;
    try {
      text = await extractDocument(extension, data, name);
    } catch (error) {
      if (error instanceof AttachmentProcessingError) throw error;
      console.error("[chat-attachments] Document parsing failed.", {
        extension,
        message: error instanceof Error ? error.message : "unknown parser error",
      });
      throw new AttachmentProcessingError(`SIGON AI could not read “${name}”. Check that the document is not damaged or password-protected.`);
    }
    const normalizedText = text.trim();
    if (!normalizedText) {
      text = extension === "pdf"
        ? "[No selectable text was found. This may be a scanned or image-only PDF.]"
        : "[No readable text was found in this document.]";
    } else {
      const boundedText = normalizedText.slice(0, remainingText);
      text = boundedText.length < normalizedText.length
        ? `${boundedText}\n[Document text truncated to fit the safe context limit.]`
        : boundedText;
      remainingText = Math.max(0, remainingText - boundedText.length);
    }
    processed.push({
      name,
      kind: "document",
      mimeType: file.type || "application/octet-stream",
      text,
    });
  }

  return processed;
}
