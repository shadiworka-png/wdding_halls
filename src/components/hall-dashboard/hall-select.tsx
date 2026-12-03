import { NativeSelect } from "@/components/ui/native-select";

/** Hall picker for GET filter forms; "" means all halls when allowed. */
export function HallSelect({
  id,
  name = "hall",
  halls,
  value,
  allLabel,
}: {
  id: string;
  name?: string;
  halls: { id: string; name: string }[];
  value?: string;
  allLabel?: string;
}) {
  return (
    <NativeSelect id={id} name={name} defaultValue={value ?? ""}>
      {allLabel && <option value="">{allLabel}</option>}
      {halls.map((h) => (
        <option key={h.id} value={h.id}>
          {h.name}
        </option>
      ))}
    </NativeSelect>
  );
}
