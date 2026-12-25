import readXlsxFile from "read-excel-file/node";
import { downloadVerified } from "../../lib/download.ts";
import { RECIPES_XLSX_SHA256, RECIPES_XLSX_URL, XLSX_SHA256, XLSX_URL } from "./upstream.ts";

type Sheet = unknown[][];
type ReadSheets = (bytes: Buffer) => Promise<{ sheet: string; data: Sheet }[]>;

type FetchOptions = {
  fetchImpl?: typeof fetch;
  sha256?: string;
  read?: ReadSheets;
  attempts?: number;
};

/** Downloads a pinned workbook, verifies it and returns its first sheet's rows. */
async function fetchFirstSheet(url: string, sha256: string, options: FetchOptions): Promise<Sheet> {
  const bytes = await downloadVerified({
    url,
    sha256: options.sha256 ?? sha256,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.attempts ? { attempts: options.attempts } : {}),
  });
  const read: ReadSheets =
    options.read ?? ((b) => readXlsxFile(b) as Promise<{ sheet: string; data: Sheet }[]>);
  const sheets = await read(Buffer.from(bytes));
  const first = sheets[0];
  if (!first) throw new Error(`${url.split("/").pop()} has no sheets`);
  return first.data;
}

/** The pinned INDB.xlsx nutrient sheet. Options are injectable for tests. */
export function fetchIndbSheet(options: FetchOptions = {}): Promise<Sheet> {
  return fetchFirstSheet(XLSX_URL, XLSX_SHA256, options);
}

/** The pinned recipes.xlsx ingredient sheet. Options are injectable for tests. */
export function fetchIndbRecipesSheet(options: FetchOptions = {}): Promise<Sheet> {
  return fetchFirstSheet(RECIPES_XLSX_URL, RECIPES_XLSX_SHA256, options);
}
