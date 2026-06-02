import { ethers } from "ethers";
import { createWalletCore } from "../../vendor/liberdus-wallet-module/index.js";
import { switchOrAddEthereumChain } from "../../vendor/liberdus-wallet-module/adapters/chain.js";

const WALLET_SESSION_KEY = "liberdus-bridge-ui-wallet-session";

type WalletDescriptor = {
  id: string;
  source?: string;
  info?: {
    name?: string;
    rdns?: string;
    icon?: string;
    uuid?: string;
  };
};

type WalletEventName =
  | "connected"
  | "disconnected"
  | "accountChanged"
  | "chainChanged"
  | "providersChanged";

type WalletEventHandler = (event: WalletEventName, data?: unknown) => void | Promise<void>;

type WalletCoreState = {
  sessionWalletId?: string | null;
  selectedWalletId?: string | null;
};

type ChainSwitchConfig = {
  chainId: number;
  chainName: string;
  rpcUrl: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  blockExplorerUrl?: string;
};

function getBrowserStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const walletCore = createWalletCore({
  storage: getBrowserStorage(),
  walletSessionKey: WALLET_SESSION_KEY,
});

function selectPrimaryWallet(wallets: WalletDescriptor[] = []) {
  const state = (walletCore.getState?.() || {}) as WalletCoreState;
  const sessionWalletId = state.sessionWalletId || state.selectedWalletId;
  if (sessionWalletId) {
    const persistedWallet = wallets.find((wallet) => wallet.id === sessionWalletId);
    if (persistedWallet) return persistedWallet;
  }

  return (
    wallets.find((wallet) => {
      const name = String(wallet.info?.name || "").toLowerCase();
      const rdns = String(wallet.info?.rdns || "").toLowerCase();
      return name.includes("metamask") || rdns.includes("metamask");
    }) ||
    wallets.find((wallet) => wallet.source === "eip6963") ||
    wallets[0] ||
    null
  );
}

export async function discoverWallets() {
  return walletCore.discoverWallets() as Promise<WalletDescriptor[]>;
}

export async function getEip1193Provider() {
  await walletCore.discoverWallets();
  return walletCore.getEip1193Provider?.() || null;
}

export async function createWalletProvider() {
  const injectedProvider = await getEip1193Provider();
  if (!injectedProvider) {
    throw new Error("No compatible browser wallet was detected.");
  }
  return new ethers.BrowserProvider(injectedProvider);
}

export async function getConnectedWalletState() {
  const provider = await createWalletProvider();
  const network = await provider.getNetwork();
  const accounts = await provider.send("eth_accounts", []);
  const signer = accounts?.[0] ? await provider.getSigner() : null;

  return {
    provider,
    signer,
    chainId: Number(network.chainId),
  };
}

export async function connectPrimaryWallet() {
  const wallets = await discoverWallets();
  const selectedWallet = selectPrimaryWallet(wallets);
  if (!selectedWallet?.id) {
    throw new Error("No compatible browser wallet was detected.");
  }

  await walletCore.connect({ walletId: selectedWallet.id });
  const state = await getConnectedWalletState();
  if (!state.signer) {
    throw new Error("Wallet did not return an account.");
  }
  return state;
}

export async function switchWalletChain(config: ChainSwitchConfig) {
  const injectedProvider = await getEip1193Provider();
  if (!injectedProvider) {
    throw new Error("No compatible browser wallet was detected.");
  }
  await switchOrAddEthereumChain(injectedProvider, config);
}

export function subscribeWalletEvents(handler: WalletEventHandler) {
  return walletCore.subscribe(handler);
}
