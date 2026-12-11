// Import entries from Excel
// =========================
// 1. Download the template (Entries sheet with a category dropdown) or use
//    any sheet with Date, Category and Amount columns.
// 2. Upload it: the API reads and checks every row and saves nothing.
// 3. Review: rows with errors block the import; entries already saved are
//    skipped unless unticked. Import saves every row with its journal
//    entries in one go — all of them or none.

import { useMemo, useState } from "react";
import { Alert, Button, Checkbox, Modal, Segmented, Spin, Table, Tooltip, Upload, message } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CheckCircleFilled, DownloadOutlined, FileExcelOutlined, InboxOutlined, WarningFilled, CloseCircleFilled } from "@ant-design/icons";
import dayjs from "dayjs";
import {
  commitExpenseImport,
  downloadExpenseImportTemplate,
  previewExpenseImport,
  ExpenseImportResult,
  ExpenseImportRow,
} from "../../../services/expenseService";
import { Pill } from "../../ui/PageKit";
import { money } from "./categoryKind";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Called after a successful import so the list can reload. */
  onImported: (result: ExpenseImportResult) => void;
};

type Filter = "all" | "error" | "duplicate" | "ready";

const errMsg = (e: unknown, fallback: string) =>
  e && typeof e === "object" && typeof (e as { message?: unknown }).message === "string" ? (e as { message: string }).message : fallback;

const fmtDay = (d?: string | null) => (d ? dayjs(d).format("MMM D, YYYY") : null);

