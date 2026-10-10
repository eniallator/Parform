import { toElement } from "niall-utils/ui";

import { contentParser, type BaseConfig } from "../parser.ts";

export const dividerContent = (cfg: BaseConfig) =>
  contentParser(cfg, (_onChange, _text, attrs) => toElement(`<hr ${attrs}>`));
