# nuggetai

Find the AI calls your app repeats and which ones a small model could take over. Runs locally.

```bash
npx nuggetai learn            # reads ./.nugget, written by @nuggetai/sdk
npx nuggetai learn ./logs     # or any OpenAI / Anthropic / Gemini request-response logs
```

Writes `nugget-report.html`. See [github.com/szymiyo01/nugget](https://github.com/szymiyo01/nugget). Apache-2.0.
