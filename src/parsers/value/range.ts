import { toAttrs, toElement } from "niall-utils/ui";

import { valueParser, type ValueConfig } from "../../parser.ts";
import { defaultNumber, numToStr } from "./number.ts";

export const rangeParser = (cfg: ValueConfig<number>) => {
  const defaultValue = cfg.default ?? defaultNumber(cfg.attrs);

  return valueParser<number>(
    ({ onChange, getValue, externalCfg }) => ({
      serialise: () =>
        getValue() === (externalCfg?.default ?? defaultValue)
          ? null
          : numToStr(getValue()),
      getValue: el => Number((el as HTMLInputElement).value),
      updateValue: el => {
        (el as HTMLInputElement).value = `${getValue()}`;
      },
      html: (id, query) => {
        const initial =
          query != null
            ? Number(query)
            : (externalCfg?.initial ?? externalCfg?.default ?? defaultValue);

        const attrs = toAttrs({
          ...(id != null && { id }),
          value: `${initial}`,
          ...cfg.attrs,
        });

        const el = toElement(`<input type="range" ${attrs} />`);

        el.onchange = () => {
          onChange(Number(el.value));
        };

        return el;
      },
    }),
    cfg.label,
    cfg.title
  );
};
