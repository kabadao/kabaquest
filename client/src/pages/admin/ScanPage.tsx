import { useEffect, useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useLocation } from 'wouter';

export default function AdminScanPage() {
  const [address, setAddress] = useState('');
  const [, navigate] = useLocation();
  const videoRef = useRef<HTMLVideoElement|null>(null);
  const [cameraError, setCameraError] = useState<string>('');

  const handleNext = () => {
    const trimmed = address.trim();
    if (!trimmed) return;
    navigate(`/admin/distribute?wallet=${encodeURIComponent(trimmed)}`);
  };

  useEffect(() => {
    let controls: { stop: () => void } | null = null;
    (async () => {
      try {
        // 動的import（ビルド未導入でも動作を阻害しない）
        const zxing = await import('@zxing/browser');
        const codeReader = new zxing.BrowserMultiFormatReader();
        const preview = document.createElement('video');
        if (videoRef.current) {
          // 表示用に差し替え
          videoRef.current.srcObject = preview.srcObject as any;
        }
        controls = await codeReader.decodeFromVideoDevice(
          undefined,
          videoRef.current || undefined,
          (result, err) => {
            if (result) {
              const text = result.getText();
              // ウォレットアドレス（G... or C...）だけを対象とする
              const m = text.match(/\b[GC][A-Z0-9]{55}\b/);
              if (m) {
                setAddress(m[0]!);
                const maybeReset = (codeReader as unknown as { reset?: () => void }).reset;
                if (typeof maybeReset === 'function') {
                  maybeReset.call(codeReader);
                }
                controls?.stop();
                navigate(`/admin/distribute?wallet=${encodeURIComponent(m[0]!)}`);
              }
            }
          }
        );
      } catch (e) {
        setCameraError('カメラを初期化できませんでした（手入力をご利用ください）');
      }
    })();
    return () => {
      controls?.stop();
    };
  }, [navigate]);

  return (
    <Card className="max-w-lg mx-auto mt-10">
      <CardHeader>
        <CardTitle>Scan Wallet QR</CardTitle>
        <CardDescription>QR をスキャンするか、読み取りに失敗したら手入力してください</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md overflow-hidden bg-black aspect-video">
          <video ref={videoRef} autoPlay playsInline muted className="w-full h-full" />
        </div>
        {cameraError && <p className="text-sm text-destructive">{cameraError}</p>}
        <Input
          placeholder="G... or C..."
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className="font-mono"
        />
        <Button className="w-full" onClick={handleNext}>
          次へ（配布画面）
        </Button>
      </CardContent>
    </Card>
  );
}
