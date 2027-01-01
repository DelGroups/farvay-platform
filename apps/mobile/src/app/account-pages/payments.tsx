import { Note, Screen, T, TopBar } from '@/components/ui';
import { C } from '@/lib/theme';

/** How paying works: every payment on the payment provider's secure page (ADR 0002). The app and Ride2Room keep no card. */
export default function Payments() {
  return (
    <Screen header={<TopBar title="Payment methods" />}>
      <T size={24} w={700} a11y="header">Your cards stay with the bank</T>
      <T size={15} color={C.muted}>Each time you pay, the payment provider’s secure page opens. You type the card there, never in the app, and Ride2Room never sees or keeps it.</T>
      <T size={15} color={C.muted}>Some hotel rooms and rides can be paid on the spot instead. The booking says so before you choose.</T>
      <Note>Refunds go back to the card you paid with. Vouchers will be listed here once they can be used in the app.</Note>
    </Screen>
  );
}
