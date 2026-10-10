import { describe, expect, it, vi } from "vitest";

import { dependency } from "./dependency.ts";
import { derived, equals, negate, satisfies } from "./derived.ts";

describe("derived", () => {
  it("keeps its dependencies and derives from all of their values together", () => {
    const deps = [
      dependency<number>()("a"),
      dependency<number>()("b"),
    ] as const;
    const sum = derived((a, b) => a + b, ...deps);

    expect(sum.deps).toStrictEqual(deps);
    expect(sum.derive(1, 2)).toBe(3);
  });

  it("supports no dependencies", () => {
    const constant = derived(() => "constant");

    expect(constant.deps).toStrictEqual([]);
    expect(constant.derive()).toBe("constant");
  });
});

describe("satisfies", () => {
  it("tests the dependency's value against the predicate", () => {
    const test = vi.fn((value: number) => value > 5);
    const condition = satisfies(["foo", "bar"], test);

    expect(condition.deps).toStrictEqual([{ path: ["foo", "bar"] }]);
    expect(condition.derive(6)).toBe(true);
    expect(condition.derive(5)).toBe(false);
    expect(test).toHaveBeenCalledTimes(2);
  });
});

describe("equals", () => {
  it("is true only when the dependency's value is strictly equal", () => {
    const condition = equals(["plan"], "pro");

    expect(condition.deps).toStrictEqual([{ path: ["plan"] }]);
    expect(condition.derive("pro")).toBe(true);
    expect(condition.derive("free")).toBe(false);
  });
});

describe("negate", () => {
  it("inverts the condition and keeps its dependencies", () => {
    const condition = equals(["plan"], "pro");
    const negated = negate(condition);

    expect(negated.deps).toStrictEqual(condition.deps);
    expect(negated.derive("pro")).toBe(false);
    expect(negated.derive("free")).toBe(true);
  });

  it("negates conditions with multiple dependencies", () => {
    const both = derived(
      (a, b) => a && b,
      dependency<boolean>()("a"),
      dependency<boolean>()("b")
    );
    const negated = negate(both);

    expect(negated.deps).toHaveLength(2);
    expect(negated.derive(true, true)).toBe(false);
    expect(negated.derive(true, false)).toBe(true);
  });
});
