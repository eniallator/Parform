import { getElement, toAttrs, toElement } from "niall-utils/ui";

import { valueParser, type ValueConfig } from "../../parser.ts";

export const fileParser = (cfg: ValueConfig<string> & { text?: string }) => {
  const defaultValue = cfg.default ?? "";

  return valueParser<string>(
    ({ onChange, getValue, externalCfg }) => {
      let currentValue = defaultValue;

      return {
        serialise: () =>
          getValue() === (externalCfg?.default ?? defaultValue)
            ? null
            : currentValue,
        getValue: () => currentValue,
        updateValue: () => {
          currentValue = getValue();
        },
        html: (id, query) => {
          const attrs = toAttrs({
            ...(id != null && { id }),
            ...cfg.attrs,
            style: "display: none;",
          });

          const el = toElement(`
            <div class="file">
              <input type="file" ${attrs} />
              <button>${cfg.text ?? ""}</button>
            </div>
          `);

          currentValue =
            query ??
            externalCfg?.initial ??
            externalCfg?.default ??
            defaultValue;

          const inp = getElement<HTMLInputElement>("input", el);

          inp.onchange = async () => {
            const contents = (await inp.files?.[0]?.text()) ?? null;
            if (contents != null) onChange((currentValue = contents));
          };

          getElement<HTMLButtonElement>("button", el).onclick = () => {
            inp.click();
          };

          return el;
        },
      };
    },
    cfg.label,
    cfg.title
  );
};
