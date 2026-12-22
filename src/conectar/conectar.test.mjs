// Pruebas de la página «Conectar WhatsApp» (stryvstudio.com/conectar/whatsapp/): las validaciones de la query y de los mensajes de
// Meta (funciones puras de conectar.mjs) y que el build publique la página. Correr: node --test src/conectar/conectar.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerQuery, validarOrigen, origenDeMeta, leerMensajeMeta, mensajeExito, mensajeError, APP_ID } from './conectar.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ESTADO = 'aB3_-xYz0123456789AbCdEf';
const q = (o) => new URLSearchParams(o).toString();

test('app de Meta de STRYV: el id público de la app', () => {
  assert.equal(APP_ID, '1217337247462030');
});

test('origen: solo https, host válido, sin ruta, query, fragmento ni usuario', () => {
  assert.equal(validarOrigen('https://pos.fukuroll.com'), 'https://pos.fukuroll.com');
  assert.equal(validarOrigen('https://sistema.mirest.com.mx:8443'), 'https://sistema.mirest.com.mx:8443');
  for (const malo of ['http://pos.fukuroll.com', 'https://pos.fukuroll.com/', 'https://pos.fukuroll.com/sistema', 'https://pos.fukuroll.com?x=1',
    'https://pos.fukuroll.com#a', 'https://user@pos.fukuroll.com', 'https://localhost', 'https://192.168.1.10', 'https://pos', 'javascript:alert(1)',
    'https://pos.fukuroll.com:abc', 'https://-malo.com', 'https://a..com', 'HTTPS://POS.FUKUROLL.COM', '', null, undefined, ' https://pos.fukuroll.com',
    'https://pos.fukuroll.com\n', 'https://xn--.com', 'https://pos_fukuroll.com', 'https://pos.fukuroll.com:0']) {
    assert.equal(validarOrigen(malo), null, String(malo));
  }
});

test('query: config (dígitos), origen, estado (nonce opaco) y producto de la lista', () => {
  const ok = leerQuery(q({ config: '2464184507685627', origen: 'https://pos.fukuroll.com', estado: ESTADO, producto: 'restaurant' }));
  assert.deepEqual(ok, { ok: true, configId: '2464184507685627', origen: 'https://pos.fukuroll.com', estado: ESTADO, producto: 'STRYV Restaurant' });
  assert.equal(leerQuery(q({ config: '1', origen: 'https://pos.fukuroll.com', estado: ESTADO })).producto, 'STRYV');
  assert.equal(leerQuery(q({ config: '1', origen: 'https://pos.fukuroll.com', estado: ESTADO, producto: 'sala' })).producto, 'SALA');
  assert.equal(leerQuery(q({ config: '1', origen: 'https://pos.fukuroll.com', estado: ESTADO, producto: '<script>' })).producto, 'STRYV', 'producto fuera de la lista = genérico');
  const malos = [
    { config: '12a', origen: 'https://pos.fukuroll.com', estado: ESTADO },
    { config: '', origen: 'https://pos.fukuroll.com', estado: ESTADO },
    { config: '1'.repeat(26), origen: 'https://pos.fukuroll.com', estado: ESTADO },
    { config: '1', origen: 'http://pos.fukuroll.com', estado: ESTADO },
    { config: '1', estado: ESTADO },
    { config: '1', origen: 'https://pos.fukuroll.com', estado: 'corto' },
    { config: '1', origen: 'https://pos.fukuroll.com', estado: 'a'.repeat(129) },
    { config: '1', origen: 'https://pos.fukuroll.com', estado: ESTADO + '!' },
    { config: '1', origen: 'https://pos.fukuroll.com' },
  ];
  for (const m of malos) { const r = leerQuery(q(m)); assert.equal(r.ok, false, JSON.stringify(m)); assert.ok(r.error) }
  assert.equal(leerQuery('config=1&config=2&origen=https%3A%2F%2Fpos.fukuroll.com&estado=' + ESTADO).ok, false, 'parámetros repetidos = inválido');
});

test('mensajes de Meta: solo de facebook.com por https, tipo WA_EMBEDDED_SIGNUP', () => {
  assert.equal(origenDeMeta('https://www.facebook.com'), true);
  assert.equal(origenDeMeta('https://web.facebook.com'), true);
  assert.equal(origenDeMeta('https://facebook.com'), true);
  for (const o of ['http://www.facebook.com', 'https://evilfacebook.com', 'https://facebook.com.evil.com', 'https://www.facebook.com:8443', 'null', '']) assert.equal(origenDeMeta(o), false, o);
  const fin = JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '7654321', phone_number_id: '1234567' } });
  assert.deepEqual(leerMensajeMeta(fin), { evento: 'fin', wabaId: '7654321', phoneNumberId: '1234567' });
  assert.deepEqual(leerMensajeMeta({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', data: { waba_id: '7654321', phone_number_id: '1234567' } }).evento, 'fin');
  assert.deepEqual(leerMensajeMeta(JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'CANCEL', data: { current_step: 'PHONE_NUMBER_SETUP' } })), { evento: 'cancelado', paso: 'PHONE_NUMBER_SETUP' });
  assert.deepEqual(leerMensajeMeta(JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'ERROR', data: { error_message: 'x'.repeat(500) } })).evento, 'error');
  assert.equal(leerMensajeMeta(JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'ERROR', data: { error_message: 'x'.repeat(500) } })).detalle.length, 200);
  assert.equal(leerMensajeMeta(JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: 'abc', phone_number_id: '1' } })), null, 'ids que no son dígitos');
  assert.equal(leerMensajeMeta('no es json'), null);
  assert.equal(leerMensajeMeta(JSON.stringify({ type: 'OTRA_COSA' })), null);
});

test('lo que se le manda al sistema: forma exacta, el code solo en el éxito', () => {
  assert.deepEqual(mensajeExito(ESTADO, 'codigo-de-meta', { wabaId: '1', phoneNumberId: '2' }), { tipo: 'stryv-wa', estado: ESTADO, code: 'codigo-de-meta', wabaId: '1', phoneNumberId: '2' });
  assert.deepEqual(mensajeError(ESTADO, 'cancelado'), { tipo: 'stryv-wa', estado: ESTADO, error: 'cancelado' });
  assert.deepEqual(mensajeError(ESTADO, 'error', 'algo pasó'), { tipo: 'stryv-wa', estado: ESTADO, error: 'error', detalle: 'algo pasó' });
});

test('build: publica /conectar/whatsapp/ con su módulo, sin las pruebas, fuera del sitemap y sin indexar', () => {
  execFileSync(process.execPath, [join(ROOT, 'scripts/build.mjs')], { stdio: 'pipe' });
  const pag = join(ROOT, 'dist/conectar/whatsapp/index.html');
  assert.ok(existsSync(pag));
  assert.ok(existsSync(join(ROOT, 'dist/conectar/whatsapp/conectar.js')));
  assert.ok(!existsSync(join(ROOT, 'dist/conectar/whatsapp/conectar.test.mjs')));
  const html = readFileSync(pag, 'utf8');
  assert.match(html, /<meta name="robots" content="noindex/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /src="\/conectar\/whatsapp\/conectar\.js"/);
  assert.doesNotMatch(readFileSync(join(ROOT, 'dist/sitemap.xml'), 'utf8'), /conectar/);
  assert.doesNotMatch(html + readFileSync(join(ROOT, 'dist/conectar/whatsapp/conectar.js'), 'utf8'), /postMessage\([^)]*['"]\*['"]/, 'nunca targetOrigin *');
});
