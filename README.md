# Egresso
An agent that watches a Solana wallet. It scans your coins, shows what they would really sell for, and keeps checking for big holders selling, suspicious coins and exits closing. It logs only what changed, watches for 7 days, keeps a 24-hour recap, and shows profit where every sale has a recorded buy. Saved wallets stay in your browser, and each watch can only be opened with its own random id. It never asks you to sign anything.

## Setup
Needs Node 20.12 or newer. No packages to install.
```
cp env.example .env   # add your CoinGecko key
npm start             # http://localhost:4321
npm test
```

## How Coingecko API is used
Scam check: wallet transfers find coins you never bought and fake lookalike addresses; token info gives the honeypot flag, trust score and listing. Wallet balances, wallet transfers, token info, top holders and token trades drive every scan and alert. The Market section uses coin markets, trending Solana pools, coin data and news. Matching large trades with top holders shows who is selling.

## How Solana is used
Every coin's hidden powers are read straight from Solana (Token-2022 permanent delegate, transfer tax, transfer hook, pause, non-transferable, default frozen), along with mint and freeze authority. Wallet coins, approvals and frozen accounts are read from Solana, with an optional wallet connection for your address. Sell values are live Solana swap quotes from Jupiter.

Warnings and sell values are Egresso's own estimates, not CoinGecko fields.

## Security
- API keys (CoinGecko, Gemini, Resend, database) live only in server environment variables. The browser never receives them, and `.env` is never committed.
- No accounts or passwords. A watch is opened only with its own random id kept in your browser; email links use a separate 48-character random token. Nobody can list or open someone else's watch.
- Everything from outside (coin names, news, AI text) is inserted as text, never as HTML. A strict Content Security Policy allows no inline or outside scripts. AI text has links stripped, and coin names are passed to the AI as data.
- Rate limits per visitor, a daily cap on scans, on emails and on AI calls, and request bodies capped at 1 KB. The timer endpoint needs a secret and answers "not found" without it.
- The API sends no CORS headers, so other websites cannot call it from a browser. Pages send CSP, frame, sniffing, referrer, permissions and opener headers.
- No npm dependencies. Stored data is limited to what watching needs, and each watch and its email are deleted when it ends.
