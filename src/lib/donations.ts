export const COMMUNITY_TOKEN = {
  id: "token",
  label: "Token launched by community",
  address: "8T5kRFnm3ndW6vrRHsp859kft4Ryf9nJBuash1WXpump",
  icon: "/solana.svg",
} as const;

export const DONATION_WALLETS = [
  {
    id: "btc",
    name: "Bitcoin",
    ticker: "BTC",
    address: "3FcJPC4Ui9mrgBqgSBVYZdzHu6WxtMeukt",
    icon: "/bitcoin.svg",
  },
  {
    id: "eth",
    name: "Ethereum",
    ticker: "ETH",
    address: "0x46F400aEA98fD973A33375C84A6DaAebdc1e3c78",
    icon: "/ethereum.svg",
  },
  {
    id: "sol",
    name: "Solana",
    ticker: "SOL",
    address: "Gj33PUKAwYYeDkw9gTsvm8fXKWmp8FEi9KTqaB7zdcmR",
    icon: "/solana.svg",
  },
] as const;

export function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
