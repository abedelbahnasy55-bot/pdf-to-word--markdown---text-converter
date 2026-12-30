import React from 'react';
import {
  CheckCircle2,
  XCircle,
  ShieldCheck,
  BookOpen,
} from 'lucide-react';
import { StrictQAReport, QAGateItem, QuoteAuditFinding } from '../utils/strictQAGatesEngine';
import { Badge } from './ui';

interface StrictQAGatesCardProps {
  report: StrictQAReport;
}

export const StrictQAGatesCard: React.FC<StrictQAGatesCardProps> = ({ report }) => {
  if (!report) return null;

  return (
    <div className="bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1B4D3E]/80 dark:border-[#56A88B]/20">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#1B4D3E] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-[#171614] dark:text-[#56A88B]">
                بوابات الجودة الصارمة ومطابقة الاقتباسات
              </h4>
              <Badge variant={report.overallPassed ? 'success' : 'warning'} size="sm">
                {report.overallPassed ? 'معتمد رسمياً' : 'يحتاج مراجعة'}
              </Badge>
            </div>
            <p className="text-xs text-[#1B4D3E] dark:text-[#56A88B]/90 leading-relaxed mt-0.5">
              {report.verdictArabic}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 tabular-nums">
          <div className="text-right">
            <p className="text-[10px] text-[#7C7569] dark:text-[#968F83] font-bold">درجة الجودة</p>
            <p className="text-lg font-extrabold text-[#1B4D3E] dark:text-[#56A88B]">
              {report.qualityScore}%
            </p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-[#1B4D3E] text-white flex items-center justify-center font-extrabold text-xs">
            {report.passedGatesCount}/{report.totalGates}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {report.gates.map((gate: QAGateItem) => (
          <div
            key={gate.id}
            className={`p-3.5 rounded-lg border transition-colors ${
              gate.passed
                ? 'bg-white dark:bg-[#141720] border-[#1B4D3E]/25 dark:border-[#2A2825] text-[#2E2B27] dark:text-[#E5E0D8]'
                : 'bg-[#F7F1E3] dark:bg-[#2A2315] border-[#DFC99B] dark:border-[#5C4A22] text-[#4D340F] dark:text-[#E8C98A]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                {gate.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B] shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-[#7A541C] dark:text-[#E8C98A] shrink-0" />
                )}
                <span className="text-xs font-bold">{gate.name}</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  gate.passed
                    ? 'bg-[#1B4D3E]/8 dark:bg-[#56A88B]/15 text-[#1B4D3E] dark:text-[#56A88B]'
                    : 'bg-[#F7F1E3] dark:bg-[#2A2315] text-[#7A541C] dark:text-[#E8C98A]'
                }`}
              >
                {gate.passed ? 'ناجح' : 'مراجعة'}
              </span>
            </div>
            <p className="text-[11px] text-[#5E584F] dark:text-[#968F83] mt-1.5 leading-relaxed">
              {gate.descriptionArabic}
            </p>
            <div className="mt-2 pt-2 border-t border-[#EFECE5] dark:border-[#2A2825] flex items-center justify-between text-[10px] font-medium text-[#7C7569] dark:text-[#968F83] tabular-nums">
              <span>
                القياس:{' '}
                <strong className="text-[#2E2B27] dark:text-[#E5E0D8] font-mono">
                  {gate.measuredValue}
                </strong>
              </span>
              <span>{gate.thresholdText}</span>
            </div>
          </div>
        ))}
      </div>

      {report.findings.length > 0 && (
        <div className="bg-white dark:bg-[#141720] border border-[#1B4D3E]/25 dark:border-[#2A2825] rounded-lg p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
              <h5 className="text-xs font-bold text-[#171614] dark:text-[#F2EFE9]">
                ملاحظات تدقيق الاقتباسات والأحاديث والرموز
              </h5>
            </div>
            <span className="text-[10px] font-bold text-[#7C7569] dark:text-[#968F83] tabular-nums">
              {report.findings.length} مواضع
            </span>
          </div>

          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {report.findings.map((f: QuoteAuditFinding, idx: number) => (
              <div
                key={idx}
                className={`p-2 rounded-lg border text-xs flex flex-col gap-1 ${
                  f.isRepaired
                    ? 'bg-[#1B4D3E]/10 dark:bg-[#56A88B]/10 border-[#1B4D3E]/25 dark:border-[#56A88B]/25'
                    : 'bg-[#FAF8F4] dark:bg-[#191E2A] border-[#E5E0D8] dark:border-[#252B3B]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-[#E5E0D8] dark:bg-[#2A2825] text-[#2E2B27] dark:text-[#E5E0D8] text-[10px]">
                    {f.code}
                  </span>
                  <span className="text-[#1B4D3E] dark:text-[#56A88B] font-bold text-[10px]">
                    {f.isRepaired ? 'تم الإصلاح تلقائياً' : 'تنبيه تدقيق'}
                  </span>
                </div>
                <p className="text-[#2E2B27] dark:text-[#E5E0D8] font-medium text-[11px]">
                  {f.messageArabic}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {report.repairedCount > 0 && (
        <div className="flex items-center justify-between text-xs font-bold text-[#1B4D3E] dark:text-[#56A88B] bg-[#1B4D3E]/10 dark:bg-[#56A88B]/15 px-3 py-2 rounded-lg border border-[#1B4D3E]/25 dark:border-[#56A88B]/30 tabular-nums">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1B4D3E] dark:text-[#56A88B]" />
            <span>تم إجراء {report.repairedCount} تحسيناً تلقائياً وفق معايير المحرك الهيكلي</span>
          </div>
          <span className="text-[11px] font-mono text-[#1B4D3E] dark:text-[#56A88B]">
            {report.metrics.totalLines} سطر · {report.metrics.headingsCount} عنوان
          </span>
        </div>
      )}
    </div>
  );
};
