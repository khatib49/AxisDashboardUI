// Day Receipt
// ===========
// The cashier's money count for one business day: 04:00 Beirut → next day
// 04:00, so the late-night sales after midnight stay on the evening they
// belong to. Shows what should be in the drawer (cash sales + pay-ins −
// pay-outs), what was paid by wallet / online, and a per-cashier split.
// "Counted" is a scratch field for the count — it isn't saved.

import { useCallback, useEffect, useState } from "react";
import PageMeta from "../../components/common/PageMeta";
import PageBreadcrumb from "../../components/common/PageBreadCrumb";
import Loader from "../../components/ui/Loader";
import Alert from "../../components/ui/alert/Alert";
import { getDayReceipt, DayReceiptDto } from "../../services/tillService";
import { getRates, pickSecondaryRate } from "../../services/currencyService";
import { formatDual, formatUsd } from "../../utils/money";

const shiftDay = (ymd: string, days: number): string => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function DayReceipt() {
  const [date, setDate] = useState<string | null>(null);   // null = today's business day
  const [today, setToday] = useState<string | null>(null);
  const [data, setData] = useState<DayReceiptDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rate, setRate] = useState(0);
  const [counted, setCounted] = useState("");

  const load = useCallback(async (d: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const r = await getDayReceipt(d ?? undefined);
      setData(r);
      if (d === null) setToday(r.businessDate);
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } }; message?: string };
      setError(err?.response?.data?.message || err?.message || "Could not load the day receipt.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(date); }, [date, load]);
  useEffect(() => { getRates().then((c) => setRate(pickSecondaryRate(c))).catch(() => setRate(0)); }, []);
  useEffect(() => { setCounted(""); }, [date]);

  const money = (v: number) => (rate > 0 ? formatDual(v, rate) : formatUsd(v));
  const current = data?.businessDate ?? date ?? today;
  const atToday = !!today && current === today;
  const countedNum = counted.trim() === "" ? null : Number(counted);
  const variance = data && countedNum !== null && !Number.isNaN(countedNum) ? Math.round((countedNum - data.expectedCash) * 100) / 100 : null;

  const Row = ({ label, value, strong = false, tone = "" }: { label: string; value: string; strong?: boolean; tone?: string }) => (
    <div className={`flex items-center justify-between gap-3 py-1.5 text-sm ${strong ? "font-semibold" : ""} ${tone}`}>
      <span className="text-gray-600 dark:text-gray-300 print:text-black">{label}</span>
      <span className="tabular-nums text-right text-gray-900 dark:text-white print:text-black">{value}</span>
    </div>
  );
  const Heading = ({ children }: { children: React.ReactNode }) => (
    <h4 className="mb-1 mt-4 border-b border-gray-200 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500 first:mt-0 dark:border-gray-700 dark:text-gray-400 print:text-black">{children}</h4>
  );

  return (
    <>
      <PageMeta title="Day Receipt | Axis" description="Count the money for the business day (4:00 to 4:00)" />
      <PageBreadcrumb pageTitle="Day Receipt" />

      {/* Day picker */}
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <button
          onClick={() => current && setDate(shiftDay(current, -1))}
          disabled={!current || loading}
          className="h-11 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/5"
        >◀ Previous day</button>
        <input
          type="date"
          value={current ?? ""}
          max={today ?? undefined}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
        />
        <button
          onClick={() => current && setDate(shiftDay(current, 1))}
          disabled={!current || atToday || loading}
          className="h-11 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/5"
        >Next day ▶</button>
        {!atToday && (
          <button onClick={() => setDate(null)} className="h-11 rounded-lg px-3 text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Today</button>
        )}
        <div className="flex-1" />
        <button onClick={() => load(date)} disabled={loading} className="h-11 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-white/5">Refresh</button>
        <button onClick={() => window.print()} disabled={!data} className="h-11 rounded-lg bg-brand-500 px-5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50">Print</button>
      </div>

      {error && <div className="mb-4 print:hidden"><Alert variant="error" title="Error" message={error} /></div>}

      {loading && !data ? (
        <div className="flex justify-center py-10"><Loader /></div>
      ) : data && (
        <div className="day-receipt mx-auto max-w-2xl rounded-lg border border-gray-200 bg-white p-5 text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 print:max-w-none print:border-0 print:p-0 print:text-black">
          <div className="mb-3 text-center">
            <h3 className="text-lg font-bold">Day Receipt</h3>
            <p className="text-sm">{when(data.fromUtc)} → {when(data.toUtc)}{data.branchName ? ` · ${data.branchName}` : ""}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 print:text-black">
              {data.isComplete ? "Day closed" : "Day still running, figures so far"} · printed {when(data.generatedOn)}
            </p>
          </div>

          <Heading>Cash to count</Heading>
          <Row label="Cash sales" value={money(data.cashSales)} />
          <Row label={`+ Pay-ins (${data.payInCount})`} value={money(data.payInTotal)} />
          <Row label={`− Pay-outs (${data.payOutCount})`} value={money(data.payOutTotal)} />
          <div className="my-1 border-t border-dashed border-gray-300 dark:border-gray-600" />
          <Row label="Expected cash in drawer" value={money(data.expectedCash)} strong />

          <div className="mt-2 flex items-center justify-between gap-3 print:hidden">
            <label htmlFor="counted" className="text-sm text-gray-600 dark:text-gray-300">Counted (USD)</label>
            <input
              id="counted"
              inputMode="decimal"
              placeholder="0.00"
              value={counted}
              onChange={(e) => setCounted(e.target.value.replace(/[^0-9.]/g, ""))}
              className="h-11 w-40 rounded-lg border border-gray-300 bg-white px-3 text-right text-sm tabular-nums text-gray-800 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          </div>
          {variance !== null && (
            <Row
              label="Difference (counted − expected)"
              value={variance > 0 ? `+${formatUsd(variance)}` : formatUsd(variance)}
              strong
              tone={variance === 0 ? "text-success-600" : variance < 0 ? "text-error-600" : "text-warning-600"}
            />
          )}

          <Heading>Sales</Heading>
          <Row label={`Gaming sessions (${data.gamingCount})`} value={money(data.gamingTotal)} />
          <Row label={`Items & orders (${data.itemsCount})`} value={money(data.itemsTotal)} />
          <Row label={`Total paid (${data.transactionCount})`} value={money(data.salesTotal)} strong />
          <Row label="− Paid from wallets" value={money(data.walletPaid)} />
          <Row label="− Paid online (card link / Whish)" value={money(data.paidOnline)} />
          <Row label="= Cash sales" value={money(data.cashSales)} strong />

          {data.tendersByCurrency.length > 0 && (
            <>
              <Heading>Tendered by currency</Heading>
              {data.tendersByCurrency.map((c) => (
                <Row key={c.currencyCode} label={`${c.currencyCode} (${c.count})`}
                  value={`${c.amountInCurrency.toLocaleString("en-US")} ${c.currencyCode} = ${formatUsd(c.amountInBase)}`} />
              ))}
            </>
          )}

          <Heading>By cashier</Heading>
          {data.byCashier.length === 0 && <p className="py-2 text-sm text-gray-400">No paid sales this day.</p>}
          {data.byCashier.map((c) => (
            <Row key={c.cashier} label={`${c.cashier} (${c.count})`} value={`${formatUsd(c.sales)} · cash ${formatUsd(c.cash)}`} />
          ))}

          {(data.voidsApproved > 0 || data.refundsApproved > 0) && (
            <>
              <Heading>Voids & refunds (approved)</Heading>
              <Row label={`Voids (${data.voidsApproved})`} value={money(data.voidsApprovedAmount)} />
              <Row label={`Refunds (${data.refundsApproved})`} value={money(data.refundsApprovedAmount)} />
            </>
          )}

          {loading && <p className="mt-3 text-center text-xs text-gray-400 print:hidden">Updating…</p>}
        </div>
      )}
    </>
  );
}
