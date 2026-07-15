// Extract text from an uploaded PDF (e.g. a LinkedIn "Save to PDF" export),
// then the caller discards the PDF — we only ever keep the extracted text
// (privacy + storage). This is the legal alternative to scraping LinkedIn:
// the user downloads their own or a viewed profile as PDF and uploads it.

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  // unpdf bundles pdf.js and runs in the Node server runtime.
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  const joined = Array.isArray(text) ? text.join("\n") : text;
  // Collapse whitespace and cap length (LinkedIn PDFs are short; the cap keeps
  // downstream LLM calls cheap and blocks pathological inputs).
  return joined.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 8000);
}
