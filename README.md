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
Wallet balances, wallet transfers, token info, top holders and token trades drive every scan and alert. The Market section uses coin markets, trending Solana pools, coin data and news. Matching large trades with top holders shows who is selling.

## How Solana is used
Wallet coins, approvals and frozen accounts are read from Solana, with an optional wallet connection for your address. Sell values are live Solana swap quotes from Jupiter.

Warnings and sell values are Egresso's own estimates, not CoinGecko fields.
