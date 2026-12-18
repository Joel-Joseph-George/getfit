import readXlsxFile from "read-excel-file/node";
import { downloadVerified } from "../../lib/download.ts";
import { XLSX_SHA256, XLSX_URL } from "./upstream.ts";

type Sheet = unknown[][];
type ReadSheets = (bytes: Buffer) => Promise<{ sheet: string; data: Sheet }[]>;

/**
 * Downloads the pinned INDB.xlsx, verifies it and returns the first sheet's
 * rows. Options are injectable for tests.
 */
export async function fetchIndbSheet(
  options: { fetchImpl?: typeof fetch; sha256?: string; read?: ReadSheets } = {},
): Promise<Sheet> {
  const bytes = await downloadVerified({
    url: XLSX_URL,
    sha256: options.sha256 ?? XLSX_SHA256,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });
  const read: ReadSheets =
    options.read ?? ((b) => readXlsxFile(b) as Promise<{ sheet: string; data: Sheet }[]>);
  const sheets = await read(Buffer.from(bytes));
  const first = sheets[0];
  if (!first) throw new Error("INDB.xlsx has no sheets");
  return first.data;
}
