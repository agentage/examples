import { useState } from 'react';
import { PanelTab, useAppHost, useAppShell, useAppState } from '@agentage/extension/app';
import { Button } from '@agentage/components/button';
import { Input } from '@agentage/components/input';
import { Label } from '@agentage/components/label';
import { PageHeader } from '@agentage/components/page-header';

interface Echo {
  msg: string;
}

const usePing = (api: <T>(path: string) => Promise<T>) => {
  const [pong, setPong] = useState('');
  const ping = async () => {
    try {
      setPong(`pong ${(await api<Echo>('/echo?msg=hi')).msg}`);
    } catch (err) {
      setPong(String((err as { code?: string }).code ?? err));
    }
  };
  return [pong, ping] as const;
};

// The probe app: one of each hook and a PanelTab, through @agentage/extension/app only (S1.2.2 row 11).
export default function App() {
  const { api, user, scopes } = useAppHost();
  const { notify, openTab } = useAppShell();
  const [draft, setDraft] = useAppState('draft', '');
  const [pong, ping] = usePing(api);
  return (
    <section className="flex max-w-xl flex-col gap-4 p-6">
      <PageHeader variant="detail" title="Probe" className="pt-0" />
      <p>User {user?.name ?? user?.email ?? 'none'}</p>
      <p>Scopes {scopes.join(',')}</p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="probe-draft">Draft</Label>
        <Input id="probe-draft" value={draft} onChange={(e) => setDraft(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <Button onClick={() => void ping()}>Ping</Button>
        <Button variant="secondary" onClick={() => notify({ text: 'Notified', kind: 'info' })}>
          Notify
        </Button>
        <Button variant="outline" onClick={() => openTab('details')}>
          Details
        </Button>
      </div>
      <p aria-live="polite" className="min-h-6">
        {pong}
      </p>
      <PanelTab type="details">{() => <p className="p-4">probe details</p>}</PanelTab>
    </section>
  );
}
