import { useCallback, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react';
import * as XLSX from 'xlsx';
import AnalyticsPanel from '@/components/analytics-panel';
import {
  analyzeBusinessData,
  type AnalysisCell,
  type AnalysisRow,
} from '@/lib/business-analysis';
import {
  createAnalysisReportWorkbook,
  getAnalysisReportFileName,
} from '@/lib/analysis-report';
import {
  AlertCircle,
  ChevronDown,
  Columns3,
  FileSpreadsheet,
  Files,
  Info,
  LockKeyhole,
  Rows3,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

const PREVIEW_LIMIT = 40;
type CellValue = AnalysisCell;
type ParsedRecord = AnalysisRow;
type SheetAnalysis = {
  headers: string[];
  records: ParsedRecord[];
  blankCellCount: number;
  blankRows: number[];
  duplicateCount: number;
  columnCount: number;
};

const isBlank = (value: CellValue) => value === null || value === undefined || String(value).trim() === '';

function inspectSheet(sheet: XLSX.WorkSheet): SheetAnalysis {
  const matrix = XLSX.utils.sheet_to_json<CellValue[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: true,
  });
  while (matrix.length && matrix[matrix.length - 1].every(isBlank)) matrix.pop();
  if (matrix.length === 0) throw new Error('这个工作表没有可读取的内容。请确认第一行包含字段名称。');

  const headerRow = matrix[0] ?? [];
  const columnCount = Math.max(headerRow.length, ...matrix.slice(1).map((row) => row.length), 0);
  if (columnCount === 0) throw new Error('没有检测到任何列。请检查文件内容后重试。');
  const headers = Array.from({ length: columnCount }, (_, index) => {
    const name = headerRow[index];
    return isBlank(name) ? `未命名列 ${index + 1}` : String(name).trim();
  });

  const records: ParsedRecord[] = [];
  matrix.slice(1).forEach((row, index) => {
    const cells = Array.from({ length: columnCount }, (_, col) => row[col] ?? '');
    if (!cells.every(isBlank)) records.push({ cells, rowNumber: index + 2 });
  });

  let blankCellCount = 0;
  const blankRows: number[] = [];
  const seen = new Set<string>();
  let duplicateCount = 0;
  records.forEach(({ cells, rowNumber }) => {
    const blanks = cells.filter(isBlank).length;
    blankCellCount += blanks;
    if (blanks > 0) blankRows.push(rowNumber);
    const key = JSON.stringify(cells.map((cell) => isBlank(cell) ? '' : String(cell).trim()));
    if (seen.has(key)) duplicateCount += 1;
    else seen.add(key);
  });
  return { headers, records, blankCellCount, blankRows, duplicateCount, columnCount };
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState('');
  const [selectedSheet, setSelectedSheet] = useState('');
  const [error, setError] = useState('');
  const [exportMessage, setExportMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);

  const sheetNames = workbook?.SheetNames ?? [];
  const analysis = useMemo(() => {
    if (!workbook || !selectedSheet) return null;
    try {
      return { value: inspectSheet(workbook.Sheets[selectedSheet]), error: '' };
    } catch (issue) {
      return { value: null, error: issue instanceof Error ? issue.message : '无法读取这个工作表。' };
    }
  }, [workbook, selectedSheet]);

  const clearFile = useCallback(() => {
    setWorkbook(null);
    setFileName('');
    setFileSize('');
    setSelectedSheet('');
    setError('');
    setExportMessage('');
    if (inputRef.current) inputRef.current.value = '';
  }, []);

  const processFile = useCallback(async (file?: File) => {
    if (!file) return;
    setError('');
    setExportMessage('');
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['xlsx', 'csv'].includes(extension ?? '')) {
      setError('暂不支持这个文件格式。请选择 .xlsx 或 .csv 文件。');
      return;
    }
    if (file.size === 0) {
      setError('这个文件是空的（0 字节），请另选一个有效文件。');
      return;
    }
    setLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const parsed =
        extension === 'csv'
          ? XLSX.read(new TextDecoder('utf-8').decode(buffer), {
              type: 'string',
              cellDates: true,
              dense: false,
            })
          : XLSX.read(buffer, {
              type: 'array',
              cellDates: true,
              dense: false,
            });
      if (!parsed.SheetNames.length) throw new Error('文件中没有可读取的工作表。');
      setWorkbook(parsed);
      setFileName(file.name);
      setFileSize(formatSize(file.size));
      setSelectedSheet(parsed.SheetNames[0]);
    } catch {
      setWorkbook(null);
      setError('文件无法解析。请确认它是有效且未损坏的 .xlsx 或 .csv 文件。');
    } finally {
      setLoading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }, []);

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    void processFile(event.target.files?.[0]);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    void processFile(event.dataTransfer.files[0]);
  };

  const current = analysis?.value;
  const sheetError = analysis?.error ?? '';
  const visibleRows = current?.records.slice(0, PREVIEW_LIMIT) ?? [];
  const businessAnalysis = useMemo(
    () =>
      current
        ? analyzeBusinessData(current.headers, current.records)
        : null,
    [current],
  );

  const handleExportReport = useCallback(() => {
    if (!current || !businessAnalysis) return;
    try {
      const report = createAnalysisReportWorkbook({
        fileName,
        sheetName: selectedSheet,
        headers: current.headers,
        records: current.records,
        analysis: businessAnalysis,
      });
      XLSX.writeFile(report, getAnalysisReportFileName(fileName), {
        compression: true,
      });
      setExportMessage('分析报告已生成并开始下载。');
    } catch {
      setExportMessage('报告生成失败，请重试或检查浏览器的下载设置。');
    }
  }, [businessAnalysis, current, fileName, selectedSheet]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand" data-testid="text-product-name">
          <span className="brand-mark"><Files size={18} strokeWidth={1.8} /></span>
          <span>AI智能办公助手</span>
        </div>
        <div className="top-meta"><span className="privacy-dot" aria-hidden="true" />仅在本机处理</div>
      </header>

      <main className="main">
        <section className="hero" aria-labelledby="page-title">
          <div>
            <div className="eyebrow"><span className="eyebrow-line" />本地表格检查工具</div>
            <h1 id="page-title">看清表格，<br className="mobile-break" />从这里开始。</h1>
            <p>快速检查行列、空白单元格与重复记录。无需上传，文件始终留在你的设备上。</p>
          </div>
          <div className="hero-index">WORKSPACE&nbsp; / &nbsp;01</div>
        </section>

        <div
          className="upload-panel"
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
          onDrop={onDrop}
          style={dragging ? { borderColor: '#6f987b', background: '#e2ecdf' } : undefined}
          data-testid="dropzone-spreadsheet"
        >
          <div className="upload-copy">
            <span className="upload-icon"><Upload size={21} strokeWidth={1.7} /></span>
            <div>
              <h2>从一份表格开始</h2>
              <p>拖放文件到这里，或从设备中选择。支持 .xlsx 与 .csv</p>
            </div>
          </div>
          <div className="upload-actions">
            {loading ? <div className="processing" role="status"><span className="processing-mark" />正在本地读取文件…</div> : (
              <button className="primary-button" onClick={() => inputRef.current?.click()} data-testid="button-choose-file">
                <Upload size={15} />选择文件
              </button>
            )}
            <span className="quiet-caption">文件不会离开此设备</span>
          </div>
          <input
            ref={inputRef}
            className="file-input"
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            onChange={onFileChange}
            aria-label="选择 XLSX 或 CSV 文件"
            data-testid="input-spreadsheet-file"
          />
        </div>

        {error && (
          <div className="error-state" role="alert" data-testid="status-file-error">
            <AlertCircle size={19} />
            <div><strong>无法读取文件</strong><p>{error}</p></div>
            <button className="error-dismiss" onClick={() => setError('')} aria-label="关闭错误提示" data-testid="button-dismiss-error"><X size={16} /></button>
          </div>
        )}

        <section className="content-card" aria-label="表格检查结果">
          {!workbook ? (
            <div className="empty-workspace" data-testid="state-empty-workspace">
              <div>
                <div className="empty-art"><FileSpreadsheet size={28} strokeWidth={1.4} /></div>
                <h3>工作区已就绪</h3>
                <p>选择一份本地表格，真实的数据概览与预览会显示在这里。</p>
              </div>
            </div>
          ) : (
            <>
              <div className="result-header">
                <div className="file-title">
                  <span className="file-badge"><FileSpreadsheet size={19} /></span>
                  <div><h2 data-testid="text-loaded-filename">{fileName}</h2><p>{fileSize} <span aria-hidden="true">·</span> 已在本机读取</p></div>
                </div>
                <div className="header-tools">
                  {sheetNames.length > 1 && (
                    <label className="select-wrap">
                      <span>工作表</span>
                      <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                        <select value={selectedSheet} onChange={(event) => setSelectedSheet(event.target.value)} aria-label="选择工作表" data-testid="select-worksheet">
                          {sheetNames.map((name) => <option key={name} value={name}>{name}</option>)}
                        </select><ChevronDown size={13} style={{ position: 'absolute', right: 10, pointerEvents: 'none' }} />
                      </span>
                    </label>
                  )}
                  <button className="icon-button" onClick={clearFile} aria-label="移除当前文件" title="移除文件" data-testid="button-clear-file"><X size={16} /></button>
                </div>
              </div>

              {sheetError ? (
                <div className="empty-workspace" role="status" data-testid="status-empty-sheet">
                  <div><div className="empty-art"><AlertCircle size={26} /></div><h3>这个工作表没有可用数据</h3><p>{sheetError}</p></div>
                </div>
              ) : current && (
                <>
                  <div className="metrics" data-testid="data-metrics">
                    <Metric icon={<Rows3 size={14} />} label="数据行数" value={current.records.length} note="不含表头与全空行" />
                    <Metric icon={<Columns3 size={14} />} label="字段 / 列" value={current.columnCount} note="第一行作为字段名称" />
                    <Metric icon={<Info size={14} />} label="空白单元格" value={current.blankCellCount} note={current.blankRows.length ? `分布在 ${current.blankRows.length} 行` : '未发现空白单元格'} alert={current.blankCellCount > 0} />
                    <Metric icon={<Files size={14} />} label="重复整行" value={current.duplicateCount} note="重复记录（不含首次出现）" alert={current.duplicateCount > 0} />
                  </div>

                  <div className="fields-area">
                    <div className="section-label"><Columns3 size={14} />字段名称 <span className="field-num">{current.headers.length} 列</span></div>
                    <div className="field-list">
                      {current.headers.map((header, index) => (
                        <span className={`field-chip ${header.startsWith('未命名列 ') ? 'missing' : ''}`} key={`${header}-${index}`} data-testid={`chip-field-${index + 1}`}>
                          <span className="field-num">{String(index + 1).padStart(2, '0')}</span>{header}
                        </span>
                      ))}
                    </div>
                    {current.blankRows.length > 0 && (
                      <div style={{ marginTop: 15, display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 11, lineHeight: 1.7 }} data-testid="text-rows-with-blanks">
                        <span style={{ color: '#a8664e', flex: 'none' }}>含空白的行</span>
                        <span style={{ color: '#808c83' }}>
                          {current.blankRows.slice(0, 24).map((row) => `第 ${row} 行`).join('、')}
                          {current.blankRows.length > 24 ? `，另有 ${current.blankRows.length - 24} 行` : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="table-top">
                    <div className="section-label"><Rows3 size={14} />数据预览</div>
                    <span className="row-count">显示 {visibleRows.length} / {current.records.length} 行</span>
                  </div>
                  {visibleRows.length > 0 ? (
                    <div className="table-scroll">
                      <table className="data-table" data-testid="table-data-preview">
                        <thead><tr><th scope="col">行</th>{current.headers.map((header, index) => <th scope="col" key={`${header}-${index}`}>{header}</th>)}</tr></thead>
                        <tbody>
                          {visibleRows.map(({ cells, rowNumber }) => (
                            <tr key={rowNumber} data-testid={`row-preview-${rowNumber}`}>
                              <td className="row-index">{rowNumber}</td>
                              {current.headers.map((_, index) => {
                                const value = cells[index];
                                return <td className={isBlank(value) ? 'blank-cell' : ''} key={index} title={isBlank(value) ? '空白' : String(value)}>{isBlank(value) ? '空白' : String(value)}</td>;
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div style={{ padding: '28px 25px', textAlign: 'center', color: '#89958d', fontSize: 12 }} data-testid="state-no-data-rows">只有字段行，尚无数据记录。</div>
                  )}
                  {current.records.length > PREVIEW_LIMIT && (
                    <div className="preview-note" data-testid="text-preview-cap"><Info size={14} />为保持浏览流畅，预览仅展示前 {PREVIEW_LIMIT} 行；上方统计基于全部 {current.records.length} 行。</div>
                  )}
                </>
              )}
            </>
          )}
        </section>

        {businessAnalysis && current && (
          <>
            <AnalyticsPanel
              analysis={businessAnalysis}
              onExport={handleExportReport}
            />
            {exportMessage && (
              <p className="export-status" role="status" data-testid="status-export-report">
                {exportMessage}
              </p>
            )}
          </>
        )}

        <aside className="privacy-note">
          <ShieldCheck size={17} />
          <span><strong>你的文件只在浏览器本地解析。</strong>不会上传到服务器，不会调用 AI，也不会保存文件副本。关闭或刷新页面后，当前工作区即被清除。</span>
          <LockKeyhole size={14} aria-hidden="true" />
        </aside>
      </main>
      <footer className="footer"><span>专注检查，不打扰工作。</span><span className="footer-mark"><Sparkles size={11} style={{ display: 'inline', verticalAlign: '-2px' }} /> &nbsp;LOCAL FIRST</span></footer>
    </div>
  );
}

function Metric({ icon, label, value, note, alert = false }: { icon: ReactNode; label: string; value: number; note: string; alert?: boolean }) {
  return (
    <div className={`metric ${alert ? 'alert' : ''}`} data-testid={`metric-${label}`}>
      <div className="metric-label">{icon}{label}</div>
      <div className="metric-value">{value.toLocaleString('zh-CN')}</div>
      <div className="metric-note">{note}</div>
    </div>
  );
}

export default App;
