export type AnalysisCell = string | number | boolean | Date | null | undefined;
export type AnalysisRow = { cells: AnalysisCell[]; rowNumber: number };
export type FieldKind = '空' | '文本' | '数值' | '日期' | '混合';

export type FieldStatistics = {
  name: string;
  kind: FieldKind;
  nonEmptyCount: number;
  blankCount: number;
  uniqueCount: number;
  numeric: { minimum: number; average: number; maximum: number } | null;
  dates: { earliest: string; latest: string } | null;
};

export type SalesRecord = {
  rowNumber: number;
  amount: number | null;
  date: string | null;
};

export type DailySales = { date: string; amount: number; recordCount: number };

export type SalesAnalysis = {
  mode: 'computed' | 'existing' | 'missing';
  quantityField: string | null;
  unitPriceField: string | null;
  existingAmountField: string | null;
  dateField: string | null;
  missingRequirements: string[];
  validCount: number;
  skippedCount: number;
  undatedCount: number;
  total: number | null;
  average: number | null;
  maximum: number | null;
  minimum: number | null;
  records: SalesRecord[];
  dailySales: DailySales[];
};

export type BusinessAnalysis = {
  fields: FieldStatistics[];
  sales: SalesAnalysis;
  summary: string;
};

const isBlank = (value: AnalysisCell) =>
  value === null || value === undefined || String(value).trim() === '';

const normalizeHeader = (value: string) =>
  value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function findHeaderIndex(headers: string[], aliases: string[]) {
  const normalizedAliases = aliases.map(normalizeHeader);
  return headers.findIndex((header) =>
    normalizedAliases.includes(normalizeHeader(header)),
  );
}

function findQuantityIndex(headers: string[]) {
  const index = findHeaderIndex(headers, [
    '销售数量',
    '销售量',
    '销量',
    '销售件数',
    '售出数量',
    '商品数量',
    '订单数量',
    '订购数量',
    '数量',
    '件数',
    'quantity',
    'qty',
    'units sold',
    'sold quantity',
    'sales quantity',
  ]);
  if (index >= 0) return index;
  return headers.findIndex((header) => {
    const name = normalizeHeader(header);
    return name.includes('销售') && name.includes('数量');
  });
}

function findUnitPriceIndex(headers: string[]) {
  const index = findHeaderIndex(headers, [
    '销售单价',
    '商品单价',
    '产品单价',
    '单价',
    '售价',
    'unit price',
    'unitprice',
    'price per unit',
    'price',
  ]);
  if (index >= 0) return index;
  return headers.findIndex((header) => normalizeHeader(header).includes('单价'));
}

function findAmountIndex(headers: string[]) {
  const aliases = [
    '销售额',
    '销售金额',
    '销售总额',
    '销售收入',
    '营业额',
    'revenue',
    'sales revenue',
    'sales amount',
    'salesamount',
    'total sales',
    'totalrevenue',
  ];
  const index = findHeaderIndex(headers, aliases);
  if (index >= 0) return index;
  return headers.findIndex((header) =>
    ['销售额', '销售金额', '销售收入', '营业额'].some((name) =>
      normalizeHeader(header).includes(name),
    ),
  );
}

export function parseNumericValue(value: AnalysisCell): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const negativeByParentheses = /^\(.*\)$/.test(value.trim());
  let normalized = value
    .trim()
    .replace(/^\((.*)\)$/, '$1')
    .replace(/[￥¥$€£]/g, '')
    .replace(/\b(?:CNY|RMB|USD|EUR)\b/gi, '')
    .replace(/\s/g, '')
    .replace(/−/g, '-');
  if (/[，,]/.test(normalized)) {
    const groupingPattern = /^[+-]?\d{1,3}(?:[,，]\d{3})+(?:\.\d+)?$/;
    if (!groupingPattern.test(normalized)) return null;
    normalized = normalized.replace(/[,，]/g, '');
  }
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized) * (negativeByParentheses ? -1 : 1);
  return Number.isFinite(parsed) ? parsed : null;
}

function makeIsoDate(year: number, month: number, day: number) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year.toString().padStart(4, '0')}-${month
    .toString()
    .padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
}

