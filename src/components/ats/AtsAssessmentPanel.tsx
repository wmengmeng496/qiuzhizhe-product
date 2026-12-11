import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  XCircle,
} from "lucide-react";
import type { AtsAssessmentResult } from "@/lib/backend-service";

const DIMENSION_ORDER = [
  "keywordMatch",
  "experienceRelevance",
  "skillsMatch",
  "educationCredentials",
  "atsReadability",
] as const;

const REQUIREMENT_STATUS = {
  met: {
    label: "已满足",
    className: "text-emerald-700 bg-emerald-50",
    icon: CheckCircle2,
  },
  partial: {
    label: "部分满足",
    className: "text-amber-700 bg-amber-50",
    icon: AlertTriangle,
  },
  missing: {
    label: "未满足",
    className: "text-rose-700 bg-rose-50",
    icon: XCircle,
  },
  unclear: {
    label: "待确认",
    className: "text-slate-600 bg-slate-100",
    icon: AlertTriangle,
  },
};

function scoreTone(score: number) {
  if (score >= 80)
    return {
      text: "竞争力较强",
      color: "text-emerald-700",
      bar: "bg-emerald-600",
    };
  if (score >= 65)
    return {
      text: "具备基础匹配",
      color: "text-amber-700",
      bar: "bg-amber-500",
    };
  return { text: "存在明显缺口", color: "text-rose-700", bar: "bg-rose-600" };
}

export default function AtsAssessmentPanel({
  assessment,
  compact = false,
}: {
  assessment: AtsAssessmentResult;
  compact?: boolean;
}) {
  const tone = scoreTone(assessment.overallScore);
  return (
    <section
      className={
        compact
          ? "border-t border-slate-200 pt-4"
          : "border-y border-slate-200 py-5"
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2 text-sm font-black text-slate-900">
            <ClipboardCheck className="h-4 w-4" />
            ATS 评分报告
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {assessment.summary || "已完成基于当前简历和 JD 的匹配评估。"}
          </p>
        </div>
        <div className="min-w-[120px] text-right">
          <div className={`text-4xl font-black ${tone.color}`}>
            {assessment.overallScore}
          </div>
          <div className={`mt-1 text-xs font-black ${tone.color}`}>
            {tone.text}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">满分 100</div>
        </div>
      </div>

      <div className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {DIMENSION_ORDER.map((key) => {
          const dimension = assessment.dimensions[key];
          const dimensionTone = scoreTone(dimension.score);
          return (
            <div key={key}>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-black text-slate-700">
                  {dimension.label}{" "}
                  <span className="font-medium text-slate-400">
                    {dimension.weight}%
                  </span>
                </span>
                <span className={`font-black ${dimensionTone.color}`}>
                  {dimension.score}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full ${dimensionTone.bar}`}
                  style={{ width: `${dimension.score}%` }}
                />
              </div>
              {dimension.rationale && (
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  {dimension.rationale}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <div>
          <div className="text-xs font-black text-slate-900">已命中关键词</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {assessment.matchedKeywords.length ? (
              assessment.matchedKeywords.map((keyword) => (
                <span
                  key={keyword}
                  className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700"
                >
                  {keyword}
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-400">未识别到明确命中项</span>
            )}
          </div>
        </div>
        <div>
          <div className="text-xs font-black text-slate-900">
            缺失或证据不足
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {assessment.missingKeywords.length ? (
              assessment.missingKeywords.map((keyword) => (
                <span
                  key={keyword}
                  className="rounded-md bg-rose-50 px-2 py-1 text-xs font-bold text-rose-700"
                >
                  {keyword}
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-400">
                未识别到明显关键词缺口
              </span>
            )}
          </div>
        </div>
      </div>

      {assessment.hardRequirements.length > 0 && (
        <div className="mt-6">
          <div className="text-xs font-black text-slate-900">硬性条件核验</div>
          <div className="mt-2 divide-y divide-slate-100 border-y border-slate-100">
            {assessment.hardRequirements.map((item, index) => {
              const status = REQUIREMENT_STATUS[item.status];
              const StatusIcon = status.icon;
              return (
                <div
                  key={`${item.requirement}-${index}`}
                  className="flex flex-wrap items-start gap-3 py-3 text-xs"
                >
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-black ${status.className}`}
                  >
                    <StatusIcon className="h-3.5 w-3.5" />
                    {status.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-slate-700">
                      {item.requirement}
                    </div>
                    {item.evidence && (
                      <div className="mt-1 leading-5 text-slate-500">
                        {item.evidence}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <div>
          <div className="text-xs font-black text-slate-900">优先修改建议</div>
          <ol className="mt-2 space-y-2">
            {assessment.suggestions.length ? (
              assessment.suggestions.map((suggestion, index) => (
                <li
                  key={suggestion}
                  className="flex gap-2 text-sm leading-6 text-slate-600"
                >
                  <span className="font-black text-indigo-600">
                    {index + 1}.
                  </span>
                  <span>{suggestion}</span>
                </li>
              ))
            ) : (
              <li className="text-xs text-slate-400">暂无建议</li>
            )}
          </ol>
        </div>
        <div>
          <div className="text-xs font-black text-slate-900">
            格式与可读性风险
          </div>
          <div className="mt-2 space-y-2">
            {assessment.formattingRisks.length ? (
              assessment.formattingRisks.map((risk) => (
                <div
                  key={risk}
                  className="flex gap-2 text-sm leading-6 text-slate-600"
                >
                  <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-amber-500" />
                  <span>{risk}</span>
                </div>
              ))
            ) : (
              <div className="text-xs text-slate-400">
                未从提取文本中识别到明显风险
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="mt-5 border-t border-slate-100 pt-3 text-[11px] leading-5 text-slate-400">
        {assessment.disclaimer}
      </p>
    </section>
  );
}
