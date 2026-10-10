import { isOneOf } from "deep-guards";
import { toAttrs, toElement } from "niall-utils/ui";

import { valueParser, type ValueConfig } from "../../parser.ts";

export const checkboxParser = (cfg: ValueConfig<boolean>) => {
  const defaultValue = cfg.default ?? false;

  return valueParser<boolean>(
    ({ onChange, getValue, externalCfg }) => ({
      serialise: shortUrl =>
        getValue() === (externalCfg?.default ?? defaultValue)
          ? null
          : `${shortUrl ? +getValue() : getValue()}`,
      getValue: el => el.hasAttribute("checked"),
      updateValue: el => {
        el.toggleAttribute("checked", getValue());
      },
      html: (id, query) => {
        const initial =
          query != null
            ? isOneOf("1", "true")(query)
            : (externalCfg?.initial ?? externalCfg?.default ?? defaultValue);

        const attrs = toAttrs({
          ...(id != null && { id }),
          ...(initial && { checked: null }),
          ...cfg.attrs,
        });

        const el = toElement(`<input type="checkbox" ${attrs} />`);

        el.onchange = () => {
          onChange(el.checked);
        };

        return el;
      },
    }),
    cfg.label,
    cfg.title
  );
};
