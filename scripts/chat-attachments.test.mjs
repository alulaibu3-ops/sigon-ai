import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "@e965/xlsx";
import {
  AttachmentProcessingError,
  processAttachments,
} from "../lib/chat/attachments.ts";

function makeFile(name, bytes, type) {
  return new File([bytes], name, { type });
}

function makePdf(text) {
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let document = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(document));
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document);
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  document += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(document);
}

function crc32(data) {
  let value = 0xffffffff;
  for (const byte of data) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    }
  }
  return (value ^ 0xffffffff) >>> 0;
}

function makeStoredZip(files) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(content);
    const checksum = crc32(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localParts.push(localHeader, nameBytes, data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(data.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt32LE(localOffset, 42);
    centralParts.push(centralHeader, nameBytes);
    localOffset += localHeader.length + nameBytes.length + data.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(Object.keys(files).length, 8);
  endRecord.writeUInt16LE(Object.keys(files).length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localParts, centralDirectory, endRecord]);
}

function makeMinimalDocx(text) {
  return makeStoredZip({
    "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
  });
}

function makeMinimalPptx(text) {
  return makeStoredZip({
    "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
    "ppt/presentation.xml": `<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/></p:presentation>`,
    "ppt/_rels/presentation.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>`,
    "ppt/slides/slide1.xml": `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Text"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
  });
}

test("accepts a JPEG with a matching image signature", async () => {
  const image = makeFile("photo.jpg", Buffer.from([0xff, 0xd8, 0xff, 0x00]), "image/jpeg");
  const [processed] = await processAttachments([image]);
  assert.equal(processed.kind, "image");
  assert.equal(processed.mimeType, "image/jpeg");
});

test("rejects a file whose content does not match its image extension", async () => {
  const disguised = makeFile("photo.png", Buffer.from("<svg></svg>"), "image/png");
  await assert.rejects(
    processAttachments([disguised]),
    (error) => error instanceof AttachmentProcessingError && /valid PNG/.test(error.message),
  );
});

test("rejects MIME type mismatches before parsing", async () => {
  const mismatched = makeFile(
    "photo.png",
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    "text/plain",
  );
  await assert.rejects(
    processAttachments([mismatched]),
    (error) => error instanceof AttachmentProcessingError && /does not match/.test(error.message),
  );
});

test("extracts CSV text and spreadsheet rows for analysis", async () => {
  const csv = makeFile("notes.csv", "Name,Score\nAmina,91\n", "text/csv");
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([["Name", "Score"], ["Amina", 91]]),
    "Scores",
  );
  const spreadsheet = makeFile(
    "scores.xlsx",
    XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  const processed = await processAttachments([csv, spreadsheet]);
  assert.equal(processed[0].kind, "document");
  assert.match(processed[0].text, /Amina,91/);
  assert.equal(processed[1].kind, "document");
  assert.match(processed[1].text, /Sheet 1: Scores/);
  assert.match(processed[1].text, /Amina/);
});

test("extracts text from PDF and DOCX documents", async () => {
  const pdf = makeFile("brief.pdf", makePdf("Quarterly report"), "application/pdf");
  const docx = makeFile(
    "brief.docx",
    makeMinimalDocx("Project overview"),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  const pptx = makeFile(
    "slides.pptx",
    makeMinimalPptx("Meeting update"),
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  );
  const processed = await processAttachments([pdf, docx, pptx]);
  assert.match(processed[0].text, /Quarterly report/);
  assert.match(processed[1].text, /Project overview/);
  assert.match(processed[2].text, /Meeting update/);
});

test("reads legacy XLS workbooks", async () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([["Name", "Score"], ["Amina", 91]]),
    "Scores",
  );
  const legacyXls = makeFile(
    "scores.xls",
    XLSX.write(workbook, { type: "buffer", bookType: "xls" }),
    "application/vnd.ms-excel",
  );
  const [processed] = await processAttachments([legacyXls]);
  assert.match(processed.text, /Amina/);
  assert.match(processed.text, /91/);
});

test("enforces file count, file size, and text encoding limits", async () => {
  const image = makeFile("photo.webp", Buffer.from("RIFF0000WEBP"), "image/webp");
  await assert.rejects(
    processAttachments(Array.from({ length: 6 }, (_, index) =>
      makeFile(`photo-${index}.jpg`, Buffer.from([0xff, 0xd8, 0xff]), "image/jpeg"),
    )),
    (error) => error instanceof AttachmentProcessingError && /up to 5/.test(error.message),
  );
  await assert.rejects(
    processAttachments([makeFile("large.txt", Buffer.alloc(8 * 1024 * 1024 + 1), "text/plain")]),
    (error) => error instanceof AttachmentProcessingError && error.status === 413,
  );
  await assert.rejects(
    processAttachments([makeFile("bad.txt", Buffer.from([0xff]), "text/plain")]),
    (error) => error instanceof AttachmentProcessingError && /UTF-8/.test(error.message),
  );
  const [webp] = await processAttachments([image]);
  assert.equal(webp.kind, "image");
});