export function parseDateValue(value: AnalysisCell): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value
    .trim()
    .replace(/年/g, '-')
    .replace(/月/g, '-')
    .replace(/日/g, '')
    .replace(/[./]/g, '-');

  const yearFirst = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/);
  if (yearFirst) {
    return makeIsoDate(Number(yearFirst[1]), Number(yearFirst[2]), Number(yearFirst[3]));
  }
  const monthFirst = text.match(/^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})(?:[ T].*)?$/);
  if (monthFirst) {
    const shortYear = Number(monthFirst[3]);
    const year =
      monthFirst[3].length === 2
        ? shortYear <= 29
          ? 2000 + shortYear
          : 1900 + shortYear
        : shortYear;
    return makeIsoDate(year, Number(monthFirst[1]), Number(monthFirst[2]));
  }
  return null;
}

function getFieldStatistics(
  headers: string[],
  records: AnalysisRow[],
): FieldStatistics[] {
  return headers.map((name, columnIndex) => {
    const values = records.map(({ cells }) => cells[columnIndex]);
    const nonEmpty = values.filter((value) => !isBlank(value));
    const numbers = nonEmpty
      .map(parseNumericValue)
      .filter((value): value is number => value !== null);
    const dates = nonEmpty
      .map(parseDateValue)
      .filter((value): value is string => value !== null);
    const uniqueCount = new Set(nonEmpty.map((value) => String(value).trim())).size;

    let kind: FieldKind = '文本';
    if (!nonEmpty.length) kind = '空';
    else if (numbers.length === nonEmpty.length) kind = '数值';
    else if (dates.length === nonEmpty.length) kind = '日期';
    else if (numbers.length > 0 || dates.length > 0) kind = '混合';

    const numeric = numbers.length
      ? {
          minimum: numbers.reduce((min, value) => Math.min(min, value), Infinity),
          average: numbers.reduce((sum, value) => sum + value, 0) / numbers.length,
          maximum: numbers.reduce((max, value) => Math.max(max, value), -Infinity),
        }
      : null;
    const sortedDates = dates.slice().sort();

    return {
      name,
      kind,
      nonEmptyCount: nonEmpty.length,
      blankCount: values.length - nonEmpty.length,
      uniqueCount,
      numeric,
      dates: sortedDates.length
        ? { earliest: sortedDates[0], latest: sortedDates[sortedDates.length - 1] }
        : null,
    };
  });
}

const roundCalculation = (value: number) => Number(value.toFixed(10));

function findDateIndex(headers: string[], fields: FieldStatistics[]) {
  const namedIndex = findHeaderIndex(headers, [
    '日期',
    '销售日期',
    '业务日期',
    '订单日期',
    '下单日期',
    '交易日期',
    '成交日期',
    'date',
    'sales date',
    'order date',
    'transaction date',
    'datetime',
  ]);
  if (namedIndex >= 0) return namedIndex;
  return fields.findIndex((field) => field.kind === '日期');
}

