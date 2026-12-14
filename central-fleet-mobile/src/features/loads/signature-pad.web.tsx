import { useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, Button } from '../../components/ui';
import { t } from '../../i18n';
type SignatureProps = { onChange(value: string | null): void; disabled?: boolean };
export default function SignaturePad({ onChange, disabled = false }: SignatureProps) {
  const canvas = useRef<HTMLCanvasElement>(null); const drawing = useRef(false); const [ink, setInk] = useState(false);
  return <View style={{ gap: 12 }}><AppText tone="muted">{t('Receiver signs below with a finger or pointer')}</AppText>
    <canvas ref={canvas} width={600} height={320} aria-label={t('Receiver signature pad')} data-testid="receiver-signature" style={{ width: '100%', height: 180, background: '#fff', border: '1.5px dashed #8b95a7', borderRadius: 12, touchAction: 'none' }}
      onPointerDown={event => {
        if (disabled) return; const context = event.currentTarget.getContext('2d'); if (!context) return;
        const rect = event.currentTarget.getBoundingClientRect(); event.currentTarget.setPointerCapture(event.pointerId); drawing.current = true; onChange(null);
        context.strokeStyle = '#111'; context.lineWidth = 4; context.lineCap = 'round'; context.lineJoin = 'round'; context.beginPath(); context.moveTo((event.clientX - rect.left) * 600 / rect.width, (event.clientY - rect.top) * 320 / rect.height);
      }}
      onPointerMove={event => {
        if (!drawing.current || disabled) return; const context = event.currentTarget.getContext('2d'); const rect = event.currentTarget.getBoundingClientRect();
        context?.lineTo((event.clientX - rect.left) * 600 / rect.width, (event.clientY - rect.top) * 320 / rect.height); context?.stroke(); setInk(true);
      }} onPointerUp={() => { drawing.current = false; }} onPointerCancel={() => { drawing.current = false; }} />
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button compact title={t('Clear signature')} variant="ghost" icon="close" disabled={disabled || !ink} onPress={() => { canvas.current?.getContext('2d')?.clearRect(0, 0, 600, 320); setInk(false); onChange(null); }} style={{ flex: 1 }} />
      <Button compact title={t('Use signature')} icon="checkmark" disabled={!ink || disabled} onPress={() => { if (canvas.current) onChange(canvas.current.toDataURL('image/png')); }} style={{ flex: 1 }} />
    </View>
  </View>;
}
