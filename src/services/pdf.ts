import { ScheduleRow } from '../engine/loan';

type PdfInput = {
  title: string;
  subtitle: string;
  metrics: Array<[string, string]>;
  schedule: ScheduleRow[];
};

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] ?? character));
const dollars = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(cents / 100);

export function buildPdfHtml({ title, subtitle, metrics, schedule }: PdfInput): string {
  const metricCards = metrics.map(([label, value]) => `<div class="metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('');
  const rows = schedule.map(row => `<tr data-schedule-row><td>${row.month}</td><td>${escapeHtml(row.date)}</td><td>${dollars(row.paymentCents)}</td><td>${dollars(row.principalCents)}</td><td>${dollars(row.interestCents)}</td><td>${dollars(row.balanceCents)}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page{margin:32px 28px}*{box-sizing:border-box}body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#29231d;margin:0;font-size:11px}header{border-bottom:3px solid #9a5038;padding-bottom:18px;margin-bottom:20px}h1{font-size:27px;margin:0 0 5px}h2{font-size:14px;color:#746d63;margin:0}.metrics{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 24px}.metric{width:31%;padding:12px;background:#f5f0e7;border-radius:8px}.metric span{display:block;color:#746d63;font-size:9px;text-transform:uppercase;letter-spacing:.5px}.metric strong{display:block;font-size:15px;margin-top:4px}h3{font-size:16px;margin:18px 0 8px}table{width:100%;border-collapse:collapse;page-break-inside:auto}thead{display:table-header-group}tr{page-break-inside:avoid}th{background:#9a5038;color:white;text-align:right;padding:7px 5px}th:first-child,th:nth-child(2),td:first-child,td:nth-child(2){text-align:left}td{text-align:right;padding:6px 5px;border-bottom:1px solid #e4dbcf}footer{margin-top:18px;color:#746d63;border-top:1px solid #dcd1c4;padding-top:10px}
  </style></head><body><header><h1>${escapeHtml(title)}</h1><h2>${escapeHtml(subtitle)}</h2></header><section class="metrics">${metricCards}</section><h3>Complete monthly amortization schedule</h3><table><thead><tr><th>#</th><th>Date</th><th>Payment</th><th>Principal</th><th>Interest</th><th>Balance</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No financed balance.</td></tr>'}</tbody></table><footer>Created locally by Loanwell. Estimates only; lender calculations may differ.</footer></body></html>`;
}
