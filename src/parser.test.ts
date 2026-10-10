import { describe, expect, it, vi } from "vitest";

import { dependency } from "./dependency.ts";
import { derived } from "./derived.ts";
import { FieldRegistry } from "./fieldRegistry.ts";
import { contentParser, createParsers, valueParser } from "./parser.ts";
import { textParser } from "./parsers/index.ts";

describe("createParsers", () => {
  it("returns the given parsers untouched", () => {
    const parsers = { foo: textParser({ default: "foo" }) };

    expect(createParsers(parsers)).toBe(parsers);
  });
});

describe("valueParser", () => {
  it("bundles the methods, label, title and deps", () => {
    const methods = vi.fn();
    const deps = [dependency<string>()("foo")] as const;
    const parser = valueParser<string, typeof deps>(
      methods,
      "Label",
      "Title",
      deps
    );

    expect(parser).toStrictEqual({
      label: "Label",
      title: "Title",
      methods,
      deps,
    });
  });

  it("leaves label, title and deps undefined by default", () => {
    const parser = valueParser<string>(vi.fn());

    expect(parser.label).toBeUndefined();
    expect(parser.title).toBeUndefined();
    expect(parser.deps).toBeUndefined();
  });
});

describe("contentParser", () => {
  const baseCtx = {
    id: null,
    onChange: vi.fn(),
    getValue: vi.fn((): never => null as never),
  };

  it("passes the label and title through, with no deps for static text", () => {
    const parser = contentParser(
      { label: "Label", title: "Title", text: "static" },
      () => document.createElement("div")
    );

    expect(parser.label).toBe("Label");
    expect(parser.title).toBe("Title");
    expect(parser.deps).toStrictEqual([]);
  });

  it("exposes the deps of derived text", () => {
    const dep = dependency<string>()("foo");
    const parser = contentParser({ text: derived(foo => foo, dep) }, () =>
      document.createElement("div")
    );

    expect(parser.deps).toStrictEqual([dep]);
  });

  it("has a null value", () => {
    const parser = contentParser({}, () =>
      document.createElement("div")
    ).methods(baseCtx);

    expect(parser.getValue(document.createElement("div"))).toBeNull();
  });

  it("gives the element builder the text and attrs, and a null onChange ping", () => {
    const onChange = vi.fn();
    const initHtml = vi.fn(
      (ping: () => void, text: string, attrs: string): HTMLElement => {
        const el = document.createElement("div");
        el.textContent = `${text}|${attrs}`;
        el.onclick = ping;
        return el;
      }
    );
    const el = contentParser(
      { text: "hello", title: "A title", attrs: { "data-hello": "world" } },
      initHtml
    )
      .methods({ ...baseCtx, onChange })
      .html("the-id", null, false);

    expect(el.textContent).toBe(
      'hello|id="the-id" title="A title" data-hello="world"'
    );

    el.click();
    expect(onChange).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("omits the id and title attrs when they are not given", () => {
    const initHtml = vi.fn(
      (_ping: () => void, _text: string, attrs: string) => {
        const el = document.createElement("div");
        el.textContent = attrs;
        return el;
      }
    );
    const el = contentParser({}, initHtml)
      .methods(baseCtx)
      .html(null, null, false);

    expect(el.textContent).toBe("");
  });

  it("keeps derived text in sync with the sibling values", () => {
    let foo = "a";
    const registry = new FieldRegistry();
    registry.register("foo", () => foo);

    const el = contentParser(
      {
        text: derived(value => `foo is ${value}`, dependency<string>()("foo")),
      },
      (_ping, text) => {
        const el = document.createElement("span");
        el.textContent = text;
        return el;
      }
    )
      .methods({ ...baseCtx, siblings: registry.context() })
      .html(null, null, false);

    expect(el.textContent).toBe("foo is a");

    foo = "b";
    registry.notify("foo", foo);
    expect(el.textContent).toBe("foo is b");
  });
});
