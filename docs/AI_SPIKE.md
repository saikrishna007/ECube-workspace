# AI spike

**Purpose.** Before any AI feature is built, check that the Workers AI model can turn ECube-style text into the exact JSON the app expects, how long it takes, and what it costs in Neurons (Cloudflare's free allowance is 10,000 Neurons a day).

**Samples.** `scripts/ai-spike/samples.json`: 20 made-up meeting notes (to turn into fields: summary, next step, follow-up date, people) and 30 made-up questions (to turn into list filters). All names and figures are fake.

**Method.** `scripts/ai-spike.mjs` sends each sample once to the Workers AI REST endpoint, with a 30-second limit, and checks the reply against a zod schema. "JSON" means the reply could be read as JSON; "Valid" means it also had the right shape. It records the time and the Neurons Cloudflare reports for each call. To rerun:

```bash
CF_ACCOUNT_ID=<account id> CF_API_TOKEN=<token> node scripts/ai-spike.mjs
```

**Result (run 2, the setting the app now uses).** 46 of 50 replies valid (92%). Median 2.3 s, 90th percentile 7.2 s. About 3.5 Neurons per call, so the 300-calls-a-day limit uses at most about 1,050 of the 10,000 free Neurons. Every reply that arrived was valid; the 4 failures were calls that got no reply within 30 seconds. The app retries once, with a 20-second limit per try.

**What changed between runs.** Gemma 4 "thinks" before answering by default. In run 1 the thinking used up every reply's token allowance, so the answer was empty. Run 2 passes `chat_template_kwargs: { enable_thinking: false }`, which the app's Cloudflare runner now sends too.

Runs, newest last:

## Run 1: 2026-12-15 17:28 UTC, model `@cf/google/gemma-4-26b-a4b-it`, thinking on (the model's default)

Every reply hit the token cap while the model was still reasoning, so the answer was empty: 0 of 50 valid. Neurons here are estimates from tokens (this run did not yet read the reported figure).

| Kind | Calls | JSON | Valid (right shape) | Median time | 90th percentile | Tokens in / out (average) | Neurons per call (estimate) | Neurons in all (estimate) |
|---|---|---|---|---|---|---|---|---|
| Notes to fields | 20 | 0% | 0% | 10.2 s | 21.8 s | 185 / 400 | 12.6 | 227 |
| Questions to filters | 30 | 0% | 0% | 3.9 s | 18.8 s | 171 / 150 | 5.6 | 152 |
| All | 50 | 0% | 0% | 6.6 s | 21.8 s | 176 / 250 | 8.4 | 379 |

Neurons are estimated from the tokens each reply reports, at the published rate for this model (9091 in, 27273 out per million tokens).

<details><summary>Every call</summary>

| Call | JSON | Valid | Seconds | Tokens in / out | Neurons (estimate) | Problem |
|---|---|---|---|---|---|---|
| note 1 | no | no | 10.2 | 198 / 400 | 12.7 | not JSON |
| note 2 | no | no | 7.3 | 192 / 400 | 12.7 | not JSON |
| note 3 | no | no | 14.2 | 177 / 400 | 12.5 | not JSON |
| note 4 | no | no | 8.6 | 187 / 400 | 12.6 | not JSON |
| note 5 | no | no | 19.3 | 188 / 400 | 12.6 | not JSON |
| note 6 | no | no | 30.0 | — / — | — | timeout |
| note 7 | no | no | 14.5 | 186 / 400 | 12.6 | not JSON |
| note 8 | no | no | 30.0 | — / — | — | timeout |
| note 9 | no | no | 5.4 | 187 / 400 | 12.6 | not JSON |
| note 10 | no | no | 6.6 | 183 / 400 | 12.6 | not JSON |
| note 11 | no | no | 9.3 | 185 / 400 | 12.6 | not JSON |
| note 12 | no | no | 7.7 | 184 / 400 | 12.6 | not JSON |
| note 13 | no | no | 10.3 | 178 / 400 | 12.5 | not JSON |
| note 14 | no | no | 8.2 | 187 / 400 | 12.6 | not JSON |
| note 15 | no | no | 15.3 | 181 / 400 | 12.6 | not JSON |
| note 16 | no | no | 21.8 | 181 / 400 | 12.6 | not JSON |
| note 17 | no | no | 16.0 | 183 / 400 | 12.6 | not JSON |
| note 18 | no | no | 13.2 | 185 / 400 | 12.6 | not JSON |
| note 19 | no | no | 8.4 | 180 / 400 | 12.5 | not JSON |
| note 20 | no | no | 7.2 | 184 / 400 | 12.6 | not JSON |
| question 1 | no | no | 11.7 | 169 / 150 | 5.6 | not JSON |
| question 2 | no | no | 3.5 | 171 / 150 | 5.6 | not JSON |
| question 3 | no | no | 3.8 | 172 / 150 | 5.7 | not JSON |
| question 4 | no | no | 2.7 | 173 / 150 | 5.7 | not JSON |
| question 5 | no | no | 3.8 | 171 / 150 | 5.6 | not JSON |
| question 6 | no | no | 4.1 | 171 / 150 | 5.6 | not JSON |
| question 7 | no | no | 4.1 | 170 / 150 | 5.6 | not JSON |
| question 8 | no | no | 5.4 | 171 / 150 | 5.6 | not JSON |
| question 9 | no | no | 3.0 | 172 / 150 | 5.7 | not JSON |
| question 10 | no | no | 3.7 | 175 / 150 | 5.7 | not JSON |
| question 11 | no | no | 5.1 | 171 / 150 | 5.6 | not JSON |
| question 12 | no | no | 30.0 | — / — | — | timeout |
| question 13 | no | no | 4.9 | 169 / 150 | 5.6 | not JSON |
| question 14 | no | no | 4.0 | 170 / 150 | 5.6 | not JSON |
| question 15 | no | no | 4.1 | 171 / 150 | 5.6 | not JSON |
| question 16 | no | no | 8.1 | 168 / 150 | 5.6 | not JSON |
| question 17 | no | no | 18.8 | 172 / 150 | 5.7 | not JSON |
| question 18 | no | no | 3.9 | 172 / 150 | 5.7 | not JSON |
| question 19 | no | no | 3.6 | 168 / 150 | 5.6 | not JSON |
| question 20 | no | no | 30.0 | — / — | — | timeout |
| question 21 | no | no | 30.0 | — / — | — | timeout |
| question 22 | no | no | 2.3 | 170 / 150 | 5.6 | not JSON |
| question 23 | no | no | 2.9 | 172 / 150 | 5.7 | not JSON |
| question 24 | no | no | 3.2 | 173 / 150 | 5.7 | not JSON |
| question 25 | no | no | 4.6 | 174 / 150 | 5.7 | not JSON |
| question 26 | no | no | 3.1 | 169 / 150 | 5.6 | not JSON |
| question 27 | no | no | 3.2 | 169 / 150 | 5.6 | not JSON |
| question 28 | no | no | 2.6 | 170 / 150 | 5.6 | not JSON |
| question 29 | no | no | 15.1 | 168 / 150 | 5.6 | not JSON |
| question 30 | no | no | 2.1 | 170 / 150 | 5.6 | not JSON |

</details>

## Run 2: 2026-12-15 17:32 UTC, model `@cf/google/gemma-4-26b-a4b-it`, thinking off

| Kind | Calls | JSON | Valid (right shape) | Median time | 90th percentile | Tokens in / out (average) | Neurons per call | Neurons in all |
|---|---|---|---|---|---|---|---|---|
| Notes to fields | 20 | 90% | 90% | 2.6 s | 4.8 s | 186 / 107 | 4.6 | 82 |
| Questions to filters | 30 | 93% | 93% | 1.9 s | 7.2 s | 172 / 52 | 2.9 | 81 |
| All | 50 | 92% | 92% | 2.3 s | 7.2 s | 178 / 74 | 3.5 | 163 |

Neurons are the figures Workers AI reported with each reply (where a reply left them out: estimated from its tokens at 9091 in, 27273 out per million). Thinking: off.

**Dashboard, Neurons used today (to fill in by hand, Workers AI page):** before ______, after ______, difference ______ (for 50 calls: ______ per call).

<details><summary>Every call</summary>

| Call | JSON | Valid | Seconds | Tokens in / out | Neurons | Problem |
|---|---|---|---|---|---|---|
| note 1 | no | no | 30.0 | — / — | — | timeout |
| note 2 | yes | yes | 3.1 | 194 / 117 | 4.4 |  |
| note 3 | yes | yes | 2.3 | 179 / 99 | 4.3 |  |
| note 4 | yes | yes | 2.9 | 189 / 111 | 4.7 |  |
| note 5 | yes | yes | 1.9 | 191 / 110 | 4.7 |  |
| note 6 | yes | yes | 2.5 | 186 / 106 | 4.6 |  |
| note 7 | yes | yes | 2.5 | 188 / 116 | 4.9 |  |
| note 8 | yes | yes | 2.5 | 192 / 135 | 5.4 |  |
| note 9 | no | no | 30.0 | — / — | — | timeout |
| note 10 | yes | yes | 3.2 | 185 / 97 | 4.3 |  |
| note 11 | yes | yes | 2.3 | 187 / 111 | 4.7 |  |
| note 12 | yes | yes | 3.1 | 186 / 117 | 4.9 |  |
| note 13 | yes | yes | 2.2 | 181 / 101 | 4.4 |  |
| note 14 | yes | yes | 2.4 | 188 / 98 | 4.4 |  |
| note 15 | yes | yes | 2.4 | 182 / 109 | 4.6 |  |
| note 16 | yes | yes | 2.6 | 183 / 107 | 4.6 |  |
| note 17 | yes | yes | 2.8 | 184 / 107 | 4.6 |  |
| note 18 | yes | yes | 2.7 | 187 / 93 | 4.2 |  |
| note 19 | yes | yes | 2.8 | 182 / 96 | 3.7 |  |
| note 20 | yes | yes | 4.8 | 185 / 103 | 4.5 |  |
| question 1 | yes | yes | 2.6 | 171 / 50 | 2.9 |  |
| question 2 | yes | yes | 1.7 | 174 / 50 | 2.9 |  |
| question 3 | yes | yes | 1.6 | 173 / 49 | 2.9 |  |
| question 4 | yes | yes | 1.5 | 174 / 51 | 3.0 |  |
| question 5 | yes | yes | 2.0 | 173 / 62 | 3.3 |  |
| question 6 | yes | yes | 1.5 | 173 / 54 | 3.0 |  |
| question 7 | yes | yes | 5.8 | 172 / 52 | 3.0 |  |
| question 8 | yes | yes | 16.3 | 172 / 51 | 3.0 |  |
| question 9 | yes | yes | 1.5 | 174 / 51 | 3.0 |  |
| question 10 | yes | yes | 1.8 | 177 / 50 | 3.0 |  |
| question 11 | yes | yes | 1.4 | 174 / 53 | 3.0 |  |
| question 12 | yes | yes | 2.0 | 171 / 50 | 2.3 |  |
| question 13 | yes | yes | 2.3 | 171 / 51 | 2.9 |  |
| question 14 | yes | yes | 1.7 | 172 / 53 | 2.4 |  |
| question 15 | yes | yes | 2.5 | 173 / 52 | 3.0 |  |
| question 16 | yes | yes | 1.6 | 170 / 54 | 3.0 |  |
| question 17 | yes | yes | 2.3 | 175 / 56 | 3.1 |  |
| question 18 | yes | yes | 1.6 | 174 / 50 | 2.9 |  |
| question 19 | yes | yes | 1.4 | 170 / 50 | 2.9 |  |
| question 20 | no | no | 30.0 | — / — | — | timeout |
| question 21 | yes | yes | 2.0 | 171 / 49 | 2.3 |  |
| question 22 | yes | yes | 0.8 | 172 / 51 | 3.0 |  |
| question 23 | yes | yes | 1.6 | 174 / 51 | 3.0 |  |
| question 24 | yes | yes | 2.6 | 174 / 68 | 3.4 |  |
| question 25 | no | no | 30.0 | — / — | — | timeout |
| question 26 | yes | yes | 2.2 | 171 / 50 | 2.9 |  |
| question 27 | yes | yes | 1.9 | 171 / 51 | 2.9 |  |
| question 28 | yes | yes | 2.0 | 171 / 52 | 2.4 |  |
| question 29 | yes | yes | 7.2 | 170 / 50 | 2.3 |  |
| question 30 | yes | yes | 1.3 | 171 / 51 | 2.9 |  |

</details>
