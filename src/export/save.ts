// File output for exports. In Electron: native save dialogs via IPC ('export:save', 'export:pdf').
// In a plain browser: Blob + anchor download, and a hidden iframe + window.print() for PDF.

interface ExportBridge {
  isElectron: boolean;
  exportSave?: (suggestedName: string, data: string | Uint8Array, filterName: string, extensions: string[]) => Promise<string | null>;
  exportPdf?: (suggestedName: string, html: string) => Promise<string | null>;
}

const bridge = () => (window as unknown as { renoview?: ExportBridge }).renoview;

/** Save a text file. Returns the saved path/name, or null when the user cancelled. */
export async function saveTextFile(name: string, data: string, mime: string, filterName: string): Promise<string | null> {
  const ext = name.split('.').pop() ?? 'txt';
  const b = bridge();
  if (b?.isElectron && b.exportSave) return b.exportSave(name, data, filterName, [ext]);
  const blob = new Blob([data], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return name;
}

/** Save an image (or any binary file). Returns the saved path/name, or null when the user cancelled. */
export async function saveBlob(name: string, blob: Blob, filterName: string): Promise<string | null> {
  const ext = name.split('.').pop() ?? 'bin';
  const b = bridge();
  if (b?.isElectron && b.exportSave) return b.exportSave(name, new Uint8Array(await blob.arrayBuffer()), filterName, [ext]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return name;
}

/**
 * Print a standalone HTML report to PDF. Electron renders it off-screen with printToPDF and asks
 * where to save it; browsers open the system print dialog (choose "Save as PDF").
 */
export async function savePdf(name: string, html: string): Promise<string | null> {
  const b = bridge();
  if (b?.isElectron && b.exportPdf) return b.exportPdf(name, html);
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  await new Promise<void>((resolve) => {
    frame.onload = () => resolve();
    frame.srcdoc = html;
  });
  frame.contentWindow?.focus();
  frame.contentWindow?.print();
  setTimeout(() => frame.remove(), 60000);
  return null;
}
