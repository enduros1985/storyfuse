import { useEffect, useRef, useState } from 'react';

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  time: string;
  isBot?: boolean;
  isSystem?: boolean;
}

interface ChatBoxProps {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  disabled?: boolean;
  title?: string;
}

export default function ChatBox({
  messages,
  onSend,
  disabled = false,
  title = 'chat.exe — Open Chaos',
}: ChatBoxProps) {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  function submit() {
    const clean = draft.trim();
    if (!clean || disabled) return;
    onSend(clean.slice(0, 160));
    setDraft('');
  }

  return (
    <div className="panel chat-panel" aria-label="Room Chat">
      <div className="panel-head">
        <h2>{title}</h2>
      </div>
      <div className="chat-feed" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="chat-empty">No messages yet. Start some chaos!</div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`chat-msg ${m.isBot ? 'bot' : ''} ${m.isSystem ? 'sys' : ''}`}
            >
              {m.isSystem ? (
                <span className="chat-sys-text">* {m.text}</span>
              ) : (
                <>
                  <div className="chat-meta">
                    <strong>{m.sender}{m.isBot ? ' [AI]' : ''}</strong>
                    <span>{m.time}</span>
                  </div>
                  <div className="chat-text">{m.text}</div>
                </>
              )}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>
      <div className="chat-input-row">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Say something..."
          maxLength={160}
          disabled={disabled}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button className="primary" onClick={submit} disabled={disabled || !draft.trim()}>
          Send
        </button>
      </div>
    </div>
  );
}
