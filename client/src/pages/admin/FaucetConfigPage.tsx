import { useState } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { setFaucetConfig, removeFaucetConfig } from '@/lib/kasApi';

export default function FaucetConfigPage() {
  const defaultEventId = (import.meta.env.VITE_DEFAULT_EVENT_ID as string | undefined) || '';
  const [eventId, setEventId] = useState<string>(defaultEventId);
  const [amountKas, setAmountKas] = useState<string>('30.0000000');
  const [cooldownSecs, setCooldownSecs] = useState<string>('86400');
  const [enabled, setEnabled] = useState<boolean>(true);
  const [message, setMessage] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async () => {
    setBusy(true); setMessage(''); setError('');
    try {
      const res = await setFaucetConfig({ eventId, amountKas, cooldownSecs: Number(cooldownSecs), enabled });
      setMessage(`登録成功: txHash=${res.txHash ?? 'n/a'}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  };

  const onRemove = async () => {
    setBusy(true); setMessage(''); setError('');
    try {
      const res = await removeFaucetConfig({ eventId });
      setMessage(`削除成功: txHash=${res.txHash ?? 'n/a'}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="max-w-xl mx-auto mt-10">
      <CardHeader>
        <CardTitle>Faucet 設定</CardTitle>
        <CardDescription>is_admin のみ実行可能。イベントUUID / 金額(KAS) / クールダウン(秒) / 有効化を指定します。</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <label className="text-sm">Event ID (UUID)</label>
          <Input value={eventId} onChange={(e) => setEventId(e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
          {!eventId && defaultEventId && (
            <p className="text-xs text-muted-foreground">
              デフォルト: <button className="underline" onClick={() => setEventId(defaultEventId)} type="button">{defaultEventId}</button>
            </p>
          )}
        </div>
        <div className="space-y-2">
          <label className="text-sm">Amount (KAS)</label>
          <Input value={amountKas} onChange={(e) => setAmountKas(e.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm">Cooldown (secs)</label>
          <Input value={cooldownSecs} onChange={(e) => setCooldownSecs(e.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm">Enabled</label>
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        </div>

        {message && <p className="text-sm text-green-600">{message}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex gap-2">
          <Button className="flex-1" onClick={onSubmit} disabled={busy}>登録/更新</Button>
          <Button variant="outline" className="flex-1" onClick={onRemove} disabled={busy}>削除</Button>
        </div>
      </CardContent>
    </Card>
  );
}
