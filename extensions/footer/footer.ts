/**
 * 自定义 Footer — 移植自 pi-open-tui
 *
 * 两行布局：
 *   Line 1: 左(cwd/会话/working 计时器) + 右(context 进度条)
 *   Line 2: 左(model/effort + 扩展状态) + 右(token 统计/成本)
 *   扩展状态不再单独占行，宽度不足时按最低优先级截断。
 *
 * 各区块的渲染在 sections.ts，本文件只负责状态、usage 缓存和装配。
 */

import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { GitStatus } from "./git.ts";
import type { IconMode } from "./icons.ts";
import { resolveGlyphs } from "./icons.ts";
import { adjustCostForModel, isDeepSeekModel, periodOf } from "./pricing.ts";
import {
	extensionStatusSegments,
	renderContextBar,
	renderContextCompact,
	renderGitSegment,
	renderModelParts,
	renderStatsBlock,
	renderTimerSegment,
	type ModelMeta,
	type StatsTotals,
} from "./sections.ts";
import {
	alignRight,
	basenamePath,
	fitSegmentsByPriority,
	formatCwd,
	truncatePath,
	type PrioritizedSegment,
} from "./utils.ts";

// ── 状态类型 ──

export interface FooterState {
	workingSince: number | undefined;
	lastDoneIn: number | undefined;
	git: GitStatus;
}

export type UsageTotals = StatsTotals;
export type { ModelMeta };

// usage 缓存

let usageCache: { key: string; totals: UsageTotals } | undefined;

function entriesKey(ctx: ExtensionContext): string {
	const entries = ctx.sessionManager.getEntries();
	const last = entries.at(-1);
	return `${ctx.sessionManager.getSessionId()}:${ctx.sessionManager.getLeafId() ?? ""}:${entries.length}:${last?.id ?? ""}:${last?.timestamp ?? ""}`;
}

/** 把历史消息的 provider/model(id) 反查到模型目录里的 name；查不到或出错就返回 undefined。 */
function resolveModelName(ctx: ExtensionContext, provider: string, modelId: string): string | undefined {
	try {
		return ctx.modelRegistry.find(provider, modelId)?.name;
	} catch {
		return undefined;
	}
}

