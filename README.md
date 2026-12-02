# Cap
An agent that guards the Solana coins you hold. Give it a coin, how many you have and the least you want out. It re-checks every 5 minutes, decides OK, WATCH or GET OUT, and logs why with the data behind it. It also has:

Paste a message, coin name or address and see which claims about a Solana coin are true, cap or uncheckable. Also finds copies with the same name, tests whether you could sell, and shows what a wallet would really sell for.

## Setup
Needs Node 20.12 or newer. No packages to install.
```
cp env.example .env   # add your CoinGecko key (optional, the keyless API is slower)
npm start             # http://localhost:4321
npm test
```

## How Coingecko API is used
Token data, token info (holders, mint and freeze authority), pool search, pool price history and multi-token prices. Every claim verdict compares the message with these.

## How Solana is used
Coins are read by their Solana address, wallet balances come from Solana RPC, and sell quotes come from live Solana pools through Jupiter. The app never asks for keys or signatures.

Verdicts and sell estimates are Cap's own calculations, not CoinGecko fields.
