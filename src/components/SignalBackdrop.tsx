interface SignalBackdropProps {
  phase: string;
  pulseKey: number;
}

const DESKTOP_ICONS = [
  { label: 'My Computer', glyph: '💻' },
  { label: 'StoryFuse.exe', glyph: '📝' },
  { label: 'Bot_Pack.dll', glyph: '🤖' },
  { label: 'Transcript.txt', glyph: '📄' },
  { label: 'Network', glyph: '🌐' },
  { label: 'Recycle Bin', glyph: '🗑️' },
];

export default function SignalBackdrop(_props: SignalBackdropProps) {
  return (
    <div className="win95-desktop" aria-hidden="true">
      <div className="desktop-icons">
        {DESKTOP_ICONS.map((icon) => (
          <div className="desktop-icon" key={icon.label}>
            <div className="desktop-glyph">{icon.glyph}</div>
            <span>{icon.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
