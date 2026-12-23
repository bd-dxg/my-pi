/**
 * pricing —— DeepSeek 峰谷计费时段判定。
 *
 * 规则（DeepSeek 官方）：
 *   北京时间周一至周五（不含中国法定节假日）9:00-12:00、14:00-18:00 为高峰时段；
 *   其余时段（含周末及法定节假日全天）为空闲时段。空闲价 = 高峰价的一半。
 *
 * 节假日数据来自公开库 NateScarlet/holiday-cn（每日抓国务院公告），已下载到
 * ./holiday-cn/*.json。按 isOffDay=true 的日期视为法定节假日（全天空闲）。
 * 调休补班日（周末但 isOffDay=false）严格按“周一至周五”字面仍判为空闲。
 *
 * 重要前提：models.json 里填的 cost 是高峰价（DeepSeek 官方表的“高峰时段”列），
 * 空闲时段在此基础上乘 0.5。如果把 models.json 改成空闲价，这里也会错一倍。
 *
 * 适用范围：峰谷价只对 DeepSeek 系列模型成立。判定看模型的 name/id 是否含
 * "ds" 或 "deepseek"（大小写不敏感，不限 provider，第三方中转的 ds 模型也算）。
 * 其他模型既不显示时段标签，也不做 0.5 折算，成本保持 provider 返回的原值。
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type Period = "peak" | "offpeak";

const BEIJING_OFFSET_MS = 8 * 3600 * 1000;
const HOLIDAY_DIR = join(dirname(fileURLToPath(import.meta.url)), "holiday-cn");

let offDays: Set<string> | null = null;
let offDaysLoadedAt = 0;
const OFF_DAYS_TTL_MS = 60 * 60 * 1000; // 1 小时：热改 holiday-cn 或跨年后会重新加载

function loadOffDays(): Set<string> {
	if (offDays && Date.now() - offDaysLoadedAt < OFF_DAYS_TTL_MS) return offDays;
	const set = new Set<string>();
	try {
		for (const name of readdirSync(HOLIDAY_DIR)) {
			if (!name.endsWith(".json")) continue;
			const data = JSON.parse(readFileSync(join(HOLIDAY_DIR, name), "utf-8")) as {
				days?: Array<{ date?: string; isOffDay?: boolean }>;
			};
			for (const d of data.days ?? []) {
				if (d.date && d.isOffDay === true) set.add(d.date);
			}
		}
	} catch {
		// 没有节假日数据时退化为纯周几判断
	}
	offDays = set;
	offDaysLoadedAt = Date.now();
	return set;
}

/** 供测试/热更新使用：强制下次重新读取节假日文件。 */
export function invalidateHolidayCache(): void {
	offDays = null;
	offDaysLoadedAt = 0;
}

interface BeijingParts {
	dateKey: string;
	/** 0=周日 … 6=周六 */
	dow: number;
	/** 当天分钟数（0–1439） */
	minutes: number;
}

export function beijingParts(date: Date): BeijingParts {
	const d = new Date(date.getTime() + BEIJING_OFFSET_MS);
	const y = d.getUTCFullYear();
	const m = String(d.getUTCMonth() + 1).padStart(2, "0");
	const day = String(d.getUTCDate()).padStart(2, "0");
	return {
		dateKey: `${y}-${m}-${day}`,
		dow: d.getUTCDay(),
		minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
	};
}

/** 判断某一时刻属于高峰还是空闲。 */
export function periodOf(date: Date): Period {
	const { dateKey, dow, minutes } = beijingParts(date);
	if (loadOffDays().has(dateKey)) return "offpeak";
	if (dow === 0 || dow === 6) return "offpeak";
	const morning = minutes >= 9 * 60 && minutes < 12 * 60;
	const afternoon = minutes >= 14 * 60 && minutes < 18 * 60;
	return morning || afternoon ? "peak" : "offpeak";
}

/** 费用系数：高峰 1，空闲 0.5。 */
export function costMultiplier(date: Date): number {
	return periodOf(date) === "peak" ? 1 : 0.5;
}

/** 按消息发生时刻折算费用（usage.cost 是按 models.json 的高峰价算的）。 */
export function adjustCost(cost: number, timestampMs?: number): number {
	if (!timestampMs) return cost;
	return cost * costMultiplier(new Date(timestampMs));
}

export function periodLabel(period: Period): string {
	return period === "peak" ? "高峰" : "空闲";
}

/**
 * 峰谷计费是否适用于该模型：name 或 id 命中 "ds"（词首）或 "deepseek" 即算。
 * name 由 models.json 自定义（如 ds-v4-pro），id 和 name 任一命中即可。
 * 边界限定："ds" 前不能紧贴字母数字，避开 hands / clouds 这类误判；
 * 后面不加限制，以便兼容 dsv4 这类无分隔写法。
 */
const DEEPSEEK_LABEL = /(?:^|[^a-z0-9])ds|deepseek/i;

export function isDeepSeekModel(...labels: (string | undefined)[]): boolean {
	return labels.some((label) => typeof label === "string" && DEEPSEEK_LABEL.test(label));
}

/** 按是否 DeepSeek 模型折算费用：非 DeepSeek 模型保持原值，不乘峰谷系数。 */
export function adjustCostForModel(cost: number, timestampMs: number | undefined, deepSeek: boolean): number {
	if (!deepSeek) return cost;
	return adjustCost(cost, timestampMs);
}
