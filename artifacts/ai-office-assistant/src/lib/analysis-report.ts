import * as XLSX from 'xlsx';
import type {
  AnalysisCell,
  AnalysisRow,
  BusinessAnalysis,
} from './business-analysis.ts';

export type AnalysisReportInput = {
  fileName: string;
  sheetName: string;
  headers: string[];
  records: AnalysisRow[];
  analysis: BusinessAnalysis;
};

function spreadsheetValue(value: AnalysisCell) {
  if (value instanceof Date) return value.toISOString();
  return value ?? '';
}

function addSheet(
  workbook: XLSX.WorkBook,
  name: string,
  rows: Array<Array<string | number | boolean | null>>,
) {
  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, worksheet, name);
}

export function createAnalysisReportWorkbook({
  fileName,
  sheetName,
  headers,
  records,
  analysis,
}: AnalysisReportInput) {
  const workbook = XLSX.utils.book_new();
  const sales = analysis.sales;
  const modeLabel =
    sales.mode === 'computed'
      ? `逐行计算：${sales.quantityField} × ${sales.unitPriceField}`
      : sales.mode === 'existing'
        ? `汇总原有字段：${sales.existingAmountField}`
        : '未识别到销售额来源';

  addSheet(workbook, '分析摘要', [
    ['AI智能办公助手 - 数据分析报告'],
    ['文件', fileName],
    ['工作表', sheetName],
    ['数据行数', records.length],
    ['字段数', headers.length],
    ['销售额来源', modeLabel],
    ['有效销售记录', sales.mode === 'missing' ? '' : sales.validCount],
    ['跳过记录', sales.mode === 'missing' ? '' : sales.skippedCount],
    ['总销售额', sales.total],
    ['平均销售额', sales.average],
    ['最高销售额', sales.maximum],
    ['最低销售额', sales.minimum],
    ['金额说明', '金额沿用源字段原单位；未识别币种，也未进行币种换算。'],
    ['中文分析总结', analysis.summary],
  ]);

  addSheet(workbook, '字段统计', [
    [
      '字段名称',
      '识别类型',
      '非空值数量',
      '空值数量',
      '唯一值数量',
      '最小值',
      '平均值',
      '最大值',
      '最早日期',
      '最晚日期',
    ],
    ...analysis.fields.map((field) => [
      field.name,
      field.kind,
      field.nonEmptyCount,
      field.blankCount,
      field.uniqueCount,
      field.numeric?.minimum ?? '',
      field.numeric?.average ?? '',
      field.numeric?.maximum ?? '',
      field.dates?.earliest ?? '',
      field.dates?.latest ?? '',
    ]),
  ]);

  if (sales.mode !== 'missing') {
    addSheet(workbook, '销售计算明细', [
      ['原始行号', ...headers, '分析销售额', '识别日期'],
      ...records.map((record, index) => [
        record.rowNumber,
        ...record.cells.map(spreadsheetValue),
        sales.records[index]?.amount ?? '',
        sales.records[index]?.date ?? '',
      ]),
    ]);
  }

  if (sales.dailySales.length > 0) {
    addSheet(workbook, '日期销售额', [
      ['日期', '销售额', '有效记录数'],
      ...sales.dailySales.map((day) => [
        day.date,
        day.amount,
        day.recordCount,
      ]),
    ]);
  }

  addSheet(workbook, '原始数据', [
    headers,
    ...records.map((record) => record.cells.map(spreadsheetValue)),
  ]);

  return workbook;
}

export function getAnalysisReportFileName(fileName: string) {
  const withoutExtension = fileName.replace(/\.(xlsx|csv)$/i, '');
  const safeBaseName = withoutExtension.replace(/[\\/:*?"<>|]/g, '_') || '数据分析';
  return `${safeBaseName}_分析报告.xlsx`;
}
