// Editorial rewrite of the MetaMask Snap guide. The wiki content lives in the external
// ZecHub/zechub repo, so this restructures the text here while reusing the page's own
// screenshots (taken, in order, from the fetched markdown). If the source no longer has the
// expected six screenshots, the original markdown is returned untouched.
// Updated Dec 8, 2026: the Snaps Directory lists only npm:@zcashcommunitygrants/webzjs-zcash-snap ("Zcash WebZjs
// Wallet", website webzjs.red.dev); the chainsafe directory URL is a 404, and webzjs.chainsafe.dev asks for
// npm:@chainsafe/webzjs-zcash-snap, which MetaMask refuses ("The snap is not on the allowlist"). MetaMask's Add
// network form needs an EVM chain ID, so https://zjs.zec.rocks fails ("Could not fetch chain ID") and that step is gone.
const IMG = /!\[[^\]]*\]\(\s*([^)\s]+)[^)]*\)/g;

export function rewriteMetamaskSnap(original: string): string {
  const imgs = [...original.matchAll(IMG)].map((m) => m[1]);
  // Older sources carry a seventh screenshot, MetaMask's Add network form (second image); it is not used.
  if (imgs.length === 7) imgs.splice(1, 1);
  if (imgs.length !== 6) return original;
  const [install, connect, summary, fund, transfer, components] = imgs;
  const shot = (src: string, alt: string) => `![${alt}](${src})`;

  return `# MetaMask Zcash Snap Integration Guide

Use private, shielded ZEC from inside MetaMask. The Zcash Snap, built by ChainSafe, audited by Hacken and listed in the official MetaMask Snaps Directory, adds Zcash accounts to your existing wallet. You do not need any separate Zcash software.

<div>
<iframe src="https://www.youtube.com/embed/UJh9Ilkohdw" title="How to use ZEC on Metamask"></iframe>
</div>

## Before you start

- **MetaMask on desktop.** The extension for Chrome, Edge or Firefox, with the [latest version](https://chromewebstore.google.com/detail/metamask/nkbihfbeogaeaoehlefnkodbefgpgknn?hl=en) so Snaps are supported.
- **A backed-up recovery phrase.** The Snap derives your Zcash keys from your MetaMask account.
- **A stable connection.** The wallet needs to sync with the Zcash network.
- **Funds.** ETH to swap for ZEC, or ZEC withdrawn from an exchange.

> **Protect your recovery phrase.** It controls both your ETH and your ZEC.

## 1. Install the Zcash Snap

1. Open the [MetaMask Snaps Directory](https://snaps.metamask.io/snap/npm/zcashcommunitygrants/webzjs-zcash-snap/).
2. Find **Zcash WebZjs Wallet**, published by Zcash Community Grants.
3. Click **Add to MetaMask**.
4. Review and approve the permissions: **Manage Zcash accounts** and **Store data on your device**.

${shot(install, "Installing the Zcash Snap from the MetaMask Snaps Directory")}

## 2. No network to add

You do not need to add a Zcash network in MetaMask. The **Add network** form only accepts Ethereum-style (EVM) RPC endpoints and asks each one for a chain ID. Zcash has neither, so a Zcash server is rejected with "Could not fetch chain ID. Is your RPC URL correct?". The Snap and the WebZjs wallet connect to Zcash on their own.

The WebZjs wallet reaches Zcash through \`https://zjs.zec.rocks/mainnet\`, a WebZjs-compatible (gRPC-web) lightwalletd server run by zec.rocks (@emersonian). For testnet, use \`https://zjs.zec.rocks/testnet\`. If you host the WebZjs web wallet yourself, set this value as \`LIGHTWALLETD_PROXY\`.

## 3. Connect to the WebZjs wallet

1. Go to [webzjs.red.dev](https://webzjs.red.dev), the wallet site listed for this Snap in the MetaMask Snaps Directory. The older webzjs.chainsafe.dev site asks for a different Snap that MetaMask refuses to install ("The snap is not on the allowlist").
2. Click **Connect MetaMask Snap**.

${shot(connect, "WebZjs wallet connection screen")}

3. Approve the connection in MetaMask.
4. Review your account summary, which shows your Unified Address and your Transparent address.
5. Wait for synchronization to complete before you use the wallet.

${shot(summary, "Account summary with Unified and Transparent addresses")}

## 4. Fund your wallet

- **Swap ETH for ZEC.** Use a service such as LeoDex and send the ZEC to your shielded address.
- **Withdraw from an exchange.** Send the ZEC you bought to your WebZjs shielded address.

${shot(fund, "Swapping ETH for ZEC with LeoDex")}

> **Stay shielded.** Use your shielded address for full privacy.

## 5. Send and receive ZEC

1. In WebZjs, open **Transfer Balance**.
2. Enter the **shielded recipient address** and the **amount**.

${shot(transfer, "Transfer Balance screen in WebZjs")}

3. Confirm the transaction by signing it in MetaMask.

Received funds appear in WebZjs once the transaction is confirmed.

## 6. Verify and troubleshoot

MetaMask does not list ZEC directly, so check **WebZjs** for your updated balance. If something goes wrong:

- Confirm that you installed the official Snap, **Zcash WebZjs Wallet** from the MetaMask Snaps Directory.
- Check that the address format is correct.
- Reconnect with **Connect Snap** if needed.

> **Security tip.** Only install the audited Zcash WebZjs Wallet Snap from the MetaMask Snaps Directory, and review its permissions before you approve them.

## 7. Check your address components

1. Open the **Receive** section. Your Unified Address is shown by default.
2. Copy it and paste it into the search bar of [ZecBlock](https://zecblock.com).
3. The explorer lists every component of the Unified Address: the **Orchard**, **Sapling** and **Transparent** addresses.

${shot(components, "Unified Address components in the block explorer")}

## Good to know

- Shielded proofs can take a little time. WebAssembly runs the computation in your browser.
- Recovery is simple: install MetaMask and the Snap, then import your existing seed phrase.
- The Snap defaults to shielded ZEC. Transparent addresses are not its focus.
- Use [zecblock.com](https://zecblock.com) to confirm transactions.
`;
}
