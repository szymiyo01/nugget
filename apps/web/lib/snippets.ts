export const snippet = (endpoint: string) => `npm i @nuggetai/sdk

# .env on your server
NUGGET_API_KEY=nk_...
NUGGET_ENDPOINT=${endpoint}

// where you create your client
import OpenAI from "openai";
import { nugget } from "@nuggetai/sdk";

const ai = nugget(new OpenAI());
// every call below stays exactly the same`;

export const cli = "npx nuggetai learn ./logs";
