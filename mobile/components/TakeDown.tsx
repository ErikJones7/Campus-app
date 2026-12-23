import { useState } from 'react';
import { friendlyError } from '@/lib/errors';
import { hideItem, type TargetType } from '@/lib/moderation';
import { Confirm } from './ui';

// Moderators: ask, then take one item down. It can be put back under Moderation > History.
export function TakeDown({ visible, type, id, onClose, onDone }: { visible: boolean; type: TargetType; id: string; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  async function run() {
    const { error: e } = await hideItem({ target_type: type, target_id: id });
    if (e) return setError(friendlyError(e));
    onClose();
    onDone();
  }
  return (
    <Confirm
      visible={visible}
      title={`Take down this ${type}?`}
      body={error ?? 'Other students stop seeing it, and the person who shared it is told it broke the Community Guidelines. You can put it back under Moderation, History.'}
      confirmLabel="Take down"
      destructive
      onCancel={() => { setError(null); onClose(); }}
      onConfirm={run}
    />
  );
}
