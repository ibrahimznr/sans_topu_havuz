// Sade metin biçimi: "## " başlık, "- " madde, boş satır paragraf. HTML yorumlanmaz.
const RichText = ({ text }) => {
  const blocks = [];
  for (const raw of (text || "").split("\n")) {
    const line = raw.trim();
    const last = blocks[blocks.length - 1];
    if (!line) blocks.push({ type: "gap" });
    else if (line.startsWith("## ")) blocks.push({ type: "h", text: line.slice(3) });
    else if (line.startsWith("- ")) {
      if (last?.type === "ul") last.items.push(line.slice(2)); else blocks.push({ type: "ul", items: [line.slice(2)] });
    } else if (last?.type === "p") last.text += `\n${line}`;
    else blocks.push({ type: "p", text: line });
  }
  return (
    <div className="space-y-3 text-sm sm:text-base leading-relaxed text-slate-300 break-words">
      {blocks.map((b, i) => (b.type === "h" ? <h2 key={i} className="pt-3 font-display text-lg font-bold text-slate-50">{b.text}</h2>
        : b.type === "ul" ? <ul key={i} className="list-disc pl-5 space-y-1">{b.items.map((x, j) => <li key={j}>{x}</li>)}</ul>
          : b.type === "p" ? <p key={i} className="whitespace-pre-line">{b.text}</p> : null))}
    </div>
  );
};

export default RichText;
