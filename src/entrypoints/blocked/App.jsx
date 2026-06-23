import { useState, useEffect } from 'preact/hooks';
import { sendMessage } from '../../hooks/useMessage.js';
import { getData } from '../../lib/storage.js';
import { BlockedState } from './components/BlockedState.jsx';
import { EscapeMenu } from './components/EscapeMenu.jsx';
import { PassphraseChallenge } from './components/PassphraseChallenge.jsx';
import { CooldownTimer } from './components/CooldownTimer.jsx';

export function App() {
  const params = new URLSearchParams(window.location.search);
  const domain = params.get('domain') || 'this site';
  const scheduleName = params.get('schedule') || 'your schedule';

  const [view, setView] = useState('blocked');
  const [settings, setSettings] = useState({});
  const [pendingAction, setPendingAction] = useState(null);

  useEffect(() => {
    sendMessage('getSettings').then(resp => {
      if (resp && resp.settings) setSettings(resp.settings);
    });
  }, []);

  function handleEscapeAction(action) {
    if (settings.frictionLevel === 'none' || (!settings.passphrase && settings.frictionLevel !== 'wait')) {
      executeAction(action);
      return;
    }
    if (settings.frictionLevel === 'wait') {
      setPendingAction(action);
      setView('cooldown-wait');
      return;
    }
    setPendingAction(action);
    setView('passphrase');
  }

  function executeAction(action) {
    if (action === 'snooze') {
      sendMessage('snooze', { domain }).then(resp => {
        if (resp && resp.success) window.location.href = 'https://' + domain;
      });
    } else if (action === 'allow') {
      sendMessage('allowPermanently', { domain }).then(resp => {
        if (resp && resp.success) window.location.href = 'https://' + domain;
      });
    } else if (action === 'endEarly') {
      setView('cooldown-end');
    }
  }

  function handlePassphraseMatch() {
    if (pendingAction) executeAction(pendingAction);
    setPendingAction(null);
  }

  function handleCooldownComplete() {
    if (view === 'cooldown-wait') {
      executeAction(pendingAction);
    } else {
      sendMessage('endBlockEarly', { domain }).then(resp => {
        if (resp && resp.success) window.location.href = 'https://' + domain;
      });
    }
  }

  switch (view) {
    case 'blocked':
      return <BlockedState domain={domain} scheduleName={scheduleName} onEscape={() => setView('escape')} />;
    case 'escape':
      return <EscapeMenu domain={domain} scheduleName={scheduleName} onAction={handleEscapeAction} onBack={() => setView('blocked')} />;
    case 'passphrase':
      return <PassphraseChallenge passphrase={settings.passphrase} onMatch={handlePassphraseMatch} onCancel={() => { setView('escape'); setPendingAction(null); }} />;
    case 'cooldown-wait':
      return <CooldownTimer duration={5} description="Take a moment to reconsider before continuing." onComplete={handleCooldownComplete} onCancel={() => { setView('escape'); setPendingAction(null); }} />;
    case 'cooldown-end':
      return <CooldownTimer duration={settings.cooldownSeconds || 30} description={`This will end the "${scheduleName}" block until its next scheduled window.`} onComplete={handleCooldownComplete} onCancel={() => setView('escape')} />;
    default:
      return null;
  }
}
