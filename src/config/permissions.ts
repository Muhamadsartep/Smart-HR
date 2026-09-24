import { PAGE_REGISTRY } from './pages';

// Map of manually added actions that we can't derive from pages
const ACTIONS_REGISTRY = [
  { key: 'action:staff:create', labelKu: 'زیادکردنی کارمەند', group: 'چاودێری کارمەندان' },
  { key: 'action:staff:delete', labelKu: 'سڕینەوەی کارمەند (کردار)', group: 'چاودێری کارمەندان' },
  { key: 'action:attendance:view_team', labelKu: 'بینینی ئامادەبوونی کارمەندان', group: 'کارپێکردنەکان' },
  { key: 'action:attendance:edit', labelKu: 'دەستکاری ئامادەبوون (کردار)', group: 'کارپێکردنەکان' },
  { key: 'action:leave:view_department', labelKu: 'بینینی مۆڵەتی بەش', group: 'مۆڵەتەکان' },
  { key: 'action:leave:approve_head', labelKu: 'پەسەندکردنی مۆڵەت (سەرۆک بەش)', group: 'مۆڵەتەکان' },
  { key: 'action:leave:approve_hr', labelKu: 'پەسەندکردنی مۆڵەت (HR)', group: 'مۆڵەتەکان' },
  { key: 'action:payroll:edit', labelKu: 'دەستکاری مووچە (کردار)', group: 'دارایی' },
  { key: 'action:roles:manage', labelKu: 'گۆڕینی دەسەڵاتەکان (کردار)', group: 'سیستەم' },
  { key: 'action:fleet:create', labelKu: 'زیادکردنی ئۆتۆمبێل (کردار)', group: 'کارپێکردنەکان' },
  { key: 'action:fleet:edit', labelKu: 'دەستکاری ئۆتۆمبێل (کردار)', group: 'کارپێکردنەکان' },
  { key: 'view:attendance', labelKu: 'بینینی بەسمە', group: 'کارپێکردنەکان' },
  { key: 'action:inventory:read', labelKu: 'بینینی جەرد', group: 'جەرد' },
  { key: 'action:inventory:create', labelKu: 'زیادکردنی جەرد', group: 'جەرد' },
  { key: 'action:inventory:update', labelKu: 'دەستکاری جەرد', group: 'جەرد' },
  { key: 'action:inventory:delete', labelKu: 'سڕینەوەی جەرد', group: 'جەرد' },
];

/**
 * Dynamically builds the permission groups by scanning the PAGE_REGISTRY
 * and appending static action features.
 */
export function getDynamicPermissions() {
  const groupsMap = new Map<string, { key: string; labelKu: string }[]>();

  // Ensure groups are ordered based on some preferred order (optional, but good for UI)
  const groupOrder = ['گشتی', 'چاودێری کارمەندان', 'کارپێکردنەکان', 'مۆڵەتەکان', 'دارایی', 'ئامار و ڕاپۆرت', 'جەرد', 'سیستەم'];
  groupOrder.forEach(g => groupsMap.set(g, []));

  // 1. Add all dynamic pages from PAGE_REGISTRY
  PAGE_REGISTRY.forEach(page => {
    if (!groupsMap.has(page.group)) {
      groupsMap.set(page.group, []);
    }
    groupsMap.get(page.group)!.push({
      key: `page:${page.key}`,
      labelKu: page.labelKu,
    });
  });

  // 2. Add explicit actions
  ACTIONS_REGISTRY.forEach(action => {
    if (!groupsMap.has(action.group)) {
      groupsMap.set(action.group, []);
    }
    groupsMap.get(action.group)!.push({
      key: action.key,
      labelKu: action.labelKu,
    });
  });

  // Map to the required array format, filtering out empty groups
  return Array.from(groupsMap.entries())
    .filter(([_, items]) => items.length > 0)
    .map(([group, items]) => ({ group, items }));
}

/**
 * Returns a flat array of all possible permission keys.
 */
export const getAllDynamicPermissionKeys = () => {
  return getDynamicPermissions().flatMap(g => g.items.map(i => i.key));
};