export default function ImportEntriesModal({ open, onClose, onImported }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ExpenseImportResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");

  const reset = () => {
    setFile(null);
    setPreview(null);
    setFileError(null);
    setSkipDuplicates(true);
    setFilter("all");
  };

  const close = () => {
    if (committing) return;
    reset();
    onClose();
  };

  const downloadTemplate = async () => {
    setDownloading(true);
    try {
      const blob = await downloadExpenseImportTemplate();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "entries-import-template.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      message.error(errMsg(e, "Couldn't download the template"));
    } finally {
      setDownloading(false);
    }
  };

  const check = async (f: File) => {
    setFile(f);
    setPreview(null);
    setFileError(null);
    setFilter("all");
    setSkipDuplicates(true);
    setChecking(true);
    try {
      const r = await previewExpenseImport(f);
      setPreview(r);
      if (r.totalRows === 0) setFileError("The file has the right columns but no entries under them.");
      else if (r.errorRows > 0) setFilter("error");
    } catch (e) {
      setFileError(errMsg(e, "Couldn't read the file"));
    } finally {
      setChecking(false);
    }
  };

  const counts = useMemo(() => {
    const rows = preview?.rows ?? [];
    const ready = rows.filter((r) => r.status === "ready");
    const dups = rows.filter((r) => r.status === "duplicate");
    const toImport = skipDuplicates ? ready : [...ready, ...dups];
    return {
      total: rows.length,
      errors: rows.filter((r) => r.status === "error").length,
      dups: dups.length,
      ready: ready.length,
      importCount: toImport.length,
      importAmount: toImport.reduce((s, r) => s + (r.amount ?? 0), 0),
    };
  }, [preview, skipDuplicates]);

  const shown = useMemo(
    () => (preview?.rows ?? []).filter((r) => filter === "all" || r.status === filter),
    [preview, filter]
  );

  const doImport = async () => {
    if (!file) return;
    setCommitting(true);
    try {
      const r = await commitExpenseImport(file, skipDuplicates);
      if (r.committed) {
        message.success(r.message || `Imported ${r.importedCount} entries`);
        onImported(r);
        reset();
        onClose();
      } else {
        // Something changed since the check (or a row failed): show why.
        setPreview(r);
        if (r.errorRows > 0) setFilter("error");
        message.error(r.message || "Nothing was imported");
        setFileError(r.message || "Nothing was imported");
      }
    } catch (e) {
      const m = errMsg(e, "Import failed. Nothing was imported.");
      message.error(m);
      setFileError(m);
    } finally {
      setCommitting(false);
    }
  };

  const columns: ColumnsType<ExpenseImportRow> = [
    { title: "Row", dataIndex: "rowNumber", width: 64, render: (v: number) => <span className="tabular-nums text-gray-500">{v}</span> },
    {
      title: "Date",
      key: "date",
      width: 190,
      render: (_, r) => {
        const f = fmtDay(r.fromDate);
        const t = r.toDate && r.toDate !== r.fromDate ? fmtDay(r.toDate) : null;
        return f ? (
          <span className="whitespace-nowrap tabular-nums">{t ? `${f} – ${t}` : f}</span>
        ) : (
          <span className="text-gray-400">—</span>
        );
      },
    },
    {
      title: "Category",
      dataIndex: "categoryName",
      width: 200,
      render: (v: string | null, r) =>
        v ? <span className={r.categoryId ? "font-medium" : "text-red-600 dark:text-red-400"}>{v}</span> : <span className="text-gray-400">—</span>,
    },
    {
      title: "Amount",
      dataIndex: "amount",
      align: "right",
      width: 120,
      render: (v: number | null) => (v != null ? <span className="whitespace-nowrap font-semibold tabular-nums">{money(v)}</span> : <span className="text-gray-400">—</span>),
    },
    { title: "Paid by", dataIndex: "paymentMethod", width: 110, render: (v: string | null) => (v ? <Pill>{v}</Pill> : null) },
    {
      title: "Comment",
      dataIndex: "comment",
      ellipsis: { showTitle: false },
      render: (v: string | null) => (v ? <Tooltip title={v} placement="topLeft"><span>{v}</span></Tooltip> : <span className="text-gray-400">—</span>),
    },
    {
      title: "Check",
      key: "status",
      width: 300,
      render: (_, r) => (
        <div className="space-y-1 text-xs">
          {r.status === "error" && <Pill tone="red" dot>Fix this row</Pill>}
          {r.status === "duplicate" && <Pill tone="amber" dot>{skipDuplicates ? "Already saved — skipped" : "Already saved — will import again"}</Pill>}
          {r.status === "ready" && <Pill tone="emerald" dot>Ready</Pill>}
          {r.status === "imported" && <Pill tone="emerald" dot>Imported #{r.expenseId}</Pill>}
          {r.status === "skipped" && <Pill tone="gray" dot>Skipped</Pill>}
          {r.errors.map((e, i) => (
            <div key={`e${i}`} className="flex gap-1 text-red-600 dark:text-red-400"><CloseCircleFilled className="mt-0.5" /> <span>{e}</span></div>
          ))}
          {r.warnings.map((w, i) => (
            <div key={`w${i}`} className="flex gap-1 text-amber-700 dark:text-amber-300"><WarningFilled className="mt-0.5" /> <span>{w}</span></div>
          ))}
        </div>
      ),
    },
  ];

  const hasRows = !!preview && preview.totalRows > 0;
  const canImport = hasRows && counts.errors === 0 && counts.importCount > 0 && !checking;

  return (
    <Modal
      open={open}
      title={<span className="flex items-center gap-2"><FileExcelOutlined className="text-emerald-600" /> Import entries from Excel</span>}
      onCancel={close}
      width={hasRows ? 1200 : 640}
      maskClosable={!committing}
      closable={!committing}
      destroyOnHidden
      footer={
        hasRows ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button onClick={close} disabled={committing}>Cancel</Button>
            <Button type="primary" onClick={doImport} loading={committing} disabled={!canImport}>
              {counts.errors > 0
                ? `Fix ${counts.errors} row${counts.errors === 1 ? "" : "s"} first`
                : `Import ${counts.importCount.toLocaleString("en-US")} entr${counts.importCount === 1 ? "y" : "ies"} · ${money(counts.importAmount)}`}
            </Button>
          </div>
        ) : (
          <Button onClick={close}>Close</Button>
        )
      }
    >
      {!hasRows ? (
        <div className="space-y-4 pt-2">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            One row per entry with <b>Date</b>, <b>Category</b> and <b>Amount</b>; <b>To date</b>, <b>Paid by</b> and <b>Comment</b> are optional.
            Every row is checked before anything is saved.
          </p>
          <Button icon={<DownloadOutlined />} onClick={downloadTemplate} loading={downloading}>Download template</Button>
          <Spin spinning={checking} tip="Checking the file…">
            <Upload.Dragger
              accept=".xlsx,.xlsm"
              multiple={false}
              showUploadList={false}
              disabled={checking}
              beforeUpload={(f) => {
                check(f);
                return false;
              }}
            >
              <p className="ant-upload-drag-icon"><InboxOutlined /></p>
              <p className="ant-upload-text">Click or drop your Excel file here</p>
              <p className="ant-upload-hint">.xlsx — nothing is saved until you confirm</p>
            </Upload.Dragger>
          </Spin>
          {fileError && <Alert type="error" showIcon message={fileError} />}
        </div>
      ) : (
        <div className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-2">
              <FileExcelOutlined className="text-emerald-600" />
              <span className="font-medium">{file?.name}</span>
            </span>
            <Button type="link" onClick={reset} disabled={committing}>Choose another file</Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="Rows in the file" value={counts.total.toLocaleString("en-US")} />
            <Stat label="Ready" value={counts.ready.toLocaleString("en-US")} tone="emerald" />
            <Stat label="With errors" value={counts.errors.toLocaleString("en-US")} tone={counts.errors ? "red" : undefined} />
            <Stat label="Already saved" value={counts.dups.toLocaleString("en-US")} tone={counts.dups ? "amber" : undefined} />
          </div>

          {counts.errors > 0 ? (
            <Alert
              type="error"
              showIcon
              message={`${counts.errors} row${counts.errors === 1 ? " needs" : "s need"} fixing`}
              description="Fix them in Excel and upload the file again. Nothing is imported until every row is valid."
            />
          ) : (
            <Alert
              type="success"
              showIcon
              icon={<CheckCircleFilled />}
              message={`Every row is valid. ${counts.importCount.toLocaleString("en-US")} entr${counts.importCount === 1 ? "y" : "ies"} totalling ${money(counts.importAmount)} will be added.`}
              description="Each one posts to its category's account against 1000 Cash, like Add entry."
            />
          )}
          {fileError && counts.errors === 0 && <Alert type="error" showIcon message={fileError} />}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              value={filter}
              onChange={(v) => setFilter(v as Filter)}
              options={[
                { value: "all", label: `All (${counts.total})` },
                { value: "error", label: `Errors (${counts.errors})` },
                { value: "duplicate", label: `Already saved (${counts.dups})` },
                { value: "ready", label: `Ready (${counts.ready})` },
              ]}
            />
            {counts.dups > 0 && (
              <Checkbox checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} disabled={committing}>
                Skip the {counts.dups} entr{counts.dups === 1 ? "y" : "ies"} already saved
              </Checkbox>
            )}
          </div>

          <Table
            rowKey="rowNumber"
            size="small"
            columns={columns}
            dataSource={shown}
            scroll={{ x: 1100, y: 420 }}
            pagination={shown.length > 100 ? { pageSize: 100, showSizeChanger: false } : false}
          />
        </div>
      )}
    </Modal>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "emerald" | "red" | "amber" }) {
  const cls = tone === "emerald"
    ? "text-emerald-700 dark:text-emerald-300"
    : tone === "red"
      ? "text-red-600 dark:text-red-400"
      : tone === "amber"
        ? "text-amber-700 dark:text-amber-300"
        : "text-gray-900 dark:text-gray-100";
  return (
    <div className="rounded-lg border border-gray-100 px-3 py-2 dark:border-white/10">
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${cls}`}>{value}</div>
    </div>
  );
}
