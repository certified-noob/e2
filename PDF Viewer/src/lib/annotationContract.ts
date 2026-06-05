/** A stable identifier for a PDF (e.g. "Canadian Electrical Code 2021.pdf").
 *  Treat it as an opaque string key — do not parse it. */
export type PdfKey = string;

/** Where the PDF *bytes* come from. (App side: Firebase Storage.) */
export interface PdfSource {
  /** Return the raw PDF bytes for this key. */
  getPdfBytes(key: PdfKey): Promise<ArrayBuffer | Blob>;
}

/** The annotation record persisted per PDF. The annotation payload is XFDF;
 *  the envelope is JSON so we can version + attach metadata. */
export interface AnnotationRecord {
  schemaVersion: number; // start at 1
  pdfKey: PdfKey;
  xfdf: string; // full XFDF document (Apryse exportAnnotations())
  updatedAt: string; // ISO string
  updatedBy?: string; // user id/initials
}

/** Where annotations are loaded/saved. (App side: Firestore doc or a
 *  pdfs/<key>.xfdf sidecar in Storage.) */
export interface AnnotationStore {
  /** Return the saved record for this key, or null if none exists yet. */
  load(key: PdfKey): Promise<AnnotationRecord | null>;
  /** Persist the full record (last-write-wins is acceptable for v1). */
  save(record: AnnotationRecord): Promise<void>;
}

/** Identity + permissions for the session. */
export interface ViewerUser {
  id: string; // e.g. initials or uid
  displayName: string;
  readOnly?: boolean; // if true, viewer loads annotations but blocks editing
}
