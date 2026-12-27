'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const EXPECTED_API_ID = 'AKfycbwaKqM805cY8ucN1Ed-fENL6nURnE8CmvprRtTcVhwT5iE8GvICoXHMIdggnQqfmt4rpQ';

const berkasPublik = [
  'README.md',
  'docs/index.html',
  'docs/assets/style.css',
  'docs/assets/common.js',
  'docs/assets/portal.js',
  'docs/assets/admin.js',
];

const polaNip = /\b\d{18}\b/;
const polaRahasia = /(simpelBDK@2026|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|GOCSPX-[A-Za-z0-9_-]{10,}|BEGIN (RSA |EC )?PRIVATE KEY)/i;

for (const f of berkasPublik) {
  const full = path.join(root, f);
  assert.ok(fs.existsSync(full), 'Berkas wajib belum ada: ' + f);
  const isi = fs.readFileSync(full, 'utf8');
  assert.ok(!polaNip.test(isi), 'PRIVASI GAGAL: ditemukan NIP 18 digit di ' + f);
  assert.ok(!polaRahasia.test(isi), 'KEAMANAN GAGAL: ditemukan password/token rahasia di ' + f);
  assert.ok(!isi.includes('linktr.ee'), 'Tautan linktr.ee masih ada di ' + f);
  assert.ok(!isi.includes('<?!=') && !isi.includes('&lt;?!='), 'Sisa tag template Apps Script ditemukan di ' + f);
}

assert.ok(fs.existsSync(path.join(root, 'docs/.nojekyll')), 'docs/.nojekyll wajib ada');
assert.ok(fs.existsSync(path.join(root, 'docs/assets/logo-simpel.png')), 'docs/assets/logo-simpel.png wajib ada secara lokal');

const html = fs.readFileSync(path.join(root, 'docs/index.html'), 'utf8');
assert.ok(html.includes('<html lang="id"'), 'html lang="id" wajib ada');
assert.ok(html.includes(EXPECTED_API_ID), 'SIMPEL_API_URL wajib mengarah ke Web App aktif persediaanbdkbandung');
const riffCount = (html.match(/https:\/\/riffworks\.my\.id\//g) || []).length;
assert.ok(riffCount >= 2, 'Footer Portal dan Admin wajib mengarah ke https://riffworks.my.id/ (ditemukan ' + riffCount + ')');
assert.ok(html.includes('assets/logo-simpel.png'), 'Logo SIMPEL wajib dimuat dari aset lokal assets/logo-simpel.png');
assert.ok(!html.includes('i.ibb.co.com'), 'Tidak boleh lagi bergantung pada host logo eksternal i.ibb.co.com');
assert.ok(!/user-scalable\s*=\s*no|maximum-scale\s*=\s*1\b/i.test(html), 'Viewport tidak boleh mengunci zoom');

const css = fs.readFileSync(path.join(root, 'docs/assets/style.css'), 'utf8');
assert.ok(!/^\s*<style/i.test(css) && !/<\/style>\s*$/i.test(css), 'style.css tidak boleh dibungkus tag <style>');
assert.ok(css.includes('.panel:has(.ts-wrapper.dropdown-active)'), 'style.css wajib mengangkat stacking context .panel saat TomSelect aktif');

for (const jf of ['docs/assets/common.js', 'docs/assets/portal.js', 'docs/assets/admin.js']) {
  const js = fs.readFileSync(path.join(root, jf), 'utf8');
  assert.ok(!/^\s*<script/i.test(js) && !/<\/script>\s*$/i.test(js), jf + ' tidak boleh dibungkus tag <script>');
}

const commonJs = fs.readFileSync(path.join(root, 'docs/assets/common.js'), 'utf8');
assert.ok(commonJs.includes('window.SIMPEL_API_URL'), 'common.js wajib membaca window.SIMPEL_API_URL');
assert.ok(commonJs.includes('fetch('), 'common.js wajib menggunakan fetch() untuk JSON RPC');

console.log('Semua pengujian keamanan (0 password/NIP), struktur, dan tautan SIMPEL LULUS!');
