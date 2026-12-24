import { describe, expect, it } from 'vitest';
import { OPENUI_CATALOG } from './openuiCatalog';

describe('OPENUI_CATALOG', () => {
  it('lists 70 numbered interactions with unique ids and valid metadata', () => {
    expect(OPENUI_CATALOG).toHaveLength(70);
    expect(OPENUI_CATALOG.map((i) => i.no)).toEqual(Array.from({ length: 70 }, (_, i) => i + 1));
    expect(new Set(OPENUI_CATALOG.map((i) => i.openuiId)).size).toBe(70);
    for (const item of OPENUI_CATALOG) {
      expect(item.app.length).toBeGreaterThan(0);
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(0);
      expect(item.uiType.length).toBeGreaterThan(0);
      expect(item.usageIdea.length).toBeGreaterThan(0);
      expect(['Yüksek', 'Orta', 'Düşük']).toContain(item.priority);
      expect(item.durationSec).toBeGreaterThan(0);
    }
  });
});
