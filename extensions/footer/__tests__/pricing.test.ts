import { test } from "node:test";
import assert from "node:assert/strict";
import { beijingParts, periodOf, costMultiplier, adjustCost, adjustCostForModel, isDeepSeekModel, invalidateHolidayCache } from "../pricing.ts";

function bj(y: number, m: number, d: number, hh: number, mm = 0): Date {
	return new Date(Date.UTC(y, m - 1, d, hh - 8, mm));
}

test("beijingParts 按 UTC+8 拆分", () => {
	const p = beijingParts(bj(2026, 12, 17, 22, 38));
	assert.equal(p.dateKey, "2026-12-17");
	assert.equal(p.dow, 4);
	assert.equal(p.minutes, 22 * 60 + 38);
});

test("工作日高峰时段边界", () => {
	// 2026-12-17 是周四
	assert.equal(periodOf(bj(2026, 12, 17, 8, 59)), "offpeak");
	assert.equal(periodOf(bj(2026, 12, 17, 9, 0)), "peak");
	assert.equal(periodOf(bj(2026, 12, 17, 11, 59)), "peak");
	assert.equal(periodOf(bj(2026, 12, 17, 12, 0)), "offpeak");
	assert.equal(periodOf(bj(2026, 12, 17, 13, 59)), "offpeak");
	assert.equal(periodOf(bj(2026, 12, 17, 14, 0)), "peak");
	assert.equal(periodOf(bj(2026, 12, 17, 17, 59)), "peak");
	assert.equal(periodOf(bj(2026, 12, 17, 18, 0)), "offpeak");
});

test("周末全天空闲", () => {
	// 2026-12-19 周六 / 2026-12-20 周日
	assert.equal(periodOf(bj(2026, 12, 19, 10, 0)), "offpeak");
	assert.equal(periodOf(bj(2026, 12, 20, 15, 0)), "offpeak");
});

test("法定节假日全天空闲", () => {
	// 2026-01-01 元旦（周四）
	assert.equal(periodOf(bj(2026, 1, 1, 10, 0)), "offpeak");
	// 春节假期里的工作日
	assert.equal(periodOf(bj(2026, 2, 17, 15, 0)), "offpeak");
});

test("费用系数与 adjustCost", () => {
	assert.equal(costMultiplier(bj(2026, 12, 17, 10, 0)), 1);
	assert.equal(costMultiplier(bj(2026, 12, 17, 22, 0)), 0.5);
	assert.equal(adjustCost(1.0, bj(2026, 12, 17, 10, 0).getTime()), 1.0);
	assert.equal(adjustCost(1.0, bj(2026, 12, 17, 22, 0).getTime()), 0.5);
	assert.equal(adjustCost(1.0, undefined), 1.0);
});

test("invalidateHolidayCache 后仍能正确判定", () => {
	invalidateHolidayCache();
	assert.equal(periodOf(bj(2026, 1, 1, 10, 0)), "offpeak");
	assert.equal(periodOf(bj(2026, 12, 17, 10, 0)), "peak");
});

test("isDeepSeekModel 认 name/id 里的 ds 或 deepseek（不限 provider）", () => {
	assert.equal(isDeepSeekModel("ds-v4.1-flash"), true);
	assert.equal(isDeepSeekModel("ds-v4-pro"), true);
	assert.equal(isDeepSeekModel("ds-flash"), true);
	assert.equal(isDeepSeekModel("DeepSeek-Chat"), true);
	assert.equal(isDeepSeekModel(undefined, "ds-v4-pro"), true);
	assert.equal(isDeepSeekModel("dsv4"), true);
	assert.equal(isDeepSeekModel("gpt-4o-ds-turbo"), true);
	assert.equal(isDeepSeekModel("mistral/deepseek-v4-1-flash-1017"), true);
	assert.equal(isDeepSeekModel("gpt-5"), false);
	assert.equal(isDeepSeekModel("claude-sonnet-4-5"), false);
	assert.equal(isDeepSeekModel("hands"), false);
	assert.equal(isDeepSeekModel("clouds-1"), false);
	assert.equal(isDeepSeekModel(undefined), false);
});

test("adjustCostForModel 仅对 DeepSeek 做峰谷折算", () => {
	const peak = bj(2026, 12, 17, 10, 0).getTime();
	const offpeak = bj(2026, 12, 17, 22, 0).getTime();
	assert.equal(adjustCostForModel(1.0, peak, true), 1.0);
	assert.equal(adjustCostForModel(1.0, offpeak, true), 0.5);
	assert.equal(adjustCostForModel(1.0, offpeak, false), 1.0);
	assert.equal(adjustCostForModel(1.0, peak, false), 1.0);
	assert.equal(adjustCostForModel(1.0, undefined, true), 1.0);
});
