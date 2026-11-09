import ExcelJS from "exceljs";
import iconv from "iconv-lite";
import Papa from "papaparse";

export type ParsedTable = {
  headers: string[];
  rows: { rowNo: number; cells: Record<string, string> }[];
};

const MAX_ROWS = 5000;

export class ImportFileError extends Error {}

function decodeCsv(buffer: Buffer): string {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString("utf8");
  }
  const utf8 = buffer.toString("utf8");
  if (utf8.includes("\uFFFD")) return iconv.decode(buffer, "gbk");
  return utf8;
}

function tableFromMatrix(matrix: string[][]): ParsedTable {
  const headerRow = matrix[0] ?? [];
  const headers = headerRow.map((cell, index) => cell.trim() || `列${index + 1}`);
  const seen = new Map<string, number>();
  const uniqueHeaders = headers.map((header) => {
    const count = seen.get(header) ?? 0;
    seen.set(header, count + 1);
    return count === 0 ? header : `${header}_${count + 1}`;
  });
  const rows: ParsedTable["rows"] = [];
  for (let index = 1; index < matrix.length; index += 1) {
    const line = matrix[index] ?? [];
    if (line.every((cell) => cell.trim() === "")) continue;
    const cells: Record<string, string> = {};
    uniqueHeaders.forEach((header, column) => {
      cells[header] = (line[column] ?? "").trim();
    });
    rows.push({ rowNo: index + 1, cells });
  }
  if (uniqueHeaders.every((header) => header.startsWith("列"))) {
    throw new ImportFileError("没有读到表头");
  }
  if (rows.length === 0) throw new ImportFileError("文件里没有数据行");
  if (rows.length > MAX_ROWS) {
    throw new ImportFileError(`单次最多导入 ${MAX_ROWS} 行`);
  }
  return { headers: uniqueHeaders, rows };
}

function cellText(cell: ExcelJS.Cell): string {
  const value = cell.value;
  if (value == null) return "";
  if (value instanceof Date) {
    const y = value.getUTCFullYear();
    const mo = String(value.getUTCMonth() + 1).padStart(2, "0");
    const d = String(value.getUTCDate()).padStart(2, "0");
    const hh = String(value.getUTCHours()).padStart(2, "0");
    const mm = String(value.getUTCMinutes()).padStart(2, "0");
    const ss = String(value.getUTCSeconds()).padStart(2, "0");
    if (hh === "00" && mm === "00" && ss === "00") return `${y}-${mo}-${d}`;
    return `${y}-${mo}-${d} ${hh}:${mm}:${ss}`;
  }
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim();
  if (typeof value === "object" && "text" in value && value.text) return String(value.text).trim();
  if (typeof value === "object" && "result" in value && value.result != null) {
    return String(value.result).trim();
  }
  if (typeof value === "object" && "richText" in value && Array.isArray(value.richText)) {
    return value.richText.map((part) => part.text).join("").trim();
  }
  return String(value).trim();
}

async function parseXlsx(buffer: Buffer): Promise<ParsedTable> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new ImportFileError("工作簿里没有表格");
  const matrix: string[][] = [];
  const width = sheet.columnCount;
  sheet.eachRow({ includeEmpty: true }, (row) => {
    const line: string[] = [];
    for (let column = 1; column <= width; column += 1) {
      line.push(cellText(row.getCell(column)));
    }
    matrix.push(line);
  });
  return tableFromMatrix(matrix);
}

function parseCsv(buffer: Buffer): ParsedTable {
  const text = decodeCsv(buffer);
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = first.split("\t").length > first.split(",").length ? "\t" : ",";
  const parsed = Papa.parse<string[]>(text, {
    delimiter,
    skipEmptyLines: false,
  });
  if (parsed.errors.length && parsed.data.length === 0) {
    throw new ImportFileError("CSV 无法解析");
  }
  return tableFromMatrix(parsed.data.map((line) => line.map((cell) => (cell ?? "").trim())));
}

export async function parseTabularFile(buffer: Buffer, filename: string): Promise<ParsedTable> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) return parseCsv(buffer);
  if (lower.endsWith(".xlsx")) return parseXlsx(buffer);
  if (lower.endsWith(".xls")) {
    throw new ImportFileError("暂不支持旧版 .xls，请另存为 .xlsx 或 CSV");
  }
  throw new ImportFileError("只接受 CSV 或 Excel（.xlsx）");
}
