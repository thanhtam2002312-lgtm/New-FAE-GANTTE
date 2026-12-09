import React, { useMemo, useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Copy,
  Check,
  Download,
  RotateCcw,
  ClipboardList,
  AlertTriangle,
  Clock,
  FileText,
  FileCode2,
} from "lucide-react";
import { Customer, Task } from "../types";
import { cn } from "../utils/cn";
import { GlassSelect } from "./GlassSelect";

interface WeeklyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  customers: Customer[];
}

type RangeType = "thisWeek" | "last7Days" | "thisMonth" | "all";
type FormatType = "text" | "markdown";

function parseLocalDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const match = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (match) {
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    d.setHours(0, 0, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }
  const fallback = new Date(trimmed);
  if (isNaN(fallback.getTime())) return null;
  fallback.setHours(0, 0, 0, 0);
  return fallback;
}

function formatDateYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseLtrValue(raw?: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[,$\s¥￥]/g, "").toUpperCase();
  if (!cleaned) return 0;
  const mMatch = cleaned.match(/^(-?\d+(?:\.\d+)?)M$/);
  if (mMatch) return parseFloat(mMatch[1]) * 1_000_000;
  const kMatch = cleaned.match(/^(-?\d+(?:\.\d+)?)K$/);
  if (kMatch) return parseFloat(kMatch[1]) * 1_000;
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

function formatLtrTotal(total: number): string {
  if (total <= 0) return "";
  if (total >= 1_000_000) return `$${(total / 1_000_000).toFixed(2)}M`;
  if (total >= 1_000) return `$${(total / 1_000).toFixed(1)}K`;
  return `$${Math.round(total).toLocaleString()}`;
}

function getDateWindow(range: RangeType): { start: Date | null; end: Date | null; label: string } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (range === "thisWeek") {
    const day = today.getDay() || 7; // Mon=1 .. Sun=7
    const start = new Date(today);
    start.setDate(today.getDate() - (day - 1));
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return {
      start,
      end,
      label: `本周 (${formatDateYMD(start)} ~ ${formatDateYMD(end)})`,
    };
  }

  if (range === "last7Days") {
    const start = new Date(today);
    start.setDate(today.getDate() - 6);
    const end = new Date(today);
    end.setHours(23, 59, 59, 999);
    return {
      start,
      end,
      label: `近 7 天 (${formatDateYMD(start)} ~ ${formatDateYMD(today)})`,
    };
  }

  if (range === "thisMonth") {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    end.setHours(23, 59, 59, 999);
    return {
      start,
      end,
      label: `本月 (${today.getFullYear()}年${today.getMonth() + 1}月)`,
    };
  }

  return {
    start: null,
    end: null,
    label: `全部活跃项目 (截至 ${formatDateYMD(today)})`,
  };
}

