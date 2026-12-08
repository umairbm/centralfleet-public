import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { labels, locale, setLanguage, t, tc, tn } from '../src/i18n';
import { fr } from '../src/i18n/fr';
import { formatDay, relativeDay, timeAgo } from '../src/lib/format';
import { moneyCad } from '../src/api/customer';
import { vehicleTypeLabel } from '../src/api/carrier';

// Every English text the code passes to t()/tn()/tc(), lists through labels(), shows from fixed { label }
// lists, or keeps in the order-action dialog table: each needs French in src/i18n/fr.ts.
function englishTexts() {
  const root = join(__dirname, '..', 'src');
  const keys = new Map<string, string>();
  const keep = (text: string, file: string) => { if (!keys.has(text)) keys.set(text, file); };
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'i18n') walk(full); continue; }
      if (!/\.tsx?$/.test(entry.name)) continue;
      const file = relative(root, full);
      const source = ts.createSourceFile(full, readFileSync(full, 'utf8'), ts.ScriptTarget.Latest, true, entry.name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const literal = (node: ts.Node | undefined) => node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null;
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          const name = node.expression.text;
          const args = name === 't' || name === 'tr' ? [node.arguments[0]] : name === 'tn' ? [node.arguments[1], node.arguments[2]] : name === 'tc' ? [node.arguments[1]] : [];
          for (const arg of args) { const text = literal(arg); if (text !== null) keep(text, file); }
          if (name === 'labels' && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0]))
            for (const property of node.arguments[0].properties) if (ts.isPropertyAssignment(property)) { const text = literal(property.initializer); if (text) keep(text, file); }
        }
        if (ts.isPropertyAssignment(node) && node.name.getText(source) === 'label') { const text = literal(node.initializer); if (text && /[A-Za-z]/.test(text)) keep(text, file); }
        // Fixed text tables: strings in arrays (steps) and in title/message/hint/group properties.
        if (ts.isVariableDeclaration(node) && ['DIALOG', 'loadStages', 'EXCEPTION_PLAYBOOKS', 'REASSIGN_STEPS', 'REASSIGN_CHOICE', 'EXCEPTION_TYPE_GROUPS'].includes(node.name.getText(source)) && node.initializer) {
          const inner = (child: ts.Node) => {
            const text = literal(child);
            if (text && (ts.isArrayLiteralExpression(child.parent) || (ts.isPropertyAssignment(child.parent) && ['title', 'message', 'hint', 'group'].includes(child.parent.name.getText(source))))) keep(text, file);
            ts.forEachChild(child, inner);
          };
          inner(node.initializer);
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  };
  walk(root);
  return keys;
}

test('every English text in the app has Canadian French', () => {
  const keys = englishTexts();
  assert.ok(keys.size > 1000, `found ${keys.size} texts; the scan is broken`);
  const missing = [...keys].filter(([text]) => fr[text] === undefined).map(([text, file]) => `${file}: ${text}`);
  assert.deepEqual(missing, [], 'add these to src/i18n/fr.ts');
});

test('French keeps every placeholder of the English text', () => {
  const holes = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join(' ');
  const wrong = Object.entries(fr).filter(([en, french]) => holes(en.replace(/^[a-z]+\|/, '')) !== holes(french)).map(([en]) => en);
  assert.deepEqual(wrong, []);
});

test('language switch: text, counts, fixed labels, context words, dates and money', () => {
  try {
    assert.equal(t('Sign in'), 'Sign in');
    assert.equal(tn(1, '{0} order', '{0} orders'), '1 order');
    assert.equal(tn(0, '{0} order', '{0} orders'), '0 orders');
    assert.equal(vehicleTypeLabel.pickup, 'Pickup');
    assert.equal(locale(), 'en-CA');
    assert.equal(relativeDay('2026-12-08', '2026-12-08'), 'Today');

    setLanguage('fr');
    assert.equal(t('Sign in'), 'Se connecter');
    assert.equal(t('Not a text the app has'), 'Not a text the app has', 'unknown text stays English');
    assert.equal(t('Invoice {0}', ['INV-1']), 'Facture INV-1');
    assert.equal(tn(0, '{0} order', '{0} orders'), '0 commande', 'French: 0 and 1 are singular');
    assert.equal(tn(1, '{0} order', '{0} orders'), '1 commande');
    assert.equal(tn(3, '{0} order', '{0} orders'), '3 commandes');
    assert.equal(vehicleTypeLabel.pickup, 'Camionnette', 'a table built at start-up follows the switch');
    assert.equal(t('Pickup'), 'Cueillette');
    assert.equal(tc('action', 'Open'), 'Ouvrir');
    assert.equal(tc('nowhere', 'Sign in'), 'Se connecter', 'no context entry: the plain translation');
    assert.deepEqual(Object.keys(labels({ a: 'Late' })), ['a']);
    assert.equal(locale(), 'fr-CA');
    assert.equal(relativeDay('2026-12-08', '2026-12-08'), 'Aujourd’hui');
    assert.equal(timeAgo('2026-12-08T10:00:00Z', Date.parse('2026-12-08T10:05:00Z')), 'il y a 5 min');
    assert.equal(timeAgo('2026-12-07T10:00:00Z', Date.parse('2026-12-08T10:00:00Z')), 'il y a 1 jour');
    assert.match(formatDay('2026-12-02', '2026-12-08') ?? '', /déc/);
    assert.match(moneyCad(1234.5).replace(/\s/g, ' '), /^1 234,50 \$$/);
  } finally { setLanguage('en'); }
  assert.equal(t('Sign in'), 'Sign in');
});
