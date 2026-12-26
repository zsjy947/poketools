/* 宝可梦详情页：形态切换条（地区详情与全国详情共用） */
import { PokeImg } from "../../components/pokedex";
import { formDisplayName } from "../../components/format";

export function FormStrip({
  forms,
  activeId,
  onSelect,
}: {
  forms: any[];
  activeId: number | null;
  onSelect: (fid: number) => void;
}): JSX.Element | null {
  if (!forms || forms.length <= 1) return null;
  return (
    <div className="form-strip">
      {forms.map((f: any) => (
        <div
          key={f.id}
          className={"form-chip" + (f.id === activeId ? " active" : "")}
          onClick={() => onSelect(f.id)}
        >
          <PokeImg formId={f.id} size={52} />
          {!f.is_default && <span className="fname">{formDisplayName(f)}</span>}
        </div>
      ))}
    </div>
  );
}
