# @nuggetai/sdk

Wrap your OpenAI, Anthropic or Gemini client and keep a copy of every call, so [Nugget](https://github.com/szymiyo01/nugget) can find the jobs your app repeats.

```ts
import OpenAI from "openai";
import { nugget } from "@nuggetai/sdk";

const ai = nugget(new OpenAI()); // copies land in ./.nugget
```

Then run `npx nuggetai learn`. Copies are written after each response, in the background, and any error is swallowed. Options: `dir`, `sampleRate`, `redact`, `endpoint`, `enabled`. Apache-2.0.
