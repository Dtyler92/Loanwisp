type PdfExportResult = { shared: boolean; uri?: string };

export async function exportPdfHtml(
  html: string,
  title: string,
): Promise<PdfExportResult> {
  const frame = document.createElement("iframe");
  frame.title = `${title} PDF preview`;
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, {
    position: "fixed",
    width: "1px",
    height: "1px",
    right: "0",
    bottom: "0",
    border: "0",
    opacity: "0",
  });
  document.body.appendChild(frame);

  const target = frame.contentWindow;
  if (!target) {
    frame.remove();
    throw new Error("Print preview is unavailable.");
  }
  target.document.open();
  target.document.write(html);
  target.document.close();
  await new Promise<void>((resolve) => window.setTimeout(resolve, 50));
  target.focus();
  target.print();
  window.setTimeout(() => frame.remove(), 1_000);
  return { shared: true };
}
