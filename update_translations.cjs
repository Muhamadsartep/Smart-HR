const fs = require('fs');
let c = fs.readFileSync('src/i18n/translations.ts', 'utf8');

c = c.replace(/departments: "دابەشەکان"/, 'departments: "بەشەکان"');
c = c.replace(/staffCapacity: "گنجایشی ستاف"/, 'staffCapacity: "توانای ستاف"');

if (!c.includes('departmentSingle:')) {
  c = c.replace(/departments: "بەشەکان",/, 'departments: "بەشەکان",\n    departmentSingle: "بەش",');
  c = c.replace(/departments: "Divisions",/, 'departments: "Divisions",\n    departmentSingle: "Division",');
}

fs.writeFileSync('src/i18n/translations.ts', c, 'utf8');
console.log('done');
