export default function InfoTip({ text }: { text: string }) {
  return (
    <span className="infotip" tabIndex={0} aria-label={text}>
      i<span className="infotip-body" role="tooltip">{text}</span>
    </span>
  );
}
