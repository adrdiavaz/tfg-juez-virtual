import type { GroupOut } from '@/api/generated/model'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@/components/ui/combobox'
import { groupLabel } from '@/utils/labels'

type Props = {
  id: string
  groups: GroupOut[]
  value: number[]
  onChange: (ids: number[]) => void
}

export function GroupPicker({ id, groups, value, onChange }: Props) {
  const anchor = useComboboxAnchor()
  const selected = groups.filter((group) => value.includes(group.id))
  return (
    <Combobox
      multiple
      items={groups}
      value={selected}
      onValueChange={(next: GroupOut[]) => onChange(next.map((g) => g.id))}
      itemToStringLabel={groupLabel}
      isItemEqualToValue={(a: GroupOut, b: GroupOut) => a.id === b.id}
    >
      <ComboboxChips ref={anchor}>
        <ComboboxValue>
          {(chips: GroupOut[]) => (
            <>
              {chips.map((group) => (
                <ComboboxChip key={group.id} aria-label={groupLabel(group)}>
                  {groupLabel(group)}
                </ComboboxChip>
              ))}
              <ComboboxChipsInput id={id} placeholder="Añadir grupo…" />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>No hay grupos que coincidan.</ComboboxEmpty>
        <ComboboxList>
          {(group: GroupOut) => (
            <ComboboxItem key={group.id} value={group}>
              {groupLabel(group)}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
