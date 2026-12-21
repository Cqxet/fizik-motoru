/**
 * Parça uyumluluğu: yuva, gerektirme ve çakışma kuralları.
 *
 *  - Her parça aracın sahip olduğu bir yuvaya takılır.
 *  - Bir yuvaya aynı anda tek parça takılır; aynı parça iki kez takılamaz.
 *  - `requires` listesindeki her öğe (parça kimliği veya etiket) takılı başka
 *    bir parça tarafından karşılanmalı.
 *  - `conflicts` listesindeki hiçbir öğe takılı başka bir parçayla
 *    eşleşmemeli. Çakışma tek yönlü yazılsa da iki yönde denetlenir.
 * Bu kurallar oyun verisidir; fizik çekirdeği bunları görmez (R14).
 */
import type { PartDefinition } from '@ccs/vehicle-data';

export interface CompatibilityIssue {
  readonly partId: string;
  readonly message: string;
}

function matches(part: PartDefinition, key: string): boolean {
  return part.id === key || part.compatibility.tags.includes(key);
}

export function checkCompatibility(slots: readonly string[], parts: readonly PartDefinition[]): CompatibilityIssue[] {
  const issues: CompatibilityIssue[] = [];
  const slotSet = new Set(slots);
  const bySlot = new Map<string, PartDefinition>();
  const ids = new Set<string>();
  for (const p of parts) {
    if (ids.has(p.id)) issues.push({ partId: p.id, message: `${p.name}: aynı parça iki kez takılı` });
    ids.add(p.id);
    if (!slotSet.has(p.slot)) {
      issues.push({ partId: p.id, message: `${p.name}: araçta "${p.slot}" yuvası yok` });
      continue;
    }
    const other = bySlot.get(p.slot);
    if (other && other.id !== p.id) issues.push({ partId: p.id, message: `${p.name}: "${p.slot}" yuvasında zaten ${other.name} takılı` });
    else bySlot.set(p.slot, p);
  }
  for (const p of parts) {
    const others = parts.filter((o) => o !== p);
    for (const r of p.compatibility.requires) {
      if (!others.some((o) => matches(o, r))) issues.push({ partId: p.id, message: `${p.name}: "${r}" gerektiriyor, takılı değil` });
    }
    for (const c of p.compatibility.conflicts) {
      for (const o of others.filter((o) => matches(o, c))) {
        issues.push({ partId: p.id, message: `${p.name}: ${o.name} ile birlikte takılamaz ("${c}")` });
      }
    }
  }
  return issues;
}
