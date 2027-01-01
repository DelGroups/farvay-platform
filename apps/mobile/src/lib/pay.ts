import * as WebBrowser from 'expo-web-browser';

/**
 * Payment goes through the payment provider's hosted page (ADR 0002): card data never touches the app or our servers.
 * The page opens in the phone's secure browser sheet; when it closes, the caller reads the booking again.
 */
export async function openPayment(continueUrl: string): Promise<void> {
  if (!/^https?:\/\//.test(continueUrl)) throw new Error('The payment link is not valid.');
  await WebBrowser.openAuthSessionAsync(continueUrl, 'ride2room://paid');
}
