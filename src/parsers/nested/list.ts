import { tuple } from "niall-utils/core";
import { zip } from "niall-utils/data";
import { getElement, toElement } from "niall-utils/ui";

import type { InitParser, Parser } from "../../parser.ts";
import {
  collectionParser,
  type CollectionConfig,
  type NewRow,
} from "./base.ts";

const getItemValues = <T extends NonNullable<unknown>>(
  baseEl: Element,
  allParsers: Parser<T>[],
  expandable: boolean
): T[] =>
  zip(allParsers, [
    ...baseEl.querySelectorAll<HTMLElement>(
      expandable ? "ul li > *:nth-child(2)" : "ul li > *"
    ),
  ]).map(([parser, itemEl]) => parser.getValue(itemEl));

const newRowFactory =
  <T extends NonNullable<unknown>>(
    initParser: InitParser<Parser<T>>,
    expandable: boolean
  ): NewRow<T, Parser<T>> =>
  ({
    queryItems,
    initial = null,
    defaultValue,
    getValue,
    onChange,
    shortUrl,
  }) => {
    const itemEl = toElement(
      `<li>${expandable ? '<input data-selector type="checkbox" />' : ""}</li>`
    );

    const parser = initParser.methods({
      id: null,
      onChange,
      getValue,
      externalCfg:
        defaultValue != null ? { initial, default: defaultValue } : undefined,
    });

    itemEl.appendChild(parser.html(null, queryItems?.[0] ?? null, shortUrl));

    return tuple(itemEl, parser);
  };

export interface ListConfig<
  T extends NonNullable<unknown>,
> extends CollectionConfig<T> {
  field: InitParser<Parser<T>>;
}

export const listParser = <const T extends NonNullable<unknown>>(
  cfg: ListConfig<T>
) =>
  collectionParser<T, Parser<T>>(cfg, {
    baseClass: "list",
    addLabel: "Add Item",
    deleteLabel: "Delete Selected",
    containerSelector: "ul",
    buildContentHtml: () => "<ul></ul>",
    newRow: newRowFactory(cfg.field, cfg.expandable ?? false),
    getValues: getItemValues,
    serialiseRow: (parser, shortUrl) => [parser.serialise?.(shortUrl) ?? null],
    isRowSelected: rowEl =>
      getElement<HTMLInputElement>("[data-selector]", rowEl).checked,
  });
