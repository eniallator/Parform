import { tuple, type UnionToPartial } from "niall-utils/core";
import { mapObject, typedToEntries, type Entry } from "niall-utils/data";
import type { Base64 } from "niall-utils/encoding";
import { mapFilter, Option } from "niall-utils/functional";
import { addListener, getElement } from "niall-utils/ui";

import { FieldRegistry } from "./fieldRegistry.ts";
import { configItem, hashKey, parseQuery } from "./helpers.ts";
import type { InitParserObject, Parser } from "./parser.ts";
import type { AnyParserRecord, AnyParserValue } from "./types.ts";

interface StateItem<T extends AnyParserValue> {
  parser: Parser<T>;
  value: T;
  el: HTMLElement;
}

type State<R extends AnyParserRecord> = {
  [K in keyof R]: StateItem<R[K]>;
};

type SeriFormShortUrlOptions =
  { shortUrl?: false } | { shortUrl: true; hashLength?: number };

export type SeriFormOptions = { query: string } & SeriFormShortUrlOptions;

type SeriFormInternalOptions = {
  query: string;
} & UnionToPartial<SeriFormShortUrlOptions>;

export class SeriForm<const R extends AnyParserRecord> {
  private readonly hashLength: number | null;
  private readonly state: State<R>;
  private readonly registry = new FieldRegistry();

  constructor(
    initParsers: InitParserObject<R>,
    baseEl: HTMLElement,
    options: SeriFormOptions
  ) {
    const { query, shortUrl, hashLength } = options as SeriFormInternalOptions;
    this.hashLength = shortUrl ? (hashLength ?? 6) : null;

    const initialValues = parseQuery(query, this.hashLength);

    this.state = mapObject(initParsers, ([id]): Entry<State<R>> =>
      tuple(id, {} as State<R>[typeof id])
    );

    for (const id in initParsers) {
      const { label, title, methods } = initParsers[id];
      const parser = methods({
        id: id,
        onChange: value => {
          // `null` (not `undefined`) is a content parser's "just triggered, no real value"
          // ping; `undefined` is a real value for parsers like `when`, meaning "condition not
          // met, no value" - it must overwrite the previous value, not be ignored like `null`.
          if (value !== null) this.state[id].value = value;
          this.registry.notify(id, this.state[id].value);
        },
        getValue: () => this.state[id].value,
        siblings: this.registry.context(),
      });

      const key = hashKey(id, this.hashLength);
      const query = initialValues[key] ?? null;
      const el = parser.html(id, query, shortUrl ?? false);
      baseEl.appendChild(configItem(id as string, el, label, title));
      const value = parser.getValue(el);

      this.state[id] = { parser, el, value };

      this.registry.register(id, () => this.state[id].value);
    }

    for (const id in this.state) {
      this.registry.notify(id, this.state[id].value);
    }
  }

  getAllValues(): R {
    return mapObject(this.state, ([id, { value }]) =>
      tuple(id, structuredClone(value))
    );
  }

  getValue<I extends keyof R>(id: I): R[I] {
    return structuredClone(this.state[id].value);
  }

  setValue<I extends keyof R>(id: I, value: R[I]): void {
    const { parser, el } = this.state[id];
    if (parser.updateValue != null) {
      this.state[id].value = value;
      parser.updateValue(el, this.hashLength != null);
    }
  }

  addListener(
    callback: (values: R, updatedId?: keyof R) => void,
    subscriptions: (keyof R)[] = []
  ): () => void {
    const ids =
      subscriptions.length > 0 ? subscriptions : Object.keys(this.state);
    const unsubscribes = ids.map(id =>
      this.registry.subscribe([id], () => {
        callback(this.getAllValues(), id);
      })
    );
    return () => {
      unsubscribes.forEach(unsubscribe => {
        unsubscribe();
      });
    };
  }

  tellListeners(id?: keyof R): void {
    const ids = id != null ? [id] : Object.keys(this.state);
    for (const id of ids) {
      this.registry.notify(id as string, this.state[id].value);
    }
  }

  serialiseToUrlParams(): string {
    const urlPart = (key: string, value: string | Base64): string =>
      [hashKey(key, this.hashLength), encodeURIComponent(value)].join(
        this.hashLength != null ? "" : "="
      );

    return mapFilter(typedToEntries(this.state), ([id, { parser }]) =>
      Option.from(parser.serialise?.(this.hashLength != null)).map(serialised =>
        urlPart(id as string, serialised)
      )
    ).join("&");
  }

  addCopyToClipboardHandler(selector: string) {
    addListener(getElement(selector), "click", () => {
      const query = this.serialiseToUrlParams();
      const { protocol, host, pathname } = location;
      const shareUrl = `${protocol}//${host}${pathname}${
        query.length > 0 ? "?" + query : ""
      }`;
      void navigator.clipboard.writeText(shareUrl);
    });
  }
}