function getUsageTotals(ctx: ExtensionContext): UsageTotals {
	const key = entriesKey(ctx);
	if (usageCache && usageCache.key === key) return usageCache.totals;

	const totals: UsageTotals = {
		input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0,
		latestCacheHitRate: undefined,
	};
	for (const entry of ctx.sessionManager.getEntries()) {
		if (entry.type === "message" && entry.message?.role === "assistant") {
			const m = entry.message as AssistantMessage;
			const u = m.usage;
			if (!u) continue;
			totals.input += u.input ?? 0;
			totals.output += u.output ?? 0;
			totals.cacheRead += u.cacheRead ?? 0;
			totals.cacheWrite += u.cacheWrite ?? 0;
			// id 已命中就不反查 name（find 是线性遍历该 provider 的模型数组）
			const deepSeek = isDeepSeekModel(m.model) || isDeepSeekModel(resolveModelName(ctx, m.provider, m.model));
			totals.cost += adjustCostForModel(u.cost?.total ?? 0, m.timestamp, deepSeek);
			const promptTokens = (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
			if (promptTokens > 0) {
				totals.latestCacheHitRate = ((u.cacheRead ?? 0) / promptTokens) * 100;
			}
		}
	}
	usageCache = { key, totals };
	return totals;
}

function invalidateUsageCache(): void {
	usageCache = undefined;
}

function getModelMeta(ctx: ExtensionContext): ModelMeta {
	const providerRaw = ctx.model?.provider ?? "none";
	const provider = ctx.model?.provider
		? ctx.model.provider.charAt(0).toUpperCase() + ctx.model.provider.slice(1)
		: "Unknown";
	const model = ctx.model?.name ?? ctx.model?.id ?? "no-model";
	const reasoning = ctx.model?.reasoning ?? false;
	const effort = reasoning ? ctx.thinkingLevel ?? "off" : undefined;
	return { provider, providerRaw, model, effort };
}

// ── 安装函数 ──

export { invalidateUsageCache, getModelMeta };

export function installFooter(
	ctx: ExtensionContext,
	state: FooterState,
	iconMode: IconMode,
	setRequestRender?: (fn: (() => void) | undefined) => void,
	scheduleGitRefresh?: () => void,
): () => void {
	ctx.ui.setFooter((tui, theme, footerData) => {
		setRequestRender?.(() => tui.requestRender());
		const unsubBranch = footerData.onBranchChange(() => {
			scheduleGitRefresh?.();
			tui.requestRender();
		});
		return {
			dispose() {
				unsubBranch();
				setRequestRender?.(undefined);
			},
			invalidate() {},
			render(width: number): string[] {
				if (width <= 0) return [""];
				const glyphs = resolveGlyphs(iconMode);
				const totals = getUsageTotals(ctx);
				const meta = getModelMeta(ctx);

				// ── Line 1: left(shared) + right(context bar) ──

				const leftParts: PrioritizedSegment[] = [];

				// cwd
				const maxCwd = Math.min(30, Math.max(10, Math.floor(width * 0.4)));
				const cwd = formatCwd(ctx.sessionManager.getCwd());
				const cwdPrefix = `${theme.fg("mdLink", glyphs.cwd)} `;
				const accent = (text: string) => theme.fg("accent", text);
				leftParts.push({
					text: `${cwdPrefix}${accent(truncatePath(cwd, maxCwd))}`,
					compactText: `${cwdPrefix}${accent(truncatePath(basenamePath(cwd), maxCwd))}`,
					priority: 0,
					truncate: (_text: string, maxWidth: number, ellipsis: string) => {
						const pathWidth = maxWidth - visibleWidth(cwdPrefix);
						if (pathWidth <= visibleWidth(ellipsis)) {
							return truncateToWidth(`${cwdPrefix}${accent(basenamePath(cwd))}`, maxWidth, ellipsis);
						}
						return `${cwdPrefix}${accent(truncatePath(basenamePath(cwd), pathWidth))}`;
					},
				});

				// session name
				const sessionName = ctx.sessionManager.getSessionName();
				if (sessionName) {
					leftParts.push({
						text: `${theme.fg("dim", glyphs.session)} ${theme.fg("text", truncateToWidth(sessionName, 24, theme.fg("dim", "...")))}`,
						priority: 2,
					});
				}

				// git 状态
				const gitSeg = renderGitSegment(theme, state.git, glyphs);
				if (gitSeg) {
					leftParts.push({ text: gitSeg, priority: 3 });
				}

				// working timer
				const timerSeg = renderTimerSegment(theme, state, glyphs);
				if (timerSeg) {
					leftParts.push({ text: timerSeg, priority: 1 });
				}

				// context bar — separate, rendered right-aligned
				const contextText = renderContextBar(theme, ctx, width, glyphs, iconMode);
				let contextCompact: string | undefined;
				const compact = renderContextCompact(theme, ctx, glyphs);
				if (compact && visibleWidth(compact) < visibleWidth(contextText)) {
					contextCompact = compact;
				}
				const allParts: PrioritizedSegment[] = [...leftParts];
				if (contextText) {
					allParts.push({ text: contextText, compactText: contextCompact, priority: 4 });
				}

				const fitted = fitSegmentsByPriority(allParts, width, theme.fg("dim", "..."));
				const fittedContext = contextText ? fitted.pop() ?? "" : "";
				const line1 = alignRight(fitted.join(" "), fittedContext, width, theme);

				// ── Line 2: model info + stats ──

				const modelParts = renderModelParts(theme, meta, glyphs);
				const modelBlock = modelParts.join(theme.fg("dim", " · "));
				// 峰谷标签只对 DeepSeek 系列（name/id 含 ds）有意义
				const period = isDeepSeekModel(ctx.model?.id, ctx.model?.name) ? periodOf(new Date()) : undefined;
				const statsBlock = renderStatsBlock(theme, totals, glyphs, period);

				// 扩展状态并入 Line 2 左侧：优先级最低，空间不足时先被截断
				const statusSegments = extensionStatusSegments(
					theme,
					footerData.getExtensionStatuses(),
					glyphs,
				);
				const leftBudget = Math.max(0, width - visibleWidth(statsBlock) - 1);
				const line2Left = fitSegmentsByPriority(
					[{ text: modelBlock, priority: 1 }, ...statusSegments],
					leftBudget,
					theme.fg("dim", "..."),
				).join(` ${theme.fg("dim", "·")} `);
				const line2 = alignRight(line2Left, statsBlock, width, theme);

				return [line1, line2]
					.map((line) => truncateToWidth(line, width, theme.fg("dim", "...")));
			},
		};
	});

	return () => {
		ctx.ui.setFooter(undefined);
	};
}
