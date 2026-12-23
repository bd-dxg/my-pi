/**
 * footer 各区块的纯渲染函数（不依赖 ExtensionContext 之外的运行时状态）。
 */

import type { ExtensionContext, Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import type { GitStatus } from "./git.ts";
import type { IconGlyphs, IconMode } from "./icons.ts";
import { resolveIconMode } from "./icons.ts";
import { periodLabel } from "./pricing.ts";
import {
	cacheHitColor,
	effortColor,
	fmtTokens,
	formatDuration,
	providerColor,
	sanitizeStatus,
	stressColor,
	truncateBranch,
	type PrioritizedSegment,
} from "./utils.ts";

// ── Context 进度条 ──

function renderBar(theme: Theme, pct: number, barWidth: number, ascii: boolean): string {
	const filled = Math.max(0, Math.min(barWidth, Math.round((pct / 100) * barWidth)));
	const empty = barWidth - filled;
	const color = stressColor(pct);
	const filledCell = ascii ? "#" : "█";
	const emptyCell = ascii ? "-" : "░";
	return (
		theme.fg("dim", "[") +
		theme.fg(color, filledCell.repeat(filled)) +
		theme.fg("dim", emptyCell.repeat(empty)) +
		theme.fg("dim", "]")
	);
}

export function renderContextCompact(theme: Theme, ctx: ExtensionContext, glyphs: IconGlyphs): string {
	const contextUsage = ctx.getContextUsage();
	const contextWindow = contextUsage?.contextWindow ?? ctx.model?.contextWindow ?? 0;
	if (contextWindow <= 0) return "";
	const contextPct = contextUsage?.percent ?? 0;
	return `${theme.fg(stressColor(contextPct), glyphs.context)} ${theme.fg(stressColor(contextPct), `${contextPct.toFixed(1)}%`)}`;
}

export function renderContextBar(
	theme: Theme,
	ctx: ExtensionContext,
	width: number,
	glyphs: IconGlyphs,
	iconMode: IconMode,
): string {
	const contextUsage = ctx.getContextUsage();
	const contextWindow = contextUsage?.contextWindow ?? ctx.model?.contextWindow ?? 0;
	const contextTokens = contextUsage?.tokens ?? 0;
	const contextPct = contextUsage?.percent ?? 0;

	if (contextWindow <= 0) return "";

	const pctText = theme.fg(stressColor(contextPct), `${contextPct.toFixed(1)}%`);
	const ctxText = `${theme.fg("text", fmtTokens(contextTokens))}${theme.fg("dim", "/")}${theme.fg("text", fmtTokens(contextWindow))}`;
	const contextIcon = theme.fg(stressColor(contextPct), glyphs.context);
	const reserved = visibleWidth(contextIcon) + visibleWidth(pctText) + visibleWidth(ctxText) + 5 + 2;
	const barWidth = Math.max(4, Math.min(12, width - reserved));
	return `${contextIcon} ${renderBar(theme, contextPct, barWidth, resolveIconMode(iconMode) === "ascii")} ${pctText} ${theme.fg("dim", "·")} ${ctxText}`;
}

// ── Git 区段 ──

export function renderGitSegment(theme: Theme, git: GitStatus, glyphs: IconGlyphs): string {
	const parts: string[] = [];

	// 分支 / detached HEAD
	if (git.branch) {
		parts.push(theme.fg("mdLink", glyphs.gitBranch));
		parts.push(theme.fg("mdLink", truncateBranch(git.branch, 40)));
	} else if (git.commit?.detached) {
		parts.push(theme.fg("warning", glyphs.gitBranch));
		parts.push(theme.fg("warning", "HEAD"));
		if (git.commit.oid) {
			const shortHash = git.commit.oid.slice(0, 7);
			const tag = git.commit.tag ? ` ${git.commit.tag}` : "";
			parts.push(theme.fg("dim", `${shortHash}${tag}`));
		}
	}

	// 变更计数
	const statusIcons: string[] = [];
	const addStatus = (count: number, glyph: string, color: ThemeColor) => {
		if (count > 0) statusIcons.push(theme.fg(color, `${glyph}${count}`));
	};
	addStatus(git.conflicted, glyphs.gitConflicted, "error");
	addStatus(git.deleted, glyphs.gitDeleted, "error");
	addStatus(git.modified, glyphs.gitModified, "warning");
	addStatus(git.renamed, glyphs.gitRenamed, "warning");
	addStatus(git.staged, glyphs.gitStaged, "success");
	addStatus(git.untracked, glyphs.gitUntracked, "muted");
	addStatus(git.stashed, glyphs.gitStashed, "muted");

	// 与远程的领先/落后
	if (git.ahead > 0 && git.behind > 0) {
		statusIcons.push(theme.fg("warning", `${glyphs.gitDiverged}${git.ahead}/${git.behind}`));
	} else if (git.ahead > 0) {
		statusIcons.push(theme.fg("success", `${glyphs.gitAhead}${git.ahead}`));
	} else if (git.behind > 0) {
		statusIcons.push(theme.fg("warning", `${glyphs.gitBehind}${git.behind}`));
	}

	if (statusIcons.length > 0) {
		parts.push(`${theme.fg("dim", "[")}${statusIcons.join(" ")}${theme.fg("dim", "]")}`);
	}

	return parts.join(" ");
}

// ── 计时器 ──

export interface TimerState {
	workingSince: number | undefined;
	lastDoneIn: number | undefined;
}

export function renderTimerSegment(theme: Theme, state: TimerState, glyphs: IconGlyphs): string {
	if (state.workingSince !== undefined) {
		return `${theme.fg("accent", glyphs.working)} ${theme.fg("dim", "working")} ${theme.fg("accent", formatDuration(Date.now() - state.workingSince))}`;
	}
	if (state.lastDoneIn !== undefined) {
		return `${theme.fg("success", glyphs.done)} ${theme.fg("success", "done")} ${theme.fg("text", formatDuration(state.lastDoneIn))}`;
	}
	return "";
}

// ── Token/成本统计块 ──

export interface StatsTotals {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	cost: number;
	latestCacheHitRate: number | undefined;
}

export function renderStatsBlock(
	theme: Theme,
	totals: StatsTotals,
	glyphs: IconGlyphs,
	/** 仅 DeepSeek 模型传入；其他模型传 undefined，不显示峰谷时段 */
	period: "peak" | "offpeak" | undefined,
): string {
	const stats: string[] = [];
	stats.push(theme.fg("accent", `${glyphs.input} ${fmtTokens(totals.input)}`));
	stats.push(theme.fg("success", `${glyphs.output} ${fmtTokens(totals.output)}`));
	const hasCacheTokens = totals.cacheRead > 0 || totals.cacheWrite > 0;
	if (hasCacheTokens && totals.latestCacheHitRate !== undefined) {
		stats.push(theme.fg(cacheHitColor(totals.latestCacheHitRate), `${glyphs.cacheHit} ${totals.latestCacheHitRate.toFixed(1)}%`));
	}
	const costText = theme.fg("warning", `${glyphs.cost}${totals.cost.toFixed(2)}`);
	if (period === undefined) {
		stats.push(costText);
	} else {
		const periodText = period === "peak" ? theme.fg("warning", periodLabel(period)) : theme.fg("success", periodLabel(period));
		stats.push(`${periodText} ${costText}`);
	}
	return stats.join(` ${theme.fg("dim", "|")} `);
}

// ── 扩展状态段 ──

export function extensionStatusSegments(
	theme: Theme,
	extensionStatuses: ReadonlyMap<string, string>,
	glyphs: IconGlyphs,
): PrioritizedSegment[] {
	const statuses = Array.from(extensionStatuses.entries())
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([, text]) => sanitizeStatus(text))
		.filter((text) => text.length > 0);

	return statuses.map((status, index) => ({
		text: index === 0
			? `${theme.fg("mdLink", glyphs.extensions)} ${theme.fg("muted", status)}`
			: theme.fg("muted", status),
		priority: 0,
	}));
}

// ── 模型区段 ──

export interface ModelMeta {
	provider: string;
	/** 原始 provider 名（未大写），用于颜色映射 */
	providerRaw: string;
	model: string;
	effort: string | undefined;
}

export function renderModelParts(theme: Theme, meta: ModelMeta, glyphs: IconGlyphs): string[] {
	const parts: string[] = [];
	parts.push(`${theme.fg("mdLink", glyphs.model)} ${theme.fg(providerColor(meta.providerRaw), meta.provider)}`);
	parts.push(theme.fg("text", meta.model));
	if (meta.effort && meta.effort !== "off") {
		parts.push(theme.fg(effortColor(meta.effort), `${glyphs.thinking} ${meta.effort}`));
	}
	return parts;
}