function createSalesAnalysis(
  headers: string[],
  records: AnalysisRow[],
  fields: FieldStatistics[],
): SalesAnalysis {
  const quantityIndex = findQuantityIndex(headers);
  const unitPriceIndex = findUnitPriceIndex(headers);
  const amountIndex = findAmountIndex(headers);
  const dateIndex = findDateIndex(headers, fields);
  const hasQuantityAndPrice = quantityIndex >= 0 && unitPriceIndex >= 0;
  const mode: SalesAnalysis['mode'] = hasQuantityAndPrice
    ? 'computed'
    : amountIndex >= 0
      ? 'existing'
      : 'missing';

  const missingRequirements: string[] = [];
  if (mode === 'missing') {
    if (quantityIndex < 0) missingRequirements.push('销售数量');
    if (unitPriceIndex < 0) missingRequirements.push('单价');
    missingRequirements.push('已有销售额/销售金额字段');
  }

  const salesRecords = records.map(({ cells, rowNumber }) => {
    let amount: number | null = null;
    if (mode === 'computed') {
      const quantity = parseNumericValue(cells[quantityIndex]);
      const price = parseNumericValue(cells[unitPriceIndex]);
      if (quantity !== null && price !== null) {
        amount = roundCalculation(quantity * price);
      }
    } else if (mode === 'existing') {
      amount = parseNumericValue(cells[amountIndex]);
    }
    return {
      rowNumber,
      amount,
      date: dateIndex >= 0 ? parseDateValue(cells[dateIndex]) : null,
    };
  });

  const amounts = salesRecords
    .map(({ amount }) => amount)
    .filter((amount): amount is number => amount !== null);
  const total =
    amounts.length === 0
      ? null
      : roundCalculation(amounts.reduce((sum, amount) => sum + amount, 0));
  const average =
    total === null ? null : roundCalculation(total / amounts.length);
  const minimum = amounts.length
    ? amounts.reduce((min, value) => Math.min(min, value), Infinity)
    : null;
  const maximum = amounts.length
    ? amounts.reduce((max, value) => Math.max(max, value), -Infinity)
    : null;

  const byDate = new Map<string, DailySales>();
  let undatedCount = 0;
  salesRecords.forEach(({ amount, date }) => {
    if (amount === null) return;
    if (!date) {
      undatedCount += 1;
      return;
    }
    const current = byDate.get(date) ?? { date, amount: 0, recordCount: 0 };
    current.amount = roundCalculation(current.amount + amount);
    current.recordCount += 1;
    byDate.set(date, current);
  });

  return {
    mode,
    quantityField: quantityIndex >= 0 ? headers[quantityIndex] : null,
    unitPriceField: unitPriceIndex >= 0 ? headers[unitPriceIndex] : null,
    existingAmountField: amountIndex >= 0 ? headers[amountIndex] : null,
    dateField: dateIndex >= 0 ? headers[dateIndex] : null,
    missingRequirements,
    validCount: amounts.length,
    skippedCount: salesRecords.length - amounts.length,
    undatedCount,
    total,
    average,
    maximum,
    minimum,
    records: salesRecords,
    dailySales: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4 }).format(value);
}

export function analyzeBusinessData(
  headers: string[],
  records: AnalysisRow[],
): BusinessAnalysis {
  const fields = getFieldStatistics(headers, records);
  const sales = createSalesAnalysis(headers, records, fields);
  const summary = [
    `已读取 ${records.length} 行、${headers.length} 个字段。字段类型、非空数、空值数与唯一值均根据当前工作表的实际内容统计。`,
  ];

  if (sales.mode === 'missing') {
    summary.push(
      `未识别到可计算销售额的字段，当前缺少：${sales.missingRequirements.join('、')}。请确认列名包含销售数量和单价，或表中已有销售额/销售金额字段；因此不生成销售额统计和图表。`,
    );
  } else if (sales.validCount === 0) {
    const source =
      sales.mode === 'computed'
        ? `“${sales.quantityField}”与“${sales.unitPriceField}”`
        : `“${sales.existingAmountField}”`;
    summary.push(
      `已识别销售额来源字段 ${source}，但没有可用于计算的有效数字记录；销售额统计暂不可用。`,
    );
  } else {
    const source =
      sales.mode === 'computed'
        ? `按“${sales.quantityField}”×“${sales.unitPriceField}”逐行计算`
        : `使用已有销售额字段“${sales.existingAmountField}”`;
    summary.push(
      `${source}，共纳入 ${sales.validCount} 条有效记录${
        sales.skippedCount
          ? `，跳过 ${sales.skippedCount} 条缺少或无法识别数值的记录`
          : ''
      }。销售额合计 ${formatNumber(sales.total ?? 0)}，平均 ${formatNumber(
        sales.average ?? 0,
      )}，最高 ${formatNumber(sales.maximum ?? 0)}，最低 ${formatNumber(
        sales.minimum ?? 0,
      )}。金额沿用源字段原单位，未识别币种，也未进行币种换算。`,
    );
  }

  if (!sales.dateField) {
    summary.push(
      '未识别到日期字段，无法按日期统计销售额或生成日期趋势；请确认列名或单元格内容包含明确日期。',
    );
  } else if (sales.mode !== 'missing' && sales.validCount > 0) {
    summary.push(
      `已识别日期字段“${sales.dateField}”，按日汇总了 ${sales.dailySales.length} 个日期${
        sales.undatedCount
          ? `；另有 ${sales.undatedCount} 条有效销售记录日期为空或无法识别`
          : ''
      }。`,
    );
  } else {
    summary.push(
      `已识别日期字段“${sales.dateField}”，但当前没有有效销售额，无法按日期汇总。`,
    );
  }

  return { fields, sales, summary: summary.join(' ') };
}
