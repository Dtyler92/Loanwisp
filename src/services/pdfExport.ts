import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

export type PdfExportResult = { shared: boolean; uri?: string };

export async function exportPdfHtml(
  html: string,
  title: string,
): Promise<PdfExportResult> {
  const file = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) return { shared: false, uri: file.uri };
  await Sharing.shareAsync(file.uri, {
    mimeType: "application/pdf",
    dialogTitle: `Share ${title}`,
  });
  return { shared: true, uri: file.uri };
}