function getTaskUrgencyInfo(task: Task, today: Date): { level: "overdue" | "dueSoon" | "none"; days: number } {
  if (task.status === "done" || !task.endDate) return { level: "none", days: 0 };
  const end = parseLocalDate(task.endDate);
  if (!end) return { level: "none", days: 0 };
  const diffDays = Math.round((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { level: "overdue", days: Math.abs(diffDays) };
  if (diffDays <= 7) return { level: "dueSoon", days: diffDays };
  return { level: "none", days: diffDays };
}

export function WeeklyReportModal({ isOpen, onClose, customers }: WeeklyReportModalProps) {
  const [range, setRange] = useState<RangeType>("thisWeek");
  const [format, setFormat] = useState<FormatType>("text");
  const [selectedSales, setSelectedSales] = useState<string>("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [customContent, setCustomContent] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Sales options
  const salesOptions = useMemo(() => {
    const set = new Set<string>();
    (customers || []).forEach((c) => {
      const s = (c.salesEn || c.salesCn || "Unassigned").trim();
      if (s) set.add(s);
    });
    return Array.from(set).sort();
  }, [customers]);

  // Customer options filtered by selectedSales
  const customerOptions = useMemo(() => {
    return (customers || [])
      .filter((c) => {
        if (!selectedSales) return true;
        return (c.salesEn || c.salesCn || "Unassigned").trim() === selectedSales;
      })
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0))
      .map((c) => ({
        value: c.id,
        label: `${c.pinned ? "★ " : ""}${c.nameZh || c.nameEn}${c.customerCode ? ` (${c.customerCode})` : ""}`,
      }));
  }, [customers, selectedSales]);

  // Clear selectedCustomerId if no longer in filtered list
  useEffect(() => {
    if (selectedCustomerId && !customerOptions.some((o) => o.value === selectedCustomerId)) {
      setSelectedCustomerId("");
    }
  }, [customerOptions, selectedCustomerId]);

  // Reset manual edits when filters or format change
  useEffect(() => {
    setCustomContent(null);
  }, [range, format, selectedSales, selectedCustomerId, isOpen]);

  // Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const reportData = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const windowInfo = getDateWindow(range);

    const scopedCustomers = (customers || [])
      .filter((c) => {
        if (selectedSales) {
          const s = (c.salesEn || c.salesCn || "Unassigned").trim();
          if (s !== selectedSales) return false;
        }
        if (selectedCustomerId && c.id !== selectedCustomerId) return false;
        return true;
      })
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

    let totalProjects = 0;
    let totalPNs = 0;
    let totalLtr = 0;
    let riskCount = 0;
    let overdueCount = 0;
    let dueSoonCount = 0;
    const statusMap: Record<string, number> = {};

    interface TaskEntry {
      customerName: string;
      projectName: string;
      pnName: string;
      productLine?: string;
      task: Task;
      urgency: { level: "overdue" | "dueSoon" | "none"; days: number };
    }

    const alertTasks: TaskEntry[] = [];
    const channelNoItems: { customerName: string; projectName: string; pnName: string; productLine?: string }[] = [];
    const doneTasks: TaskEntry[] = [];
    const activeTasks: TaskEntry[] = [];
    const upcomingMPs: { customerName: string; projectName: string; mpSchedule: string; diffDays: number }[] = [];

    const isTaskInWindow = (t: Task) => {
      if (!windowInfo.start || !windowInfo.end) return true;
      const tStart = parseLocalDate(t.startDate);
      const tEnd = parseLocalDate(t.endDate);
      if (tStart && tEnd) {
        if (tStart <= windowInfo.end && tEnd >= windowInfo.start) return true;
      }
      if (t.updatedAt) {
        const upd = new Date(t.updatedAt);
        if (upd >= windowInfo.start && upd <= windowInfo.end) return true;
      }
      return false;
    };

    scopedCustomers.forEach((c) => {
      const customerName = c.nameZh || c.nameEn || "未命名客户";
      const sortedProjects = [...(c.projects || [])].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

      sortedProjects.forEach((p) => {
        totalProjects++;
        if (p.mpSchedule) {
          const mpDate = parseLocalDate(p.mpSchedule);
          if (mpDate) {
            const diffDays = Math.round((mpDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
            if (range === "all" ? diffDays >= -7 : diffDays >= -7 && diffDays <= 60) {
              upcomingMPs.push({
                customerName,
                projectName: p.name,
                mpSchedule: p.mpSchedule,
                diffDays,
              });
            }
          }
        }

        let projectPnLtrSum = 0;
        (p.pns || []).forEach((pn) => {
          totalPNs++;
          const st = (pn.status || "NBO").trim().toUpperCase();
          statusMap[st] = (statusMap[st] || 0) + 1;

          const pnLtr = parseLtrValue(pn.socketTotalLtrAmt);
          projectPnLtrSum += pnLtr;

          if (pn.channelOk === "No") {
            channelNoItems.push({
              customerName,
              projectName: p.name,
              pnName: pn.name,
              productLine: pn.productLine,
            });
          }

          (pn.tasks || []).forEach((t) => {
            const urgency = getTaskUrgencyInfo(t, today);
            const inWindow = isTaskInWindow(t);
            const isRisk = t.status === "risk";
            const hasBlocker = Boolean(t.blocker && t.blocker.trim());

            if (isRisk) riskCount++;
            if (urgency.level === "overdue") overdueCount++;
            if (urgency.level === "dueSoon") dueSoonCount++;

            const entry: TaskEntry = {
              customerName,
              projectName: p.name,
              pnName: pn.name,
              productLine: pn.productLine,
              task: t,
              urgency,
            };

            if (isRisk || urgency.level === "overdue" || urgency.level === "dueSoon" || (hasBlocker && t.status !== "done")) {
              alertTasks.push(entry);
            }

            if (t.status === "done") {
              if (inWindow) doneTasks.push(entry);
            } else {
              if (inWindow || urgency.level !== "none" || isRisk) {
                activeTasks.push(entry);
              }
            }
          });
        });

        totalLtr += projectPnLtrSum > 0 ? projectPnLtrSum : parseLtrValue(p.ltrAmt);
      });
    });

    upcomingMPs.sort((a, b) => a.diffDays - b.diffDays);

    // Build formatted report
    const isMd = format === "markdown";
    const lines: string[] = [];

    const scopeLabelParts: string[] = [];
    if (selectedSales) scopeLabelParts.push(`Sales: ${selectedSales}`);
    if (selectedCustomerId) {
      const cust = scopedCustomers[0];
      if (cust) scopeLabelParts.push(`客户: ${cust.nameZh || cust.nameEn}`);
    }
    const scopeSuffix = scopeLabelParts.length > 0 ? ` · ${scopeLabelParts.join(" / ")}` : "";

    const statusOrder = ["DWIN", "DFIN", "DIN", "NBO", "Leads", "DLOST"];
    const statusSummary = statusOrder
      .filter((k) => statusMap[k] > 0)
      .map((k) => `${k} ${statusMap[k]}`)
      .join(" / ");
    const ltrText = formatLtrTotal(totalLtr);

    if (isMd) {
      lines.push(`# FAE 项目周报与进展摘要`);
      lines.push(`> **统计范围**：${windowInfo.label}${scopeSuffix}  `);
      lines.push(`> **生成日期**：${formatDateYMD(today)}`);
      lines.push("");
      lines.push(`## 一、总体概况`);
      lines.push(
        `- **覆盖规模**：${scopedCustomers.length} 位客户 / ${totalProjects} 个项目 / ${totalPNs} 颗料号 (PN)${ltrText ? ` / 估算 LTR ${ltrText}` : ""}`
      );
      if (statusSummary) {
        lines.push(`- **阶段分布**：${statusSummary}`);
      }
      lines.push(
        `- **风险与预警**：风险任务 **${riskCount}** 项 · 已逾期 **${overdueCount}** 项 · 7天内临期 **${dueSoonCount}** 项${channelNoItems.length > 0 ? ` · 渠道异常 **${channelNoItems.length}** 项` : ""}`
      );
    } else {
      lines.push(`【FAE 项目周报与进展摘要】`);
      lines.push(`统计范围：${windowInfo.label}${scopeSuffix}`);
      lines.push(`生成日期：${formatDateYMD(today)}`);
      lines.push("");
      lines.push(`一、总体概况`);
      lines.push(
        `• 覆盖规模：${scopedCustomers.length} 位客户 / ${totalProjects} 个项目 / ${totalPNs} 颗料号${ltrText ? ` / 估算 LTR ${ltrText}` : ""}`
      );
      if (statusSummary) {
        lines.push(`• 阶段分布：${statusSummary}`);
      }
      lines.push(
        `• 风险与预警：风险任务 ${riskCount} 项，已逾期 ${overdueCount} 项，7天内临期 ${dueSoonCount} 项${channelNoItems.length > 0 ? `，渠道异常 ${channelNoItems.length} 项` : ""}`
      );
    }

    // Section 2: Risks / Overdue / Channel Warnings
    if (alertTasks.length > 0 || channelNoItems.length > 0) {
      lines.push("");
      lines.push(isMd ? `## 二、重点风险、逾期与渠道预警` : `二、重点风险、逾期与渠道预警`);
      alertTasks.forEach((item) => {
        const tags: string[] = [];
        if (item.task.status === "risk") tags.push("风险");
        if (item.urgency.level === "overdue") tags.push(`已逾期${item.urgency.days}天`);
        else if (item.urgency.level === "dueSoon") {
          tags.push(item.urgency.days === 0 ? "今日到期" : `${item.urgency.days}天后到期`);
        }
        const tagStr = tags.length > 0 ? `[${tags.join("·")}] ` : "";
        const blockerStr = item.task.blocker?.trim() ? ` | 阻塞：${item.task.blocker.trim()}` : "";
        const ownerStr = item.task.owner ? ` · ${item.task.owner}` : "";
        const lineText = `${tagStr}${item.customerName} / ${item.projectName} / ${item.pnName} — ${item.task.name}（截止 ${item.task.endDate}${ownerStr}）${blockerStr}`;
        lines.push(isMd ? `- ${lineText}` : `• ${lineText}`);
      });
      channelNoItems.forEach((ch) => {
        const lineText = `[渠道异常] ${ch.customerName} / ${ch.projectName} / ${ch.productLine ? `[${ch.productLine}] ` : ""}${ch.pnName} — 渠道不在 (Channel: No)`;
        lines.push(isMd ? `- ${lineText}` : `• ${lineText}`);
      });
    }

    // Section 3: Completed Tasks
    lines.push("");
    lines.push(isMd ? `## 三、已完成事项 (${doneTasks.length})` : `三、已完成事项 (${doneTasks.length})`);
    if (doneTasks.length === 0) {
      lines.push(isMd ? `- 本周期暂无已标记完成的任务` : `• 本周期暂无已标记完成的任务`);
    } else {
      doneTasks.forEach((item) => {
        const ownerStr = item.task.owner ? ` · ${item.task.owner}` : "";
        const lineText = `${item.customerName} / ${item.projectName} / ${item.pnName} — ${item.task.name}（${item.task.startDate} ~ ${item.task.endDate}${ownerStr}）`;
        lines.push(isMd ? `- ${lineText}` : `• ${lineText}`);
      });
    }

    // Section 4: Ongoing / Upcoming Plans & MP Milestones
    lines.push("");
    lines.push(isMd ? `## 四、进行中与后续计划 (${activeTasks.length})` : `四、进行中与后续计划 (${activeTasks.length})`);
    if (activeTasks.length === 0) {
      lines.push(isMd ? `- 当前周期暂无进行中任务` : `• 当前周期暂无进行中任务`);
    } else {
      activeTasks.forEach((item) => {
        const statusText = item.task.status === "waiting" ? "等待客户" : item.task.status === "risk" ? "风险跟进" : "进行中";
        const ownerStr = item.task.owner ? ` · ${item.task.owner}` : "";
        const lineText = `[${statusText}] ${item.customerName} / ${item.projectName} / ${item.pnName} — ${item.task.name}（${item.task.startDate} ~ ${item.task.endDate}${ownerStr}）`;
        lines.push(isMd ? `- ${lineText}` : `• ${lineText}`);
      });
    }

    if (upcomingMPs.length > 0) {
      lines.push("");
      lines.push(isMd ? `### 近期量产节点 (MP Schedule)` : `【近期量产节点 (MP Schedule)】`);
      upcomingMPs.forEach((mp) => {
        const hint = mp.diffDays < 0 ? `已过${Math.abs(mp.diffDays)}天` : mp.diffDays === 0 ? "今日MP" : `${mp.diffDays}天后`;
        const lineText = `${mp.customerName} / ${mp.projectName} — MP: ${mp.mpSchedule}（${hint}）`;
        lines.push(isMd ? `- ${lineText}` : `• ${lineText}`);
      });
    }

    // Section 5: Per-Customer Project & PN Progress Details
    lines.push("");
    lines.push(isMd ? `## 五、重点客户与料号进展明细` : `五、重点客户与料号进展明细`);
    if (scopedCustomers.length === 0) {
      lines.push(isMd ? `- 当前筛选条件下暂无客户数据` : `• 当前筛选条件下暂无客户数据`);
    } else {
      scopedCustomers.forEach((c, cIdx) => {
        const custTitle = `${c.pinned ? "★ " : ""}${c.nameZh || c.nameEn}${c.salesEn || c.salesCn ? ` (Sales: ${c.salesEn || c.salesCn})` : ""}`;
        if (isMd) {
          lines.push(`### ${cIdx + 1}. ${custTitle}`);
        } else {
          lines.push(`${cIdx + 1}. ${custTitle}`);
        }

        const sortedProjects = [...(c.projects || [])].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
        if (sortedProjects.length === 0) {
          lines.push(isMd ? `- 暂无关联项目` : `   - 暂无关联项目`);
        } else {
          sortedProjects.forEach((p) => {
            const projMeta = [
              p.mpSchedule ? `MP: ${p.mpSchedule}` : "",
              p.ltrAmt ? `LTR: ${p.ltrAmt}` : "",
              p.ownerName ? `客户负责人: ${p.ownerName}` : "",
            ]
              .filter(Boolean)
              .join(" | ");
            const projTitle = `${p.pinned ? "★ " : ""}${p.name}${projMeta ? `（${projMeta}）` : ""}`;
            lines.push(isMd ? `- **${projTitle}**` : `   ▪ ${projTitle}`);

            (p.pns || []).forEach((pn) => {
              const pnPrefix = `[${pn.productLine || "PL"}] ${pn.name} · ${pn.status || "NBO"}${pn.socketTotalLtrAmt ? ` · LTR ${pn.socketTotalLtrAmt}` : ""}${pn.channelOk === "No" ? " · 渠道:No" : ""}`;
              const updateNote = (pn.updated || pn.remark || "").replace(/\s+/g, " ").trim();
              const detailStr = updateNote ? ` — ${updateNote}` : "";
              lines.push(isMd ? `  - ${pnPrefix}${detailStr}` : `      · ${pnPrefix}${detailStr}`);
            });
          });
        }
      });
    }

    return {
      text: lines.join("\n"),
      stats: {
        customers: scopedCustomers.length,
        projects: totalProjects,
        pns: totalPNs,
        riskCount,
        overdueCount,
        dueSoonCount,
      },
    };
  }, [customers, range, format, selectedSales, selectedCustomerId]);

  const activeText = customContent !== null ? customContent : reportData.text;
  const isEdited = customContent !== null && customContent !== reportData.text;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback
    }
  };

  const handleDownload = () => {
    const ext = format === "markdown" ? "md" : "txt";
    const mime = format === "markdown" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8";
    const blob = new Blob([activeText], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `FAE周报_${formatDateYMD(new Date())}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/30 backdrop-blur-[3px]"
          onClick={onClose}
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 16 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="relative w-full max-w-4xl max-h-[88vh] macos-glass-modal rounded-3xl shadow-2xl overflow-hidden flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 bg-white/[0.05] backdrop-blur-md border-b border-white/10 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#007AFF]/20 border border-[#007AFF]/35 flex items-center justify-center text-[#60A5FA] shadow-xs">
                <ClipboardList className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white tracking-tight">FAE 周报与进展摘要</h2>
                <p className="text-xs text-white/65 mt-0.5">自动汇总客户、项目、料号状态与风险逾期，支持二次编辑与一键复制</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-white/15 rounded-full transition-colors cursor-pointer"
              title="关闭 (Esc)"
            >
              <X className="w-5 h-5 text-white/75" />
            </button>
          </div>

          {/* Filter & Format Controls */}
          <div className="px-6 py-3.5 bg-white/[0.03] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
            {/* Time Range Segmented Control */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center p-0.5 bg-white/[0.07] border border-white/15 rounded-xl">
                {(
                  [
                    { value: "thisWeek", label: "本周" },
                    { value: "last7Days", label: "近7天" },
                    { value: "thisMonth", label: "本月" },
                    { value: "all", label: "全部活跃" },
                  ] as { value: RangeType; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRange(opt.value)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                      range === opt.value
                        ? "bg-white/25 text-white shadow-xs border border-white/25"
                        : "text-white/65 hover:text-white"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <GlassSelect
                value={selectedSales}
                onChange={(val) => setSelectedSales(val)}
                options={[
                  { value: "", label: "全部 Sales" },
                  ...salesOptions.map((s) => ({ value: s, label: s })),
                ]}
                size="sm"
                className="min-w-[116px]"
              />

              <GlassSelect
                value={selectedCustomerId}
                onChange={(val) => setSelectedCustomerId(val)}
                options={[
                  { value: "", label: "全部客户" },
                  ...customerOptions,
                ]}
                size="sm"
                className="min-w-[136px] max-w-[200px]"
              />
            </div>

            {/* Format Segmented Control */}
            <div className="flex items-center p-0.5 bg-white/[0.07] border border-white/15 rounded-xl">
              <button
                type="button"
                onClick={() => setFormat("text")}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  format === "text"
                    ? "bg-white/25 text-white shadow-xs border border-white/25"
                    : "text-white/65 hover:text-white"
                )}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>简洁文本</span>
              </button>
              <button
                type="button"
                onClick={() => setFormat("markdown")}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  format === "markdown"
                    ? "bg-white/25 text-white shadow-xs border border-white/25"
                    : "text-white/65 hover:text-white"
                )}
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>Markdown</span>
              </button>
            </div>
          </div>

          {/* Live Summary Strip */}
          <div className="px-6 py-2.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px] bg-black/10 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-lg bg-white/[0.08] border border-white/10 text-white/85 font-semibold">
                客户 {reportData.stats.customers}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-white/[0.08] border border-white/10 text-white/85 font-semibold">
                项目 {reportData.stats.projects}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-white/[0.08] border border-white/10 text-white/85 font-semibold">
                料号 {reportData.stats.pns}
              </span>
              {reportData.stats.riskCount > 0 && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-500/20 border border-red-400/30 text-red-200 font-semibold">
                  <AlertTriangle className="w-3 h-3" />
                  风险 {reportData.stats.riskCount}
                </span>
              )}
              {reportData.stats.overdueCount > 0 && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/20 border border-rose-400/30 text-rose-200 font-semibold">
                  <Clock className="w-3 h-3" />
                  已逾期 {reportData.stats.overdueCount}
                </span>
              )}
              {reportData.stats.dueSoonCount > 0 && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/30 text-amber-200 font-semibold">
                  <Clock className="w-3 h-3" />
                  临期 {reportData.stats.dueSoonCount}
                </span>
              )}
            </div>
            {isEdited && (
              <span className="text-[11px] text-sky-300 font-medium">已手动微调内容</span>
            )}
          </div>

          {/* Editable Preview Body */}
          <div className="flex-1 p-5 overflow-hidden flex flex-col min-h-[300px]">
            <textarea
              value={activeText}
              onChange={(e) => setCustomContent(e.target.value)}
              spellCheck={false}
              className={cn(
                "w-full flex-1 bg-black/25 border border-white/15 focus:border-[#007AFF]/60 rounded-2xl p-4 text-[13px] leading-relaxed text-white/95 outline-none resize-none no-scrollbar select-text transition-colors",
                format === "markdown" ? "font-mono" : "font-sans"
              )}
              placeholder="周报内容..."
            />
          </div>

          {/* Footer Actions */}
          <div className="px-6 py-4 bg-white/[0.04] border-t border-white/10 flex items-center justify-between gap-3 shrink-0">
            <span className="text-xs text-white/55 tabular-nums">
              共 {activeText.length} 字 · {activeText.split("\n").length} 行
            </span>
            <div className="flex items-center gap-2.5">
              {isEdited && (
                <button
                  type="button"
                  onClick={() => setCustomContent(null)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-xs font-semibold text-white/85 transition-all cursor-pointer active:scale-95"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>重新生成</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDownload}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.09] hover:bg-white/[0.18] border border-white/20 text-xs font-semibold text-white transition-all cursor-pointer active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                <span>导出 .{format === "markdown" ? "md" : "txt"}</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className={cn(
                  "flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 shadow-md",
                  copied
                    ? "bg-[#34C759] text-white"
                    : "bg-[#007AFF] hover:bg-[#0A84FF] text-white"
                )}
              >
                {copied ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "已复制到剪贴板" : "一键复制周报"}</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
