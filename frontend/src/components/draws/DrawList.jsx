import { ListChecks } from "lucide-react";
import { Panel } from "@/components/Panel";
import DrawRow from "@/components/draws/DrawRow";

const DrawList = ({ draws, onDelete }) => (
  <Panel testId="draw-list-section" title="Girilen Çekilişler & Havuz Eşleşmeleri" desc="Her çekilişin üretilen havuzdaki ID'si ve kısmi eşleşme sayıları" icon={ListChecks} delay={200}>
    {!draws.length ? (
      <p data-testid="draw-list-empty" className="text-sm text-slate-500 text-center py-8">Henüz çekiliş girilmedi</p>
    ) : (
      <ul className="space-y-3">{draws.map((d) => <DrawRow key={d.id} draw={d} onDelete={onDelete} />)}</ul>
    )}
  </Panel>
);

export default DrawList;
