/**
 * Parça uyumluluğu: yuva, gerektirme ve çakışma kuralları.
 *
 *  - Her parça aracın sahip olduğu bir yuvaya takılır.
 *  - Bir yuvaya aynı anda tek parça takılır; aynı parça iki kez takılamaz.
 *  - `requires` listesindeki her öğe (parça kimliği veya etiket) takılı başka
 *    bir parça tarafından karşılanmalı.
 *  - `conflicts` listesindeki hiçbir öğe takılı başka bir parçayla
 *    eşleşmemeli. Çakışma tek yönlü yazılsa da iki yönde denetlenir.
 *  - Aynı fizik parametresini iki parça birden değiştiremez (ör. iki ayrı
 *    yuvadaki parçanın ikisi de ön yayı değiştiriyorsa). Aksi hâlde sonuç
 *    takılma sırasına bağlı olurdu.
 * Bu kurallar oyun verisidir; fizik çekirdeği bunları görmez (R14).
 */
import type { PartDefinition, PartEffect } from '@ccs/vehicle-data';

/** Etkinin değiştirdiği fizik parametresi (aynı anahtarı iki parça değiştiremez); null: birikimli etki. */
function effectTarget(e: PartEffect): string | null {
  switch (e.kind) {
    case 'spring': case 'damper': case 'antiRollBar': case 'wheel': case 'tireCompound':
      return `${e.kind}:${e.axle}`;
    case 'finalDrive': case 'differential':
      return e.kind;
    case 'aeroElement': case 'notModeled':
      return null;
  }
}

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
  const targets = new Map<string, PartDefinition>();
  for (const p of parts) {
    for (const e of p.effects) {
      const t = effectTarget(e);
      if (t === null) continue;
      const other = targets.get(t);
      if (other && other !== p) issues.push({ partId: p.id, message: `${p.name}: ${other.name} ile aynı parametreyi (${t}) değiştiriyor` });
      else targets.set(t, p);
    }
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
