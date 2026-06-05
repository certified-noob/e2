import type { PdfKey, PdfSource } from './annotationContract';

export class StaticPdfSource implements PdfSource {
  constructor(private readonly basePath = '/samples/') {}

  async getPdfBytes(key: PdfKey): Promise<ArrayBuffer> {
    const response = await fetch(`${this.basePath}${key}`);
    if (!response.ok) {
      throw new Error(`StaticPdfSource: failed to fetch "${key}" (${response.status})`);
    }
    return response.arrayBuffer();
  }
}
