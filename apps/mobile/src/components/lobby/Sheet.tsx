import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { T } from '@/components/ui';
import { C, R } from '@/lib/theme';

/** A bottom sheet over a dimmed screen; tap outside or the system back to close. */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(11,27,63,0.4)' }} />
      <View style={{ backgroundColor: C.white, borderTopLeftRadius: R.panel, borderTopRightRadius: R.panel, paddingTop: 10, paddingBottom: 28, maxHeight: '80%' }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 12 }} />
        <T size={17} w={700} a11y="header" style={{ paddingHorizontal: 20, marginBottom: 8 }}>{title}</T>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>{children}</ScrollView>
      </View>
    </Modal>
  );
}
