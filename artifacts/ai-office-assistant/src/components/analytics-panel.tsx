import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownToLine, BarChart3, CalendarDays, ChartNoAxesCombined, Database, FileSpreadsheet } from 'lucide-react';
import type { BusinessAnalysis } from '@/lib/business-analysis';

type AnalyticsPanelProps = {
  analysis: BusinessAnalysis;
  onExport: () => void;
};

const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4 });
const chartGreen = '#47785f';
const axisColor = '#8b978e';

function formatNumber(value: number | null) {
  return value === null ? '—' : numberFormat.format(value);
}

function getSalesSource(analysis: BusinessAnalysis) {
  const { sales } = analysis;
  if (sales.mode === 'computed') {
    return `销售额按每行「${sales.quantityField} × ${sales.unitPriceField}」计算。`;
  }
  if (sales.mode === 'existing') {
    return `销售额来自已有字段「${sales.existingAmountField}」，按有效记录求和。`;
  }
  return '未识别到可用的销售额字段，也没有同时可用的销售数量与单价；因此不生成销售额统计。';
}

export function AnalyticsPanel({ analysis, onExport }: AnalyticsPanelProps) {
  const { sales } = analysis;
  const hasSales = sales.mode !== 'missing' && sales.validCount > 0;
  const dailyData = sales.dailySales.filter((item) => Number.isFinite(item.amount) && item.date);
  const rowPreview = sales.records
    .filter((record) => record.amount !== null && Number.isFinite(record.amount))
    .slice(0, 20)
    .map((record) => ({
      label: `第 ${record.rowNumber} 行`,
      amount: record.amount as number,
    }));
  const amountData = rowPreview;
  const hasTrend = hasSales && dailyData.length > 0;

  return (
    <section className="analytics-panel" aria-labelledby="analytics-heading" data-testid="panel-business-analysis">
      <header className="analytics-header">
        <div className="analytics-heading-copy">
          <span className="analytics-kicker"><ChartNoAxesCombined size={14} /> 数据分析</span>
          <h2 id="analytics-heading">业务概览</h2>
          <p>基于当前工作表的实际字段与记录</p>
        </div>
        <button className="analytics-export" type="button" onClick={onExport} data-testid="button-export-analysis">
          <ArrowDownToLine size={15} aria-hidden="true" />
          导出分析报告
        </button>
      </header>

      <div className="analysis-summary" data-testid="text-analysis-summary">
        <span className="summary-rule" aria-hidden="true" />
        <p>{analysis.summary}</p>
      </div>

      <section className="analytics-section" aria-labelledby="sales-heading">
        <div className="analytics-section-heading">
          <div>
            <span className="analytics-overline">SALES READOUT</span>
            <h3 id="sales-heading">销售额概览</h3>
          </div>
          <span className="source-note"><Database size={13} />{getSalesSource(analysis)}</span>
        </div>

        {hasSales ? (
          <>
            <div className="sales-kpis" aria-label="销售额统计">
              {sales.total !== null && <Kpi label="销售额合计" value={sales.total} testId="value-sales-total" featured />}
              {sales.average !== null && <Kpi label="平均每条记录" value={sales.average} testId="value-sales-average" />}
              {sales.maximum !== null && <Kpi label="最高记录" value={sales.maximum} testId="value-sales-maximum" />}
              {sales.minimum !== null && <Kpi label="最低记录" value={sales.minimum} testId="value-sales-minimum" />}
            </div>
            {amountData.length > 0 ? (
              <div className="analytics-chart-block">
                <div className="chart-title-row">
                  <div><h4>逐条销售额</h4><p>每条有效记录对应的实际销售额</p></div>
                  <span className="chart-unit">源数据原单位</span>
                </div>
                <div className="analytics-chart" role="img" aria-label="最多 20 条有效记录的销售额柱状图" data-testid="chart-sales-amount">
                  <ResponsiveContainer width="100%" height="100%" debounce={0}>
                    <BarChart data={amountData} margin={{ top: 8, right: 12, bottom: 4, left: 2 }}>
                      <CartesianGrid vertical={false} stroke="#e9ece4" strokeDasharray="3 5" />
                      <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={18} />
                      <YAxis tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} width={54} tickFormatter={formatNumber} />
                      <Tooltip
                        cursor={{ fill: '#edf2eb', stroke: 'none' }}
                        contentStyle={{ border: '1px solid #e4e8de', borderRadius: 8, fontSize: 12, color: '#345344' }}
                        formatter={(value) => [formatNumber(Number(value)), '销售额']}
                      />
                      <Bar dataKey="amount" name="销售额" fill={chartGreen} fillOpacity={0.82} activeBar={{ fillOpacity: 1 }} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="analytics-chart-note" data-testid="text-sales-chart-preview-note">
                  此图展示前 {rowPreview.length} 条有效逐行记录；总额与日期统计使用所有可计算记录。
                </p>
              </div>
            ) : (
              <div className="analytics-empty-chart" role="status" data-testid="state-no-sales-chart">
                <BarChart3 size={19} />
                <span>没有可绘制的有效销售额记录。</span>
              </div>
            )}
          </>
        ) : (
          <div className="analytics-missing" role="status" data-testid="state-sales-unavailable">
            <span className="missing-mark" aria-hidden="true">!</span>
            <div>
              <strong>{sales.mode === 'missing' ? '无法计算销售额' : '没有有效销售额记录'}</strong>
              <p>{sales.mode === 'missing'
                ? `缺少可识别的销售额来源。${sales.missingRequirements.length ? `需要：${sales.missingRequirements.join('、')}。` : ''}`
                : '已识别销售额来源字段，但没有可用于计算的有效数字记录。销售额指标与图表暂不可用。'}
              </p>
            </div>
          </div>
        )}
      </section>

      <section className="analytics-section trend-section" aria-labelledby="trend-heading">
        <div className="analytics-section-heading">
          <div>
            <span className="analytics-overline">DATE SERIES</span>
            <h3 id="trend-heading">日期趋势</h3>
          </div>
          {hasTrend && <span className="trend-date-count"><CalendarDays size={13} />{dailyData.length} 个日期</span>}
        </div>
        {hasTrend ? (
          <div className="analytics-chart trend-chart" role="img" aria-label="按日期汇总的销售额趋势折线图" data-testid="chart-sales-trend">
            <ResponsiveContainer width="100%" height="100%" debounce={0}>
              <LineChart data={dailyData} margin={{ top: 10, right: 16, bottom: 4, left: 2 }}>
                <CartesianGrid vertical={false} stroke="#e9ece4" strokeDasharray="3 5" />
                <XAxis dataKey="date" tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={22} />
                <YAxis tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} width={54} tickFormatter={formatNumber} />
                <Tooltip
                  cursor={{ stroke: '#a9b9aa', strokeDasharray: '3 3' }}
                  contentStyle={{ border: '1px solid #e4e8de', borderRadius: 8, fontSize: 12, color: '#345344' }}
                  formatter={(value) => [formatNumber(Number(value)), '销售额']}
                />
                <Line type="linear" dataKey="amount" name="销售额" stroke={chartGreen} strokeWidth={2.4} dot={false} activeDot={{ r: 4, fill: chartGreen, stroke: '#fffefa', strokeWidth: 2 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="analytics-trend-empty" role="status" data-testid="state-no-date-trend">
            <CalendarDays size={18} />
            <div>
              <strong>暂时无法生成日期趋势</strong>
              <p>{!sales.dateField
                ? '没有识别到可用日期字段。请确认表格包含明确的日期列。'
                : !hasSales
                  ? '虽然可能存在日期字段，但当前没有有效销售额数据可供汇总。'
                  : '没有可用的日期与销售额组合记录；请检查日期内容是否可识别。'}
              </p>
            </div>
          </div>
        )}
      </section>

      <section className="analytics-section fields-section" aria-labelledby="fields-heading">
        <div className="analytics-section-heading">
          <div>
            <span className="analytics-overline">COLUMN INVENTORY</span>
            <h3 id="fields-heading">字段统计</h3>
          </div>
          <span className="field-total">{analysis.fields.length} 个字段</span>
        </div>
        {analysis.fields.length ? (
          <div className="field-stat-list" data-testid="list-field-statistics">
            {analysis.fields.map((field, index) => (
              <article className="field-stat-row" key={`${field.name}-${index}`} data-testid={`field-stat-${index + 1}`}>
                <div className="field-stat-name">
                  <span className="field-stat-index">{String(index + 1).padStart(2, '0')}</span>
                  <strong>{field.name}</strong>
                </div>
                <span className={`field-kind kind-${field.kind}`} data-testid={`field-kind-${index + 1}`}>{field.kind}</span>
                <div className="field-stat-values">
                  <FieldValue label="非空" value={field.nonEmptyCount} testId={`field-nonempty-${index + 1}`} />
                  <FieldValue label="空值" value={field.blankCount} testId={`field-blank-${index + 1}`} />
                  <FieldValue label="唯一值" value={field.uniqueCount} testId={`field-unique-${index + 1}`} />
                </div>
                <div className="field-range" data-testid={`field-range-${index + 1}`}>
                  {field.numeric && <><span>最小</span><b>{formatNumber(field.numeric.minimum)}</b><span>平均</span><b>{formatNumber(field.numeric.average)}</b><span>最大</span><b>{formatNumber(field.numeric.maximum)}</b></>}
                  {!field.numeric && field.dates && <><span>日期范围</span><b>{field.dates.earliest}</b><i>至</i><b>{field.dates.latest}</b></>}
                  {!field.numeric && !field.dates && <span className="range-unavailable">无数值或日期范围</span>}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="analytics-trend-empty" role="status" data-testid="state-no-fields">
            <FileSpreadsheet size={18} /><span>当前分析中没有字段统计。</span>
          </div>
        )}
      </section>
    </section>
  );
}

function Kpi({ label, value, testId, featured = false }: { label: string; value: number | null; testId: string; featured?: boolean }) {
  return (
    <div className={`sales-kpi ${featured ? 'sales-kpi-featured' : ''}`} data-testid={testId}>
      <span>{label}</span>
      <strong>{formatNumber(value)}</strong>
      <small>源字段原单位</small>
    </div>
  );
}

function FieldValue({ label, value, testId }: { label: string; value: number; testId: string }) {
  return <span className="field-count" data-testid={testId}><i>{label}</i><b>{numberFormat.format(value)}</b></span>;
}

export default AnalyticsPanel;
